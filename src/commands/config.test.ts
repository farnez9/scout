import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync } from "fs"
import { resolve } from "path"
import { homedir } from "os"

const SCOUT_CONFIG_PATH = resolve(homedir(), ".scout", "config.json")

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

describe("config command — set", () => {
  const tempConfigDir = "./outputs/test-config-cmd"
  const tempConfigFile = resolve(tempConfigDir, "test.yaml")

  beforeEach(() => {
    mkdirSync(tempConfigDir, { recursive: true })
    writeFileSync(tempConfigFile, "target_url: http://localhost:3000\n", "utf-8")
  })

  afterEach(() => {
    if (existsSync(tempConfigDir)) {
      rmSync(tempConfigDir, { recursive: true })
    }
  })

  test("scout config set <path> exits 0 and writes config file", async () => {
    const result = await runCli(["config", "set", tempConfigFile])
    expect(result.exitCode).toBe(0)

    // Verify side effect: config file written with absolute path
    expect(existsSync(SCOUT_CONFIG_PATH)).toBe(true)
    const stored = JSON.parse(readFileSync(SCOUT_CONFIG_PATH, "utf-8"))
    expect(stored.defaultConfig).toBe(resolve(tempConfigFile))
  }, 10_000)

  test("scout config set with nonexistent file warns but still saves", async () => {
    const result = await runCli(["config", "set", "./nonexistent.yaml"])
    expect(result.exitCode).toBe(0)
    // warn goes to stderr
    expect(result.stderr).toContain("does not exist")

    // Still saves despite warning
    const stored = JSON.parse(readFileSync(SCOUT_CONFIG_PATH, "utf-8"))
    expect(stored.defaultConfig).toBe(resolve("./nonexistent.yaml"))
  }, 10_000)
})

describe("config command — show", () => {
  test("scout config show exits 0", async () => {
    const result = await runCli(["config", "show"])
    expect(result.exitCode).toBe(0)
  }, 10_000)
})

describe("config command — delete", () => {
  test("scout config delete exits 0 and removes config file", async () => {
    // First set something
    await runCli(["config", "set", "./agent.config.example.yaml"])
    expect(existsSync(SCOUT_CONFIG_PATH)).toBe(true)

    // Now delete
    const result = await runCli(["config", "delete"])
    expect(result.exitCode).toBe(0)
    expect(existsSync(SCOUT_CONFIG_PATH)).toBe(false)
  }, 15_000)
})

describe("config command — round trip", () => {
  const tempConfigDir = "./outputs/test-config-roundtrip"
  const tempConfigFile = resolve(tempConfigDir, "roundtrip.yaml")

  beforeEach(() => {
    mkdirSync(tempConfigDir, { recursive: true })
    writeFileSync(tempConfigFile, "target_url: http://localhost:3000\n", "utf-8")
  })

  afterEach(() => {
    if (existsSync(tempConfigDir)) {
      rmSync(tempConfigDir, { recursive: true })
    }
    // Clean up scout config after round trip test
    if (existsSync(SCOUT_CONFIG_PATH)) {
      rmSync(SCOUT_CONFIG_PATH)
    }
  })

  test("set → verify → delete → verify round trip", async () => {
    const absolutePath = resolve(tempConfigFile)

    // Set
    const setResult = await runCli(["config", "set", tempConfigFile])
    expect(setResult.exitCode).toBe(0)

    // Verify written
    const stored = JSON.parse(readFileSync(SCOUT_CONFIG_PATH, "utf-8"))
    expect(stored.defaultConfig).toBe(absolutePath)

    // Delete
    const deleteResult = await runCli(["config", "delete"])
    expect(deleteResult.exitCode).toBe(0)

    // Verify deleted
    expect(existsSync(SCOUT_CONFIG_PATH)).toBe(false)
  }, 20_000)
})
