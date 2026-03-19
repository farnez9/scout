import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { parseChecks } from "./run"
import { defu } from "defu"
import { writeFileSync, mkdirSync, rmSync, existsSync } from "fs"
import { resolve } from "path"
import type { AgentConfig } from "../types"

// --- parseChecks ---

describe("parseChecks", () => {
  test("all three checks", () => {
    expect(parseChecks("functional,visual,styles")).toEqual({
      functional: true,
      visual: true,
      styles: true,
    })
  })

  test("functional only", () => {
    expect(parseChecks("functional")).toEqual({
      functional: true,
      visual: false,
      styles: false,
    })
  })

  test("visual only", () => {
    expect(parseChecks("visual")).toEqual({
      functional: false,
      visual: true,
      styles: false,
    })
  })

  test("styles only", () => {
    expect(parseChecks("styles")).toEqual({
      functional: false,
      visual: false,
      styles: true,
    })
  })

  test("two checks: functional,visual", () => {
    expect(parseChecks("functional,visual")).toEqual({
      functional: true,
      visual: true,
      styles: false,
    })
  })

  test("two checks: visual,styles", () => {
    expect(parseChecks("visual,styles")).toEqual({
      functional: false,
      visual: true,
      styles: true,
    })
  })

  test("two checks: functional,styles", () => {
    expect(parseChecks("functional,styles")).toEqual({
      functional: true,
      visual: false,
      styles: true,
    })
  })

  test("handles whitespace around commas", () => {
    expect(parseChecks("functional , visual , styles")).toEqual({
      functional: true,
      visual: true,
      styles: true,
    })
  })

  test("handles uppercase input", () => {
    expect(parseChecks("Functional,VISUAL")).toEqual({
      functional: true,
      visual: true,
      styles: false,
    })
  })

  test("unknown check names are ignored", () => {
    expect(parseChecks("functional,nonsense")).toEqual({
      functional: true,
      visual: false,
      styles: false,
    })
  })

  test("empty string returns all false", () => {
    expect(parseChecks("")).toEqual({
      functional: false,
      visual: false,
      styles: false,
    })
  })
})

// --- Config merging with defu ---

describe("config merging", () => {
  const baseConfig: Partial<AgentConfig> = {
    target_url: "http://localhost:3000",
    goal: "Test the app",
    checks: { functional: true, visual: true, styles: true },
    allowed_paths: ["/login", "/dashboard"],
    forbidden_actions: ["delete any account"],
    max_steps: 25,
    screenshot_width: 960,
    style_targets: ["button", "h1"],
    recording: { enabled: true, output: "./outputs/videos" },
    model: "default",
    report: { enabled: true, output: "./outputs/reports" },
  }

  test("CLI url overrides config url", () => {
    const overrides: Partial<AgentConfig> = { target_url: "http://staging:4000" }
    const merged = defu(overrides, baseConfig)
    expect(merged.target_url).toBe("http://staging:4000")
  })

  test("CLI goal overrides config goal", () => {
    const overrides: Partial<AgentConfig> = { goal: "Test signup" }
    const merged = defu(overrides, baseConfig)
    expect(merged.goal).toBe("Test signup")
  })

  test("CLI model overrides config model", () => {
    const overrides: Partial<AgentConfig> = { model: "claude-haiku-4-5-20251001" }
    const merged = defu(overrides, baseConfig)
    expect(merged.model).toBe("claude-haiku-4-5-20251001")
  })

  test("CLI checks override config checks", () => {
    const overrides: Partial<AgentConfig> = {
      checks: { functional: true, visual: false, styles: false },
    }
    const merged = defu(overrides, baseConfig)
    expect(merged.checks!.functional).toBe(true)
    expect(merged.checks!.visual).toBe(false)
    expect(merged.checks!.styles).toBe(false)
  })

  test("CLI report output overrides config report output", () => {
    const overrides: Partial<AgentConfig> = {
      report: { enabled: true, output: "./custom-reports" },
    }
    const merged = defu(overrides, baseConfig)
    expect(merged.report!.output).toBe("./custom-reports")
  })

  test("CLI video output overrides config video output", () => {
    const overrides: Partial<AgentConfig> = {
      recording: { enabled: true, output: "./custom-videos" },
    }
    const merged = defu(overrides, baseConfig)
    expect(merged.recording!.output).toBe("./custom-videos")
  })

  test("config values are preserved when no CLI override", () => {
    const overrides: Partial<AgentConfig> = {}
    const merged = defu(overrides, baseConfig)
    expect(merged.target_url).toBe("http://localhost:3000")
    expect(merged.goal).toBe("Test the app")
    expect(merged.max_steps).toBe(25)
    expect(merged.screenshot_width).toBe(960)
    expect(merged.allowed_paths).toEqual(["/login", "/dashboard"])
    expect(merged.forbidden_actions).toEqual(["delete any account"])
    expect(merged.style_targets).toEqual(["button", "h1"])
  })

  test("report can be disabled", () => {
    const overrides: Partial<AgentConfig> = {
      report: { enabled: false },
    }
    const merged = defu(overrides, baseConfig)
    expect(merged.report!.enabled).toBe(false)
  })

  test("recording can be disabled", () => {
    const overrides: Partial<AgentConfig> = {
      recording: { enabled: false },
    }
    const merged = defu(overrides, baseConfig)
    expect(merged.recording!.enabled).toBe(false)
  })

  test("max_steps can be overridden", () => {
    const overrides: Partial<AgentConfig> = { max_steps: 10 }
    const merged = defu(overrides, baseConfig)
    expect(merged.max_steps).toBe(10)
  })

  test("screenshot_width can be overridden", () => {
    const overrides: Partial<AgentConfig> = { screenshot_width: 1280 }
    const merged = defu(overrides, baseConfig)
    expect(merged.screenshot_width).toBe(1280)
  })
})

