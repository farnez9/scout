import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { writeFileSync, mkdirSync, rmSync, existsSync } from "fs"
import { resolve } from "path"

const TEST_CONFIG_DIR = "./outputs/test-storage-configs"

describe("storage_state validation", () => {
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

  test("exits with error when storage_state file does not exist", async () => {
    const configPath = writeYamlConfig("missing-storage.yaml", `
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
storage_state: ./nonexistent-auth.json
`)
    const { exitCode, stderr } = await runCli(["run", "--config", configPath])
    expect(exitCode).not.toBe(0)
    expect(stderr).toContain("Storage state file not found")
  }, 10_000)

  test("error message includes the resolved file path", async () => {
    const configPath = writeYamlConfig("missing-storage-path.yaml", `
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
storage_state: ./my-auth.json
`)
    const { exitCode, stderr } = await runCli(["run", "--config", configPath])
    expect(exitCode).not.toBe(0)
    expect(stderr).toContain("Storage state file not found")
    expect(stderr).toContain("my-auth.json")
  }, 10_000)

  test("resolves storage_state path relative to config file directory", async () => {
    // Create a subdirectory with a config that references a sibling file
    const subDir = resolve(TEST_CONFIG_DIR, "subdir")
    mkdirSync(subDir, { recursive: true })

    const configPath = writeYamlConfig("subdir/storage-relative.yaml", `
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
storage_state: ./auth-tokens.json
`)
    // The storage_state path should be resolved relative to the config file's directory (subdir),
    // not the cwd. Since auth-tokens.json doesn't exist in subdir, it should fail with the correct path.
    const { exitCode, stderr } = await runCli(["run", "--config", configPath])
    expect(exitCode).not.toBe(0)
    expect(stderr).toContain("Storage state file not found")
    // The resolved path should include the subdir
    expect(stderr).toContain("subdir")
  }, 10_000)
})
