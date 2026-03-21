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
      model: "default",
      recording: { enabled: false },
      report: { enabled: true, output: TEST_OUTPUT_DIR },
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

// --- Edge cases ---

describe("reporter — edge cases", () => {
  test("zero findings shows 'No issues found'", async () => {
    const result = buildMockResult({ findings: [] })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("No issues found")
  })

  test("zero steps still generates valid HTML", async () => {
    const result = buildMockResult({ steps: [], total_steps: 0 })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("<!DOCTYPE html>")
    expect(html).toContain("Steps")
  })

  test("findings sorted by severity: error before warning before info", async () => {
    const result = buildMockResult({
      findings: [
        { check: "functional", severity: "info", message: "Info message" },
        { check: "functional", severity: "error", message: "Error message" },
        { check: "functional", severity: "warning", message: "Warning message" },
      ],
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    const errorPos = html.indexOf("Error message")
    const warningPos = html.indexOf("Warning message")
    const infoPos = html.indexOf("Info message")

    expect(errorPos).toBeLessThan(warningPos)
    expect(warningPos).toBeLessThan(infoPos)
  })

  test("all three check types appear in findings", async () => {
    const result = buildMockResult({
      findings: [
        { check: "functional", severity: "error", message: "Functional issue" },
        { check: "visual", severity: "warning", message: "Visual issue" },
        { check: "styles", severity: "info", message: "Styles issue" },
      ],
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("functional")
    expect(html).toContain("visual")
    expect(html).toContain("styles")
    expect(html).toContain("Functional issue")
    expect(html).toContain("Visual issue")
    expect(html).toContain("Styles issue")
  })

  test("finding with element shows the element", async () => {
    const result = buildMockResult({
      findings: [
        { check: "functional", severity: "warning", message: "Missing label", element: "button.submit" },
      ],
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("button.submit")
  })

  test("step with error shows error message", async () => {
    const result = buildMockResult({
      steps: [
        {
          index: 0,
          action: "click",
          reasoning: "Clicking a button",
          params: { role: "button", name: "Submit" },
          context: { url: "http://localhost:3000", is_checkpoint: false },
          findings: [],
          success: false,
          error: "Element not found: button Submit",
          timestamp: "2026-03-18T10:00:01.000Z",
        },
      ],
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("failed")
    expect(html).toContain("Element not found: button Submit")
  })

  test("step with screenshot embeds base64 image", async () => {
    const fakeB64 = "iVBORw0KGgoAAAANSUhEUg=="
    const result = buildMockResult({
      steps: [
        {
          index: 0,
          action: "navigate",
          reasoning: "Going to homepage",
          params: { url: "http://localhost:3000" },
          context: { url: "http://localhost:3000", is_checkpoint: true, screenshot_b64: fakeB64 },
          findings: [],
          success: true,
          timestamp: "2026-03-18T10:00:01.000Z",
        },
      ],
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain(`data:image/jpeg;base64,${fakeB64}`)
  })

  test("video path is shown when present", async () => {
    const result = buildMockResult({ video_path: "./outputs/videos/session.webm" })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("Video")
    expect(html).toContain("./outputs/videos/session.webm")
  })

  test("no video section when video_path is absent", async () => {
    const result = buildMockResult({ video_path: undefined })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    // Should not have a Video section header followed by a path
    const videoSectionRegex = /<h2>Video<\/h2>/
    expect(videoSectionRegex.test(html)).toBe(false)
  })

  test("custom output directory is used", async () => {
    const customDir = "./outputs/test-custom-reports"
    const result = buildMockResult({
      config: {
        ...buildMockResult().config,
        report: { enabled: true, output: customDir },
      },
    })

    try {
      const path = await generateReport(result)
      expect(path).toContain("test-custom-reports")
      expect(existsSync(path)).toBe(true)
    } finally {
      if (existsSync(customDir)) {
        rmSync(customDir, { recursive: true })
      }
    }
  })

  test("HTML shows active checks", async () => {
    const result = buildMockResult({
      config: {
        ...buildMockResult().config,
        checks: { functional: true, visual: false, styles: true },
      },
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("functional")
    expect(html).toContain("styles")
  })

  test("redacts password values in step params", async () => {
    const result = buildMockResult({
      steps: [
        {
          index: 0,
          action: "type",
          reasoning: "Typing password",
          params: { role: "textbox", name: "Password", text: "hunter2" },
          context: { url: "http://localhost:3000/login", is_checkpoint: false },
          findings: [],
          success: true,
          timestamp: "2026-03-18T10:00:01.000Z",
        },
      ],
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).not.toContain("hunter2")
    expect(html).toContain("[REDACTED]")
  })

  test("does not redact non-sensitive field values", async () => {
    const result = buildMockResult({
      steps: [
        {
          index: 0,
          action: "type",
          reasoning: "Typing email",
          params: { role: "textbox", name: "Email", text: "user@test.com" },
          context: { url: "http://localhost:3000/login", is_checkpoint: false },
          findings: [],
          success: true,
          timestamp: "2026-03-18T10:00:01.000Z",
        },
      ],
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("user@test.com")
    expect(html).not.toContain("[REDACTED]")
  })

  test("strips credentials from target_url in report", async () => {
    const result = buildMockResult({
      config: {
        ...buildMockResult().config,
        target_url: "http://admin:secret@localhost:3000",
      },
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).not.toContain("admin")
    expect(html).not.toContain("secret")
    expect(html).toContain("localhost:3000")
  })

  test("duration is formatted correctly", async () => {
    const result = buildMockResult({
      started_at: "2026-03-18T10:00:00.000Z",
      finished_at: "2026-03-18T10:02:30.000Z",
    })
    const path = await generateReport(result)
    const html = readFileSync(path, "utf-8")

    expect(html).toContain("2m 30s")
  })

})
