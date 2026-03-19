import { describe, test, expect, afterAll } from "bun:test"
import { existsSync, rmSync, readFileSync } from "fs"
import { runAgent } from "./core/agent"
import { generateReport } from "./core/reporter"
import type { AgentConfig } from "./types"

const E2E_REPORT_DIR = "./outputs/test-e2e-reports"
const E2E_VIDEO_DIR = "./outputs/test-e2e-videos"

// afterAll(() => {
//   if (existsSync(E2E_REPORT_DIR)) rmSync(E2E_REPORT_DIR, { recursive: true })
//   if (existsSync(E2E_VIDEO_DIR)) rmSync(E2E_VIDEO_DIR, { recursive: true })
// })

describe("end-to-end — functional only against example.com", () => {
  test("completes a run and generates an HTML report", async () => {
    const config: AgentConfig = {
      target_url: "https://example.com",
      goal: "Explore the page, check that the heading and link are present and working.",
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
    expect(html).toContain("example.com")
    expect(html).toContain("functional")
    expect(html).toContain("Step 1")
  }, 60_000)
})

describe("end-to-end — all checks against example.com", () => {
  test("collects screenshots and styles at checkpoints", async () => {
    const config: AgentConfig = {
      target_url: "https://example.com",
      goal: "Check the page visually and verify style consistency of the heading and link.",
      checks: { functional: true, visual: true, styles: true },
      model: "default",
      style_targets: ["h1", "a", "p"],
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
    expect(html).toContain("example.com")
  }, 60_000)
})
