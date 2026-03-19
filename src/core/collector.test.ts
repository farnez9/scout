import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { BrowserController } from "./browser"
import { Collector } from "./collector"
import type { AgentConfig } from "../types"

const TEST_URL = "https://example.com"

function makeConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    target_url: TEST_URL,
    goal: "test",
    checks: { functional: true, visual: true, styles: true },
    recording: { enabled: false },
    model: "default",
    report: { enabled: true },
    ...overrides,
  }
}

describe("Collector", () => {
  let browser: BrowserController

  beforeAll(async () => {
    browser = new BrowserController({
      headless: true,
      recording: { enabled: false },
    })
    await browser.launch()
    await browser.navigate(TEST_URL)
  }, 15_000)

  afterAll(async () => {
    await browser.close()
  })

  describe("collect", () => {
    test("all checks on + checkpoint: returns url, screenshot, a11y_tree, computed_styles", async () => {
      const collector = new Collector(browser, makeConfig())
      const ctx = await collector.collect(true)

      expect(ctx.url).toContain("example.com")
      expect(ctx.is_checkpoint).toBe(true)
      expect(ctx.screenshot_b64).toBeTruthy()
      expect(ctx.a11y_tree).toBeTruthy()
      expect(ctx.computed_styles).toBeDefined()
      expect(ctx.computed_styles!.length).toBeGreaterThan(0)
    }, 10_000)

    test("all checks on + non-checkpoint: no computed_styles", async () => {
      const collector = new Collector(browser, makeConfig())
      const ctx = await collector.collect(false)

      expect(ctx.url).toContain("example.com")
      expect(ctx.is_checkpoint).toBe(false)
      expect(ctx.screenshot_b64).toBeTruthy()
      expect(ctx.a11y_tree).toBeTruthy()
      expect(ctx.computed_styles).toBeUndefined()
    }, 10_000)

    test("functional only: no computed_styles even at checkpoint", async () => {
      const collector = new Collector(browser, makeConfig({
        checks: { functional: true, visual: false, styles: false },
      }))
      const ctx = await collector.collect(true)

      expect(ctx.a11y_tree).toBeTruthy()
      expect(ctx.screenshot_b64).toBeTruthy() // always taken for report
      expect(ctx.computed_styles).toBeUndefined()
    }, 10_000)

    test("styles only + checkpoint: no a11y_tree, has computed_styles", async () => {
      const collector = new Collector(browser, makeConfig({
        checks: { functional: false, visual: false, styles: true },
      }))
      const ctx = await collector.collect(true)

      expect(ctx.a11y_tree).toBeUndefined()
      expect(ctx.computed_styles).toBeDefined()
      expect(ctx.screenshot_b64).toBeTruthy()
    }, 10_000)

    test("visual only: no a11y_tree, no computed_styles", async () => {
      const collector = new Collector(browser, makeConfig({
        checks: { functional: false, visual: true, styles: false },
      }))
      const ctx = await collector.collect(true)

      expect(ctx.a11y_tree).toBeUndefined()
      expect(ctx.computed_styles).toBeUndefined()
      expect(ctx.screenshot_b64).toBeTruthy()
    }, 10_000)

    test("uses custom style_targets", async () => {
      const collector = new Collector(browser, makeConfig({
        checks: { functional: false, visual: false, styles: true },
        style_targets: ["h1"],
      }))
      const ctx = await collector.collect(true)

      expect(ctx.computed_styles).toBeDefined()
      for (const s of ctx.computed_styles!) {
        expect(s.selector).toBe("h1")
      }
    }, 10_000)
  })

  describe("buildClaudeInput", () => {
    test("all checks + checkpoint: includes url, a11y_tree, image, computed_styles", async () => {
      const collector = new Collector(browser, makeConfig())
      const ctx = await collector.collect(true)
      const parts = collector.buildClaudeInput(ctx)

      expect(Array.isArray(parts)).toBe(true)
      const types = (parts as Array<{ type: string }>).map((p) => p.type)
      expect(types).toContain("text")
      expect(types).toContain("image")

      const texts = (parts as Array<{ type: string; text?: string }>)
        .filter((p) => p.type === "text")
        .map((p) => p.text!)

      expect(texts.some((t) => t.startsWith("URL:"))).toBe(true)
      expect(texts.some((t) => t.includes("Page structure:"))).toBe(true)
      expect(texts.some((t) => t.includes("Computed styles:"))).toBe(true)
    }, 10_000)

    test("functional only: no image block", async () => {
      const collector = new Collector(browser, makeConfig({
        checks: { functional: true, visual: false, styles: false },
      }))
      const ctx = await collector.collect(true)
      const parts = collector.buildClaudeInput(ctx)

      const types = (parts as Array<{ type: string }>).map((p) => p.type)
      expect(types).not.toContain("image")
      expect(types).toContain("text")
    }, 10_000)

    test("visual only + non-checkpoint: no image block sent to Claude", async () => {
      const collector = new Collector(browser, makeConfig({
        checks: { functional: false, visual: true, styles: false },
      }))
      const ctx = await collector.collect(false)
      const parts = collector.buildClaudeInput(ctx)

      const types = (parts as Array<{ type: string }>).map((p) => p.type)
      expect(types).not.toContain("image")
    }, 10_000)

    test("visual + checkpoint: includes image block", async () => {
      const collector = new Collector(browser, makeConfig({
        checks: { functional: false, visual: true, styles: false },
      }))
      const ctx = await collector.collect(true)
      const parts = collector.buildClaudeInput(ctx)

      const types = (parts as Array<{ type: string }>).map((p) => p.type)
      expect(types).toContain("image")
    }, 10_000)

    test("no checks: only URL text", async () => {
      const collector = new Collector(browser, makeConfig({
        checks: { functional: false, visual: false, styles: false },
      }))
      const ctx = await collector.collect(false)
      const parts = collector.buildClaudeInput(ctx)

      expect(parts).toHaveLength(1)
      const first = (parts as Array<{ type: string; text?: string }>)[0]!
      expect(first.type).toBe("text")
      expect(first.text).toContain("URL:")
    }, 10_000)
  })
})
