import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { existsSync, rmSync, readFileSync } from "fs"
import { generateReport } from "./reporter"
import type { RunResult } from "../types"

const TEST_OUTPUT_DIR = "./outputs/test-reports"

function buildMockResult(overrides?: Partial<RunResult>): RunResult {
  return {
    config: {
      target_url: "http://localhost:3000",
      goal: "Test login flow",
      checks: { functional: true, visual: true, styles: false },
      recording: { enabled: false },
      report: { format: "html", output: TEST_OUTPUT_DIR },
    },
    goal: "Test login flow",
    steps: [
      {
        index: 0,
        action: "navigate",
        reasoning: "Going to the login page to start testing.",
        params: { url: "http://localhost:3000/login" },
        context: { url: "http://localhost:3000/login", is_checkpoint: true },
        findings: [],
        success: true,
        timestamp: "2026-03-18T10:00:01.000Z",
      },
      {
        index: 1,
        action: "click",
        reasoning: "Clicking Sign In without filling fields to test validation.",
        params: { role: "button", name: "Sign In" },
        context: { url: "http://localhost:3000/login", is_checkpoint: false },
        findings: [
          { check: "functional", severity: "warning", message: "No validation error shown for empty email field", element: "textbox Email" },
        ],
        success: true,
        timestamp: "2026-03-18T10:00:02.000Z",
      },
      {
        index: 2,
        action: "done",
        reasoning: "Testing complete.",
        params: { summary: "Login flow tested. Found missing validation." },
        context: { url: "http://localhost:3000/login", is_checkpoint: false },
        findings: [],
        success: true,
        timestamp: "2026-03-18T10:00:03.000Z",
      },
    ],
    findings: [
      { check: "functional", severity: "warning", message: "No validation error shown for empty email field", element: "textbox Email" },
      { check: "visual", severity: "error", message: "Sign In button overlaps footer on mobile viewport" },
      { check: "functional", severity: "info", message: "Page title is generic: Login" },
    ],
    success: true,
    summary: "Login flow tested. Found missing validation and a layout issue.",
    started_at: "2026-03-18T10:00:00.000Z",
    finished_at: "2026-03-18T10:00:10.000Z",
    total_steps: 3,
    ...overrides,
  }
}

beforeEach(() => {
  if (existsSync(TEST_OUTPUT_DIR)) {
    rmSync(TEST_OUTPUT_DIR, { recursive: true })
  }
})

afterEach(() => {
  if (existsSync(TEST_OUTPUT_DIR)) {
    rmSync(TEST_OUTPUT_DIR, { recursive: true })
  }
})

describe("reporter — HTML", () => {
  test("generates an HTML file", async () => {
    const result = buildMockResult()
    const path = await generateReport(result)

    expect(path.endsWith(".html")).toBe(true)
    expect(existsSync(path)).toBe(true)
  })

  test("HTML contains goal, URL, and status", async () => {
    const result = buildMockResult()
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("Test login flow")
    expect(html).toContain("http://localhost:3000")
    expect(html).toContain("PASSED")
  })

  test("HTML contains findings grouped by check", async () => {
    const result = buildMockResult()
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("functional")
    expect(html).toContain("visual")
    expect(html).toContain("No validation error shown")
    expect(html).toContain("overlaps footer")
  })

  test("HTML contains step details", async () => {
    const result = buildMockResult()
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("Step 1")
    expect(html).toContain("navigate")
    expect(html).toContain("Step 2")
    expect(html).toContain("click")
  })

  test("HTML shows FAILED for unsuccessful runs", async () => {
    const result = buildMockResult({ success: false })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("FAILED")
  })

  test("HTML escapes special characters", async () => {
    const result = buildMockResult({
      goal: 'Test <script>alert("xss")</script>',
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;")
  })
})

describe("reporter — JSON", () => {
  test("generates a JSON file", async () => {
    const result = buildMockResult({
      config: {
        ...buildMockResult().config,
        report: { format: "json", output: TEST_OUTPUT_DIR },
      },
    })
    const path = await generateReport(result)

    expect(path.endsWith(".json")).toBe(true)
    expect(existsSync(path)).toBe(true)

    const parsed = JSON.parse(readFileSync(path, "utf-8"))
    expect(parsed.goal).toBe("Test login flow")
    expect(parsed.total_steps).toBe(3)
  })
})

describe("reporter — both", () => {
  test("generates both HTML and JSON files", async () => {
    const result = buildMockResult({
      config: {
        ...buildMockResult().config,
        report: { format: "both", output: TEST_OUTPUT_DIR },
      },
    })
    const path = await generateReport(result)

    expect(path.endsWith(".html")).toBe(true)
    expect(existsSync(path)).toBe(true)
    expect(existsSync(path.replace(".html", ".json"))).toBe(true)
  })
})
