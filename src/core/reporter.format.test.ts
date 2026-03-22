import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { existsSync, rmSync, readFileSync } from "fs"
import { generateReport } from "./reporter"
import type { RunResult } from "../types"

const TEST_OUTPUT_DIR = "./outputs/test-format-reports"

function buildMockResult(overrides?: Partial<RunResult>): RunResult {
  return {
    config: {
      target_url: "http://localhost:3000",
      goal: "Test login flow",
      checks: { functional: true, visual: true, styles: false },
      model: "default",
      recording: { enabled: false },
      report: { enabled: true, format: "html", output: TEST_OUTPUT_DIR },
    },
    goal: "Test login flow",
    steps: [
      {
        index: 0,
        action: "navigate",
        reasoning: "Going to the login page.",
        params: { url: "http://localhost:3000/login" },
        context: { url: "http://localhost:3000/login", is_checkpoint: true, screenshot_b64: "fakebase64data" },
        findings: [],
        success: true,
        timestamp: "2026-03-22T10:00:01.000Z",
      },
      {
        index: 1,
        action: "done",
        reasoning: "Testing complete.",
        params: { summary: "Done." },
        context: { url: "http://localhost:3000/login", is_checkpoint: false },
        findings: [],
        success: true,
        timestamp: "2026-03-22T10:00:02.000Z",
      },
    ],
    findings: [
      { check: "functional", severity: "info", message: "Login page loaded correctly" },
    ],
    success: true,
    summary: "Login flow tested.",
    started_at: "2026-03-22T10:00:00.000Z",
    finished_at: "2026-03-22T10:00:10.000Z",
    total_steps: 2,
    token_usage: { input_tokens: 1500, output_tokens: 300, estimated_cost: 0.0024 },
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

// --- Format: html ---

describe("reporter — format: html", () => {
  test("generates only an HTML file", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "html", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)

    expect(path.endsWith(".html")).toBe(true)
    expect(existsSync(path)).toBe(true)
    // No JSON file should exist
    const jsonPath = path.replace(".html", ".json")
    expect(existsSync(jsonPath)).toBe(false)
  })

  test("defaults to html when format is omitted", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)

    expect(path.endsWith(".html")).toBe(true)
    expect(existsSync(path)).toBe(true)
  })
})

// --- Format: json ---

describe("reporter — format: json", () => {
  test("generates only a JSON file", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "json", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)

    expect(path.endsWith(".json")).toBe(true)
    expect(existsSync(path)).toBe(true)
    // No HTML file should exist
    const htmlPath = path.replace(".json", ".html")
    expect(existsSync(htmlPath)).toBe(false)
  })

  test("JSON is valid and parseable", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "json", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)
    const content = readFileSync(path, "utf-8")
    const parsed = JSON.parse(content)

    expect(parsed.goal).toBe("Test login flow")
    expect(parsed.success).toBe(true)
    expect(parsed.total_steps).toBe(2)
  })

  test("JSON contains findings", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "json", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)
    const parsed = JSON.parse(readFileSync(path, "utf-8"))

    expect(parsed.findings).toHaveLength(1)
    expect(parsed.findings[0].message).toBe("Login page loaded correctly")
  })

  test("JSON strips screenshot_b64 from step contexts", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "json", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)
    const content = readFileSync(path, "utf-8")

    // The raw content should not contain the base64 data
    expect(content).not.toContain("fakebase64data")
    // Parsed step contexts should have undefined screenshot_b64
    const parsed = JSON.parse(content)
    for (const step of parsed.steps) {
      expect(step.context.screenshot_b64).toBeUndefined()
    }
  })

  test("JSON includes token_usage when present", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "json", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)
    const parsed = JSON.parse(readFileSync(path, "utf-8"))

    expect(parsed.token_usage).toBeDefined()
    expect(parsed.token_usage.input_tokens).toBe(1500)
    expect(parsed.token_usage.output_tokens).toBe(300)
    expect(parsed.token_usage.estimated_cost).toBe(0.0024)
  })
})

// --- Format: both ---

describe("reporter — format: both", () => {
  test("generates both HTML and JSON files", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "both", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)

    // Primary path should be HTML
    expect(path.endsWith(".html")).toBe(true)
    expect(existsSync(path)).toBe(true)
    // JSON file should also exist
    const jsonPath = path.replace(".html", ".json")
    expect(existsSync(jsonPath)).toBe(true)
  })

  test("returns HTML as the primary path", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "both", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)
    expect(path.endsWith(".html")).toBe(true)
  })

  test("both files have the same timestamp in their names", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "both", output: TEST_OUTPUT_DIR } },
    })
    const htmlPath = await generateReport(result)
    const jsonPath = htmlPath.replace(".html", ".json")

    const htmlName = htmlPath.split("/").pop()!.replace(".html", "")
    const jsonName = jsonPath.split("/").pop()!.replace(".json", "")
    expect(htmlName).toBe(jsonName)
  })

  test("JSON from 'both' also strips screenshots", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, report: { enabled: true, format: "both", output: TEST_OUTPUT_DIR } },
    })
    const htmlPath = await generateReport(result)
    const jsonPath = htmlPath.replace(".html", ".json")
    const content = readFileSync(jsonPath, "utf-8")

    expect(content).not.toContain("fakebase64data")
  })
})

// --- Token usage in HTML ---

describe("reporter — token usage in HTML", () => {
  test("HTML shows cost when token_usage is present", async () => {
    const result = buildMockResult()
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("Cost:")
    expect(html).toContain("$0.0024")
    expect(html).toContain("1500 in")
    expect(html).toContain("300 out")
  })

  test("HTML omits cost when token_usage is absent", async () => {
    const result = buildMockResult({ token_usage: undefined })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).not.toContain("Cost:")
  })
})

// --- Run name in filenames ---

describe("reporter — run name prefix", () => {
  test("uses config.name as filename prefix when set", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, name: "login-flow" },
    })
    const path = await generateReport(result)
    const filename = path.split("/").pop()!

    expect(filename).toMatch(/^login-flow-/)
    expect(filename.endsWith(".html")).toBe(true)
  })

  test("defaults to 'report' prefix when name is not set", async () => {
    const result = buildMockResult()
    const path = await generateReport(result)
    const filename = path.split("/").pop()!

    expect(filename).toMatch(/^report-/)
  })

  test("name prefix applies to JSON format too", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, name: "checkout", report: { enabled: true, format: "json", output: TEST_OUTPUT_DIR } },
    })
    const path = await generateReport(result)
    const filename = path.split("/").pop()!

    expect(filename).toMatch(/^checkout-/)
    expect(filename.endsWith(".json")).toBe(true)
  })

  test("name prefix applies to both HTML and JSON in 'both' mode", async () => {
    const result = buildMockResult({
      config: { ...buildMockResult().config, name: "signup", report: { enabled: true, format: "both", output: TEST_OUTPUT_DIR } },
    })
    const htmlPath = await generateReport(result)
    const jsonPath = htmlPath.replace(".html", ".json")

    expect(htmlPath.split("/").pop()!).toMatch(/^signup-/)
    expect(existsSync(jsonPath)).toBe(true)
    expect(jsonPath.split("/").pop()!).toMatch(/^signup-/)
  })
})
