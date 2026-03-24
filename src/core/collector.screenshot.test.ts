/**
 * Tests for screenshot optimization in the Collector.
 * Verifies that screenshots are skipped or use the fast path based on checkpoint status and report config.
 */
import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { BrowserController } from "./browser"
import { Collector } from "./collector"
import type { AgentConfig } from "../types"
import type { Subprocess } from "bun"

const PORT = 4400
const TEST_URL = `http://localhost:${PORT}/login`

let serverProc: Subprocess | null = null
let serverStartedByUs = false

function makeConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    target_url: TEST_URL,
    goal: "test",
    checks: { functional: true, visual: true, styles: false },
    recording: { enabled: false },
    model: "default",
    report: { enabled: true },
    ...overrides,
  }
}

describe("Collector — screenshot optimization", () => {
  let browser: BrowserController

  beforeAll(async () => {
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

  test("checkpoint: screenshot is present (resized)", async () => {
    const collector = new Collector(browser, makeConfig())
    const ctx = await collector.collect(true)
    expect(ctx.screenshot_b64).toBeTruthy()
    expect(ctx.screenshot_b64!.length).toBeGreaterThan(0)
  }, 10_000)

  test("non-checkpoint with report enabled: screenshot is present (raw, no resize)", async () => {
    const collector = new Collector(browser, makeConfig({ report: { enabled: true } }))
    const ctx = await collector.collect(false)
    expect(ctx.screenshot_b64).toBeTruthy()
    expect(ctx.screenshot_b64!.length).toBeGreaterThan(0)
  }, 10_000)

  test("non-checkpoint with report disabled: screenshot is skipped", async () => {
    const collector = new Collector(browser, makeConfig({ report: { enabled: false } }))
    const ctx = await collector.collect(false)
    expect(ctx.screenshot_b64).toBeUndefined()
  }, 10_000)

  test("checkpoint with report disabled: screenshot is still taken (for Claude visual check)", async () => {
    const collector = new Collector(browser, makeConfig({ report: { enabled: false } }))
    const ctx = await collector.collect(true)
    expect(ctx.screenshot_b64).toBeTruthy()
  }, 10_000)

  test("non-checkpoint raw screenshot is larger than checkpoint resized screenshot", async () => {
    const config = makeConfig({ screenshot_width: 480 })
    const collector = new Collector(browser, config)

    const checkpointCtx = await collector.collect(true)
    const nonCheckpointCtx = await collector.collect(false)

    // Raw screenshot should be larger because it's not resized down to 480px
    expect(nonCheckpointCtx.screenshot_b64!.length).toBeGreaterThan(checkpointCtx.screenshot_b64!.length)
  }, 15_000)

  test("buildClaudeInput never includes image at non-checkpoint even if screenshot exists", async () => {
    const collector = new Collector(browser, makeConfig())
    const ctx = await collector.collect(false)
    // screenshot exists for report
    expect(ctx.screenshot_b64).toBeTruthy()

    const parts = collector.buildClaudeInput(ctx) as Array<{ type: string }>
    const hasImage = parts.some((p) => p.type === "image")
    expect(hasImage).toBe(false)
  }, 10_000)

  test("buildClaudeInput includes image at checkpoint when visual is on", async () => {
    const collector = new Collector(browser, makeConfig({ checks: { functional: true, visual: true, styles: false } }))
    const ctx = await collector.collect(true)

    const parts = collector.buildClaudeInput(ctx) as Array<{ type: string }>
    const hasImage = parts.some((p) => p.type === "image")
    expect(hasImage).toBe(true)
  }, 10_000)

  test("buildClaudeInput excludes image at checkpoint when visual is off", async () => {
    const collector = new Collector(browser, makeConfig({ checks: { functional: true, visual: false, styles: false } }))
    const ctx = await collector.collect(true)

    const parts = collector.buildClaudeInput(ctx) as Array<{ type: string }>
    const hasImage = parts.some((p) => p.type === "image")
    expect(hasImage).toBe(false)
  }, 10_000)
})
