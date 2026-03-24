import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { BrowserController } from "./browser"
import type { Subprocess } from "bun"

const PORT = 4400
const TEST_URL = `http://localhost:${PORT}/login`

let serverProc: Subprocess | null = null
let serverStartedByUs = false

describe("BrowserController", () => {
  let browser: BrowserController

  beforeAll(async () => {
    // Start test-app if not already running
    let serverReady = false
    try {
      const res = await fetch(TEST_URL)
      if (res.ok) serverReady = true
    } catch {}

    if (!serverReady) {
      serverProc = Bun.spawn(["bun", "run", "test-app/server.ts"], {
        stdout: "ignore",
        stderr: "ignore",
      })
      serverStartedByUs = true
      for (let i = 0; i < 30; i++) {
        try {
          const res = await fetch(TEST_URL)
          if (res.ok) break
        } catch {
          await new Promise((r) => setTimeout(r, 250))
        }
      }
    }

    browser = new BrowserController({
      headless: true,
      recording: { enabled: false },
    })
    await browser.launch()
  }, 30_000)

  afterAll(async () => {
    try {
      await browser.close()
    } catch {}
    if (serverStartedByUs && serverProc) serverProc.kill()
  })

  test("navigates to a URL", async () => {
    await browser.navigate(TEST_URL)
    const url = await browser.getUrl()
    expect(url).toContain("localhost:4400")
  }, 10_000)

  test("returns a11y snapshot as a non-empty string", async () => {
    const snapshot = await browser.getA11ySnapshot()
    expect(snapshot.length).toBeGreaterThan(0)
    expect(snapshot).toContain("Sign in")
  }, 10_000)

  test("takes a screenshot and returns base64", async () => {
    const b64 = await browser.screenshot()
    expect(b64.length).toBeGreaterThan(0)
    // valid base64 — no whitespace, only base64 chars
    expect(b64).toMatch(/^[A-Za-z0-9+/=]+$/)
  }, 10_000)

  test("takes a report screenshot without resize", async () => {
    const b64 = await browser.screenshotForReport()
    expect(b64.length).toBeGreaterThan(0)
    expect(b64).toMatch(/^[A-Za-z0-9+/=]+$/)
  }, 10_000)

  test("extracts computed styles for buttons", async () => {
    const styles = await browser.getComputedStyles(["button"])
    expect(styles.length).toBeGreaterThan(0)
    const btn = styles[0]!
    expect(btn.selector).toBe("button")
    expect(btn.color).toBeTruthy()
    expect(btn.fontSize).toBeTruthy()
    expect(btn.fontFamily).toBeTruthy()
  }, 10_000)

  describe("getComputedStyles with local HTML", () => {
    const LOCAL_HTML = `data:text/html,${encodeURIComponent(`
      <html><body>
        <button style="background-color: blue; color: white; font-size: 16px; padding: 8px 16px; border-radius: 4px;">Primary</button>
        <button style="background-color: green; color: white; font-size: 14px; padding: 4px 8px; border-radius: 8px;">Secondary</button>
        <h1 style="font-family: Georgia; font-size: 32px;">Title</h1>
        <h2 style="font-family: Arial; font-size: 24px;">Subtitle</h2>
        <input type="text" placeholder="Name" style="font-size: 14px; padding: 4px;" />
        <input type="email" placeholder="Email" style="font-size: 14px; padding: 4px;" />
        <p>One</p><p>Two</p><p>Three</p><p>Four</p><p>Five</p><p>Six</p>
      </body></html>
    `)}`

    test("returns results for multiple selectors", async () => {
      await browser.navigate(LOCAL_HTML)
      const styles = await browser.getComputedStyles(["button", "h1, h2", "input"])
      const buttons = styles.filter((s) => s.selector === "button")
      const headings = styles.filter((s) => s.selector === "h1, h2")
      const inputs = styles.filter((s) => s.selector === "input")
      expect(buttons).toHaveLength(2)
      expect(headings).toHaveLength(2)
      expect(inputs).toHaveLength(2)
    }, 10_000)

    test("captures correct text content", async () => {
      const styles = await browser.getComputedStyles(["button"])
      const texts = styles.map((s) => s.text)
      expect(texts).toContain("Primary")
      expect(texts).toContain("Secondary")
    }, 10_000)

    test("captures differing style values", async () => {
      const styles = await browser.getComputedStyles(["button"])
      const primary = styles.find((s) => s.text === "Primary")!
      const secondary = styles.find((s) => s.text === "Secondary")!
      expect(primary.backgroundColor).not.toBe(secondary.backgroundColor)
      expect(primary.borderRadius).not.toBe(secondary.borderRadius)
    }, 10_000)

    test("caps results at 5 per selector", async () => {
      const styles = await browser.getComputedStyles(["p"])
      expect(styles).toHaveLength(5)
    }, 10_000)

    test("returns all expected properties", async () => {
      const styles = await browser.getComputedStyles(["h1, h2"])
      const heading = styles[0]!
      expect(heading).toHaveProperty("selector")
      expect(heading).toHaveProperty("text")
      expect(heading).toHaveProperty("color")
      expect(heading).toHaveProperty("backgroundColor")
      expect(heading).toHaveProperty("fontSize")
      expect(heading).toHaveProperty("fontFamily")
      expect(heading).toHaveProperty("fontWeight")
      expect(heading).toHaveProperty("borderRadius")
      expect(heading).toHaveProperty("padding")
    }, 10_000)
  })

  test("scroll does not throw", async () => {
    await expect(browser.scroll("down", 200)).resolves.toBeUndefined()
  }, 5_000)

  test("wait respects the 3s cap", async () => {
    const start = Date.now()
    await browser.wait(5000)
    const elapsed = Date.now() - start
    expect(elapsed).toBeLessThan(4000)
    expect(elapsed).toBeGreaterThanOrEqual(2900)
  }, 10_000)
})
