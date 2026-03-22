import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { writeFileSync, mkdirSync, rmSync, existsSync } from "fs"
import { resolve } from "path"
import { defu } from "defu"
import type { AgentConfig } from "../types"

const TEST_CONFIG_DIR = "./outputs/test-format-configs"

describe("CLI --format flag", () => {
  beforeAll(() => {
    mkdirSync(TEST_CONFIG_DIR, { recursive: true })
  })

  afterAll(() => {
    if (existsSync(TEST_CONFIG_DIR)) {
      rmSync(TEST_CONFIG_DIR, { recursive: true })
    }
  })

  test("--format appears in help output", async () => {
    const proc = Bun.spawn(["bun", "run", "src/index.ts", "run", "--help"], {
      cwd: process.cwd(),
      stdout: "pipe",
      stderr: "pipe",
    })
    const stdout = await new Response(proc.stdout).text()
    await proc.exited

    expect(stdout).toContain("format")
  }, 10_000)

  test("report format merges correctly with defu", () => {
    const baseConfig: Partial<AgentConfig> = {
      target_url: "http://localhost:3000",
      goal: "Test",
      checks: { functional: true, visual: false, styles: false },
      model: "default",
      recording: { enabled: false },
      report: { enabled: true, format: "html", output: "./outputs/reports" },
    }

    // CLI override: format=json
    const cliOverrides: Partial<AgentConfig> = {
      report: { enabled: true, format: "json" },
    }

    const merged = defu(cliOverrides, baseConfig)
    expect(merged.report!.format).toBe("json")
    // Output should be preserved from base
    expect(merged.report!.output).toBe("./outputs/reports")
  })

  test("report format defaults to html when not specified", () => {
    const baseConfig: Partial<AgentConfig> = {
      report: { enabled: true, output: "./outputs/reports" },
    }
    const merged = defu({} as Partial<AgentConfig>, baseConfig)
    // format should be undefined, which reporter treats as "html"
    expect(merged.report!.format).toBeUndefined()
  })

  test("CLI visible override merges correctly", () => {
    const baseConfig: Partial<AgentConfig> = {
      target_url: "http://localhost:3000",
      visible: false,
    }
    const cliOverrides: Partial<AgentConfig> = { visible: true }
    const merged = defu(cliOverrides, baseConfig)
    expect(merged.visible).toBe(true)
  })

  test("visible defaults to false when not in config", () => {
    const baseConfig: Partial<AgentConfig> = {
      target_url: "http://localhost:3000",
    }
    const merged = defu({} as Partial<AgentConfig>, baseConfig)
    // visible should be undefined, which agent.ts treats as false (headless)
    expect(merged.visible ?? false).toBe(false)
  })
})
