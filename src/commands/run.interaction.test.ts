import { describe, test, expect } from "bun:test"
import { defu } from "defu"
import type { AgentConfig } from "../types"

describe("interaction_mode config merging", () => {
  test("CLI interaction_mode overrides config", () => {
    const baseConfig: Partial<AgentConfig> = {
      target_url: "http://localhost:3000",
      interaction_mode: "auto",
    }
    const cliOverrides: Partial<AgentConfig> = { interaction_mode: "confirm" }
    const merged = defu(cliOverrides, baseConfig)
    expect(merged.interaction_mode).toBe("confirm")
  })

  test("config interaction_mode preserved when no CLI override", () => {
    const baseConfig: Partial<AgentConfig> = {
      target_url: "http://localhost:3000",
      interaction_mode: "supervised",
    }
    const merged = defu({} as Partial<AgentConfig>, baseConfig)
    expect(merged.interaction_mode).toBe("supervised")
  })

  test("defaults to undefined when not set (agent.ts treats as auto)", () => {
    const baseConfig: Partial<AgentConfig> = {
      target_url: "http://localhost:3000",
    }
    const merged = defu({} as Partial<AgentConfig>, baseConfig)
    expect(merged.interaction_mode).toBeUndefined()
    // Agent treats undefined as "auto"
    expect(merged.interaction_mode ?? "auto").toBe("auto")
  })

  test("confirm mode merges with other overrides", () => {
    const baseConfig: Partial<AgentConfig> = {
      target_url: "http://localhost:3000",
      goal: "Test login",
      interaction_mode: "auto",
      visible: false,
    }
    const cliOverrides: Partial<AgentConfig> = {
      interaction_mode: "confirm",
      visible: true,
    }
    const merged = defu(cliOverrides, baseConfig)
    expect(merged.interaction_mode).toBe("confirm")
    expect(merged.visible).toBe(true)
    expect(merged.goal).toBe("Test login")
  })

  test("supervised mode merges with other overrides", () => {
    const baseConfig: Partial<AgentConfig> = {
      target_url: "http://localhost:3000",
      forbidden_actions: ["delete any account"],
      interaction_mode: "auto",
    }
    const cliOverrides: Partial<AgentConfig> = {
      interaction_mode: "supervised",
    }
    const merged = defu(cliOverrides, baseConfig)
    expect(merged.interaction_mode).toBe("supervised")
    expect(merged.forbidden_actions).toEqual(["delete any account"])
  })
})

describe("--interaction-mode CLI flag", () => {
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

  test("--interaction-mode appears in help output", async () => {
    const { stdout } = await runCli(["run", "--help"])
    expect(stdout).toContain("interaction-mode")
  }, 10_000)

  test("--visible appears in help output", async () => {
    const { stdout } = await runCli(["run", "--help"])
    expect(stdout).toContain("visible")
  }, 10_000)
})
