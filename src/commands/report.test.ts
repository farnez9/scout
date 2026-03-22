import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { existsSync, writeFileSync, mkdirSync, rmSync } from "fs"
import { resolve } from "path"
import { findLatestReport } from "./report"

const TEST_REPORT_DIR = "./outputs/test-report-cmd"

describe("findLatestReport", () => {
  beforeEach(() => {
    if (existsSync(TEST_REPORT_DIR)) {
      rmSync(TEST_REPORT_DIR, { recursive: true })
    }
    mkdirSync(TEST_REPORT_DIR, { recursive: true })
  })

  afterEach(() => {
    if (existsSync(TEST_REPORT_DIR)) {
      rmSync(TEST_REPORT_DIR, { recursive: true })
    }
  })

  test("returns null for nonexistent directory", () => {
    const result = findLatestReport("./outputs/nonexistent-dir-12345")
    expect(result).toBeNull()
  })

  test("returns null for empty directory", () => {
    const emptyDir = resolve(TEST_REPORT_DIR, "empty")
    mkdirSync(emptyDir, { recursive: true })
    const result = findLatestReport(emptyDir)
    expect(result).toBeNull()
  })

  test("returns null when directory has no report files", () => {
    writeFileSync(resolve(TEST_REPORT_DIR, "readme.txt"), "not a report", "utf-8")
    const result = findLatestReport(TEST_REPORT_DIR)
    expect(result).toBeNull()
  })

  test("finds a single HTML report", () => {
    const reportPath = resolve(TEST_REPORT_DIR, "report-2026-03-22T10-00-00.html")
    writeFileSync(reportPath, "<html>report</html>", "utf-8")

    const result = findLatestReport(TEST_REPORT_DIR)
    expect(result).toBe(reportPath)
  })

  test("finds a single JSON report", () => {
    const reportPath = resolve(TEST_REPORT_DIR, "report-2026-03-22T10-00-00.json")
    writeFileSync(reportPath, '{"goal":"test"}', "utf-8")

    const result = findLatestReport(TEST_REPORT_DIR)
    expect(result).toBe(reportPath)
  })

  test("returns the most recently modified report", async () => {
    const olderPath = resolve(TEST_REPORT_DIR, "report-2026-03-20T10-00-00.html")
    const newerPath = resolve(TEST_REPORT_DIR, "report-2026-03-22T10-00-00.html")
    writeFileSync(olderPath, "<html>older</html>", "utf-8")
    // Small delay so mtime differs
    await new Promise((r) => setTimeout(r, 50))
    writeFileSync(newerPath, "<html>newer</html>", "utf-8")

    const result = findLatestReport(TEST_REPORT_DIR)
    expect(result).toBe(newerPath)
  })

  test("picks most recent across HTML and JSON files", async () => {
    const htmlPath = resolve(TEST_REPORT_DIR, "report-2026-03-20T10-00-00.html")
    const jsonPath = resolve(TEST_REPORT_DIR, "report-2026-03-22T10-00-00.json")
    writeFileSync(htmlPath, "<html>report</html>", "utf-8")
    await new Promise((r) => setTimeout(r, 50))
    writeFileSync(jsonPath, '{"goal":"test"}', "utf-8")

    const result = findLatestReport(TEST_REPORT_DIR)
    expect(result).toBe(jsonPath)
  })

  test("ignores non-report files", async () => {
    writeFileSync(resolve(TEST_REPORT_DIR, "notes.txt"), "not a report", "utf-8")
    writeFileSync(resolve(TEST_REPORT_DIR, "data.csv"), "a,b,c", "utf-8")
    await new Promise((r) => setTimeout(r, 50))
    const reportPath = resolve(TEST_REPORT_DIR, "report-2026-03-22.html")
    writeFileSync(reportPath, "<html>report</html>", "utf-8")

    const result = findLatestReport(TEST_REPORT_DIR)
    expect(result).toBe(reportPath)
  })
})

// --- CLI integration (help only, no file opening) ---

describe("report command CLI", () => {
  async function runCli(args: string[]): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    const proc = Bun.spawn(["bun", "run", "src/index.ts", ...args], {
      cwd: process.cwd(),
      stdout: "pipe",
      stderr: "pipe",
    })
    const stdout = await new Response(proc.stdout).text()
    const stderr = await new Response(proc.stderr).text()
    const exitCode = await proc.exited
    return { stdout, stderr, exitCode }
  }

  test("shows help with --help", async () => {
    const { stdout, exitCode } = await runCli(["report", "--help"])
    expect(exitCode).toBe(0)
    expect(stdout).toContain("report")
    expect(stdout).toContain("dir")
    expect(stdout).toContain("last")
  }, 10_000)
})
