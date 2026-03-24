import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { existsSync, readFileSync } from "fs"
import { runAgent } from "./core/agent"
import { generateReport } from "./core/reporter"
import type { AgentConfig } from "./types"
import type { Subprocess } from "bun"

const PORT = 4400
const BASE_URL = `http://localhost:${PORT}`
const E2E_REPORT_DIR = "./outputs/test-e2e-reports"
const E2E_VIDEO_DIR = "./outputs/test-e2e-videos"

let serverProc: Subprocess | null = null
let serverStartedByUs = false

beforeAll(async () => {
  let serverReady = false
  try {
    const res = await fetch(`${BASE_URL}/login`)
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
        const res = await fetch(`${BASE_URL}/login`)
        if (res.ok) break
      } catch {
        await new Promise((r) => setTimeout(r, 250))
      }
    }
  }
}, 30_000)

afterAll(() => {
  if (serverStartedByUs && serverProc) serverProc.kill()
})

describe("end-to-end — functional only", () => {
  test("completes a run and generates an HTML report", async () => {
    const config: AgentConfig = {
      target_url: `${BASE_URL}/login`,
      goal: "Check the login page, verify the form fields are present, then call done.",
      checks: { functional: true, visual: false, styles: false },
      model: "default",
      max_steps: 5,
      recording: { enabled: true, output: E2E_VIDEO_DIR },
      report: { enabled: true, output: E2E_REPORT_DIR },
    }

    const result = await runAgent(config)

    // Agent should have run at least 1 step
    expect(result.total_steps).toBeGreaterThan(0)
    // Should have a summary
    expect(result.summary.length).toBeGreaterThan(0)
    // Timestamps should be set
    expect(result.started_at).toBeTruthy()
    expect(result.finished_at).toBeTruthy()
    // Steps should have context
    for (const step of result.steps) {
      expect(step.context.url).toBeTruthy()
      expect(step.timestamp).toBeTruthy()
      expect(step.reasoning).toBeDefined()
    }

    // Generate report
    const reportPath = await generateReport(result)
    expect(existsSync(reportPath)).toBe(true)

    const html = readFileSync(reportPath, "utf-8")
    expect(html).toContain("localhost:4400")
    expect(html).toContain("functional")
    expect(html).toContain("Step 1")
  }, 120_000)
})

describe("end-to-end — all checks", () => {
  test("collects screenshots and styles at checkpoints", async () => {
    const config: AgentConfig = {
      target_url: `${BASE_URL}/login`,
      goal: "Check the login page visually and verify style consistency, then call done.",
      checks: { functional: true, visual: true, styles: true },
      model: "default",
      style_targets: ["button", "input", "h1"],
      max_steps: 3,
      recording: { enabled: false },
      report: { enabled: true, output: E2E_REPORT_DIR },
    }

    const result = await runAgent(config)

    expect(result.total_steps).toBeGreaterThan(0)

    // First step is always a checkpoint — should have screenshot
    const firstStep = result.steps[0]!
    expect(firstStep.context.screenshot_b64).toBeTruthy()

    // Generate HTML report
    const reportPath = await generateReport(result)
    expect(reportPath.endsWith(".html")).toBe(true)
    expect(existsSync(reportPath)).toBe(true)

    const html = readFileSync(reportPath, "utf-8")
    expect(html).toContain("localhost:4400")
  }, 120_000)
})