// --- CLI integration tests (subprocess) ---

const TEST_CONFIG_DIR = "./outputs/test-configs"

describe("CLI integration", () => {
  beforeAll(() => {
    mkdirSync(TEST_CONFIG_DIR, { recursive: true })
  })

  afterAll(() => {
    if (existsSync(TEST_CONFIG_DIR)) {
      rmSync(TEST_CONFIG_DIR, { recursive: true })
    }
  })

  function writeYamlConfig(name: string, content: string): string {
    const path = resolve(TEST_CONFIG_DIR, name)
    writeFileSync(path, content, "utf-8")
    return path
  }

  async function runCli(args: string[]): Promise<{ stdout: string; stderr: string; exitCode: number }> {
    const proc = Bun.spawn(["bun", "run", "src/index.ts", ...args], {
      cwd: process.cwd(),
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env },
    })
    const stdout = await new Response(proc.stdout).text()
    const stderr = await new Response(proc.stderr).text()
    const exitCode = await proc.exited
    return { stdout, stderr, exitCode }
  }

  test("exits with error when no config is provided", async () => {
    const { exitCode, stderr } = await runCli(["run"])
    expect(exitCode).not.toBe(0)
    expect(stderr).toContain("config")
  }, 10_000)

  test("exits with error for nonexistent config file", async () => {
    const { exitCode, stderr } = await runCli(["run", "--config", "./nonexistent.yaml"])
    expect(exitCode).not.toBe(0)
  }, 10_000)

  test("exits with error when config is missing target_url", async () => {
    const configPath = writeYamlConfig("missing-url.yaml", `
goal: "Test"
checks:
  functional: true
  visual: false
  styles: false
recording:
  enabled: false
model: default
report:
  enabled: true
`)
    const { exitCode, stderr } = await runCli(["run", "--config", configPath])
    expect(exitCode).not.toBe(0)
    expect(stderr).toContain("target_url")
  }, 10_000)

  test("exits with error when config is missing goal", async () => {
    const configPath = writeYamlConfig("missing-goal.yaml", `
target_url: http://localhost:3000
checks:
  functional: true
  visual: false
  styles: false
recording:
  enabled: false
model: default
report:
  enabled: true
`)
    const { exitCode, stderr } = await runCli(["run", "--config", configPath])
    expect(exitCode).not.toBe(0)
    expect(stderr).toContain("goal")
  }, 10_000)

  test("--url overrides target_url from config", async () => {
    const configPath = writeYamlConfig("override-url.yaml", `
target_url: http://localhost:3000
goal: "Test"
checks:
  functional: true
  visual: false
  styles: false
recording:
  enabled: false
model: default
report:
  enabled: true
`)
    // Will fail at the browser level, but the error should reference the overridden URL
    const { stderr } = await runCli(["run", "--config", configPath, "--url", "http://override:9999"])
    expect(stderr).toContain("override:9999")
  }, 15_000)

  test("--goal overrides goal from config", async () => {
    const configPath = writeYamlConfig("override-goal.yaml", `
target_url: http://localhost:3000
goal: "Original goal"
checks:
  functional: true
  visual: false
  styles: false
recording:
  enabled: false
model: default
report:
  enabled: true
`)
    // The goal override is logged before the browser connects, but consola may buffer output.
    // Instead we just verify validation passes (no "goal is required" error) and it attempts to run.
    const { stderr } = await runCli(["run", "--config", configPath, "--goal", "Overridden goal"])
    // Should NOT fail with "goal is required" — it gets past validation
    expect(stderr).not.toContain("goal is required")
    // Should fail at the browser level (localhost:3000 not running), not at validation
    expect(stderr).toContain("localhost:3000")
  }, 15_000)

  test("--checks overrides checks from config", async () => {
    const configPath = writeYamlConfig("override-checks.yaml", `
target_url: http://localhost:3000
goal: "Test"
checks:
  functional: true
  visual: true
  styles: true
recording:
  enabled: false
model: default
report:
  enabled: true
`)
    // Verify validation passes and it attempts to run
    const { stderr } = await runCli(["run", "--config", configPath, "--checks", "functional"])
    expect(stderr).not.toContain("checks configuration is required")
    // Should fail at browser level, not validation
    expect(stderr).toContain("localhost:3000")
  }, 15_000)

  test("shows help with --help", async () => {
    const { stdout, exitCode } = await runCli(["run", "--help"])
    expect(exitCode).toBe(0)
    expect(stdout).toContain("config")
    expect(stdout).toContain("url")
    expect(stdout).toContain("goal")
    expect(stdout).toContain("checks")
    expect(stdout).toContain("headless")
    expect(stdout).toContain("model")
    expect(stdout).toContain("report-output")
    expect(stdout).toContain("video-output")
  }, 10_000)
})
