import { chromium, type Browser, type BrowserContext, type Page } from "playwright"
import { renameSync } from "fs"
import { resolve, dirname, extname } from "path"
import sharp from "sharp"
import type { StyleSnapshot } from "../types"

interface BrowserLaunchOptions {
  headless?: boolean
  screenshotWidth?: number
  actionTimeoutMs?: number
  recording?: { enabled: boolean; output?: string }
  storageState?: string
  name?: string
}

const DEFAULT_SCREENSHOT_WIDTH = 960
const DEFAULT_VIDEO_DIR = "./outputs/videos"
const DEFAULT_VIEWPORT = { width: 1280, height: 720 }
const DEFAULT_ACTION_TIMEOUT_MS = 5_000
const MAX_WAIT_MS = 3000
const MAX_ELEMENTS_PER_SELECTOR = 5
const MAX_ELEMENT_TEXT_LENGTH = 40
const JPEG_QUALITY = 80
const MAX_A11Y_TREE_LENGTH = 8_000

interface BrowserStyleResult {
  selector: string
  text: string
  color: string
  backgroundColor: string
  fontSize: string
  fontFamily: string
  fontWeight: string
  borderRadius: string
  padding: string
}

export class BrowserController {
  private browser: Browser | null = null
  private context: BrowserContext | null = null
  private page: Page | null = null
  private options: BrowserLaunchOptions

  constructor(options: BrowserLaunchOptions) {
    this.options = options
  }

  async launch(): Promise<void> {
    this.browser = await chromium.launch({
      headless: this.options.headless ?? true,
    })

    const contextOptions: Parameters<Browser["newContext"]>[0] = {
      viewport: DEFAULT_VIEWPORT,
    }

    if (this.options.storageState) {
      contextOptions.storageState = this.options.storageState
    }

    if (this.options.recording?.enabled) {
      const videoDir = this.options.recording.output ?? DEFAULT_VIDEO_DIR
      contextOptions.recordVideo = {
        dir: videoDir,
        size: DEFAULT_VIEWPORT,
      }
    }

    this.context = await this.browser.newContext(contextOptions)
    this.page = await this.context.newPage()
    this.page.setDefaultTimeout(this.options.actionTimeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS)
  }

  async navigate(url: string): Promise<void> {
    const page = this.requirePage()
    await page.goto(url, { waitUntil: "load" })
  }

  async click(role: string, name: string): Promise<void> {
    const page = this.requirePage()
    await page.getByRole(role as Parameters<Page["getByRole"]>[0], { name }).click()
  }

  async clickSelector(selector: string): Promise<void> {
    const page = this.requirePage()
    await page.locator(selector).first().click()
  }

  async type(role: string, name: string, text: string): Promise<void> {
    const page = this.requirePage()
    await page.getByRole(role as Parameters<Page["getByRole"]>[0], { name }).fill(text)
  }

  async check(role: string, name: string, checked: boolean): Promise<void> {
    const page = this.requirePage()
    const locator = page.getByRole(role as Parameters<Page["getByRole"]>[0], { name })
    if (checked) {
      await locator.check()
    } else {
      await locator.uncheck()
    }
  }

  async selectOption(role: string, name: string, value: string): Promise<void> {
    const page = this.requirePage()
    await page.getByRole(role as Parameters<Page["getByRole"]>[0], { name }).selectOption(value)
  }

  async scroll(direction: "up" | "down", amount: number): Promise<void> {
    const page = this.requirePage()
    const delta = direction === "down" ? amount : -amount
    await page.mouse.wheel(0, delta)
  }

  async wait(ms: number): Promise<void> {
    const clamped = Math.min(ms, MAX_WAIT_MS)
    await new Promise<void>((resolve) => setTimeout(resolve, clamped))
  }

  async getUrl(): Promise<string> {
    const page = this.requirePage()
    return page.url()
  }

  async getA11ySnapshot(): Promise<string> {
    const page = this.requirePage()
    const raw = await page.locator("body").ariaSnapshot()
    if (raw.length <= MAX_A11Y_TREE_LENGTH) return raw
    const truncated = raw.slice(0, MAX_A11Y_TREE_LENGTH)
    const lastNewline = truncated.lastIndexOf("\n")
    const clean = lastNewline > 0 ? truncated.slice(0, lastNewline) : truncated
    const remaining = raw.slice(clean.length).split("\n").filter(Boolean).length
    return `${clean}\n[truncated — ${remaining} more elements]`
  }

  async screenshot(): Promise<string> {
    const page = this.requirePage()
    const buffer = await page.screenshot({ type: "jpeg", quality: JPEG_QUALITY })
    const resized = await sharp(buffer)
      .resize({ width: this.options.screenshotWidth ?? DEFAULT_SCREENSHOT_WIDTH })
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer()
    return resized.toString("base64")
  }

  async screenshotForReport(): Promise<string> {
    const page = this.requirePage()
    const buffer = await page.screenshot({ type: "jpeg", quality: JPEG_QUALITY })
    return buffer.toString("base64")
  }

  async getComputedStyles(selectors: string[]): Promise<StyleSnapshot[]> {
    const page = this.requirePage()
    return await page.evaluate(
      ({ sels, maxPerSelector, maxTextLength }) => {
        const results: BrowserStyleResult[] = []
        for (const sel of sels) {
          const els = document.querySelectorAll(sel)
          for (const el of Array.from(els).slice(0, maxPerSelector)) {
            const s = getComputedStyle(el)
            results.push({
              selector: sel,
              text: (el as HTMLElement).innerText?.slice(0, maxTextLength) ?? "",
              color: s.color,
              backgroundColor: s.backgroundColor,
              fontSize: s.fontSize,
              fontFamily: s.fontFamily,
              fontWeight: s.fontWeight,
              borderRadius: s.borderRadius,
              padding: s.padding,
            })
          }
        }
        return results
      },
      {
        sels: selectors,
        maxPerSelector: MAX_ELEMENTS_PER_SELECTOR,
        maxTextLength: MAX_ELEMENT_TEXT_LENGTH,
      },
    )
  }

  async close(): Promise<string | undefined> {
    let videoPath: string | undefined

    if (this.page && this.options.recording?.enabled) {
      videoPath = await this.page.video()?.path() ?? undefined
    }

    if (this.context) {
      await this.context.close()
      this.context = null
    }

    if (this.browser) {
      await this.browser.close()
      this.browser = null
    }

    this.page = null

    // Rename video file to use the run name if provided
    if (videoPath && this.options.name) {
      const dir = dirname(videoPath)
      const ext = extname(videoPath)
      const timestamp = new Date().toISOString().replace(/:/g, "-").replace(/\.\d+Z$/, "")
      const newPath = resolve(dir, `${this.options.name}-${timestamp}${ext}`)
      try {
        renameSync(videoPath, newPath)
        videoPath = newPath
      } catch {
        // Keep original path if rename fails
      }
    }

    return videoPath
  }

  private requirePage(): Page {
    if (!this.page) {
      throw new Error("Browser not launched. Call launch() first.")
    }
    return this.page
  }
}
