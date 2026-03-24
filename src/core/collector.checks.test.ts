/**
 * Exhaustive checks combination tests for the Collector.
 *
 * Tests every possible combination of { functional, visual, styles }
 * at both checkpoint and non-checkpoint states.
 */
import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { BrowserController } from "./browser"
import { Collector } from "./collector"
import type { AgentConfig, StepContext } from "../types"
import type { Subprocess } from "bun"

const PORT = 4400
const TEST_URL = `http://localhost:${PORT}/login`

let serverProc: Subprocess | null = null
let serverStartedByUs = false

function makeConfig(checks: { functional: boolean; visual: boolean; styles: boolean }): AgentConfig {
  return {
    target_url: TEST_URL,
    goal: "test",
    checks,
    recording: { enabled: false },
    model: "default",
    report: { enabled: true },
  }
}

describe("Collector — all checks combinations", () => {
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
    await browser.navigate(TEST_URL)
  }, 30_000)

  afterAll(async () => {
    try {
      await browser.close()
    } catch {}
    if (serverStartedByUs && serverProc) serverProc.kill()
  })

  // All 8 combinations of (functional, visual, styles)
  const combos: Array<{ f: boolean; v: boolean; s: boolean; label: string }> = [
    { f: false, v: false, s: false, label: "none" },
    { f: true,  v: false, s: false, label: "functional only" },
    { f: false, v: true,  s: false, label: "visual only" },
    { f: false, v: false, s: true,  label: "styles only" },
    { f: true,  v: true,  s: false, label: "functional + visual" },
    { f: true,  v: false, s: true,  label: "functional + styles" },
    { f: false, v: true,  s: true,  label: "visual + styles" },
    { f: true,  v: true,  s: true,  label: "all three" },
  ]

  describe("collect — checkpoint", () => {
    for (const { f, v, s, label } of combos) {
      test(`${label} at checkpoint`, async () => {
        const collector = new Collector(browser, makeConfig({ functional: f, visual: v, styles: s }))
        const ctx = await collector.collect(true)

        expect(ctx.url).toContain("localhost:4400")
        expect(ctx.is_checkpoint).toBe(true)
        // Screenshot always taken at checkpoint
        expect(ctx.screenshot_b64).toBeTruthy()

        // a11y_tree present only when functional is on
        if (f) {
          expect(ctx.a11y_tree).toBeTruthy()
        } else {
          expect(ctx.a11y_tree).toBeUndefined()
        }

        // computed_styles present only when styles is on AND checkpoint
        if (s) {
          expect(ctx.computed_styles).toBeDefined()
          expect(ctx.computed_styles!.length).toBeGreaterThan(0)
        } else {
          expect(ctx.computed_styles).toBeUndefined()
        }
      }, 10_000)
    }
  })

  describe("collect — non-checkpoint", () => {
    for (const { f, v, s, label } of combos) {
      test(`${label} at non-checkpoint`, async () => {
        const collector = new Collector(browser, makeConfig({ functional: f, visual: v, styles: s }))
        const ctx = await collector.collect(false)

        expect(ctx.url).toContain("localhost:4400")
        expect(ctx.is_checkpoint).toBe(false)
        expect(ctx.screenshot_b64).toBeTruthy()

        if (f) {
          expect(ctx.a11y_tree).toBeTruthy()
        } else {
          expect(ctx.a11y_tree).toBeUndefined()
        }

        // computed_styles never present at non-checkpoint
        expect(ctx.computed_styles).toBeUndefined()
      }, 10_000)
    }
  })

  describe("buildClaudeInput — checkpoint", () => {
    for (const { f, v, s, label } of combos) {
      test(`${label} at checkpoint`, async () => {
        const collector = new Collector(browser, makeConfig({ functional: f, visual: v, styles: s }))
        const ctx = await collector.collect(true)
        const parts = collector.buildClaudeInput(ctx) as Array<{ type: string; text?: string }>

        // URL text always present
        expect(parts.some((p) => p.type === "text" && p.text?.startsWith("URL:"))).toBe(true)

        // a11y tree text
        const hasA11y = parts.some((p) => p.type === "text" && p.text?.includes("Page structure:"))
        expect(hasA11y).toBe(f)

        // image block: only when visual is on AND checkpoint
        const hasImage = parts.some((p) => p.type === "image")
        expect(hasImage).toBe(v)

        // computed styles text
        const hasStyles = parts.some((p) => p.type === "text" && p.text?.includes("Computed styles:"))
        expect(hasStyles).toBe(s)
      }, 10_000)
    }
  })

  describe("buildClaudeInput — non-checkpoint", () => {
    for (const { f, v, s, label } of combos) {
      test(`${label} at non-checkpoint`, async () => {
        const collector = new Collector(browser, makeConfig({ functional: f, visual: v, styles: s }))
        const ctx = await collector.collect(false)
        const parts = collector.buildClaudeInput(ctx) as Array<{ type: string; text?: string }>

        // URL always present
        expect(parts.some((p) => p.type === "text" && p.text?.startsWith("URL:"))).toBe(true)

        // a11y tree
        const hasA11y = parts.some((p) => p.type === "text" && p.text?.includes("Page structure:"))
        expect(hasA11y).toBe(f)

        // image: never at non-checkpoint (visual only sends at checkpoints)
        const hasImage = parts.some((p) => p.type === "image")
        expect(hasImage).toBe(false)

        // styles: never at non-checkpoint
        const hasStyles = parts.some((p) => p.type === "text" && p.text?.includes("Computed styles:"))
        expect(hasStyles).toBe(false)
      }, 10_000)
    }
  })
})
