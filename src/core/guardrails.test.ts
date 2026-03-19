import { describe, test, expect } from "bun:test"
import { validateAction } from "./guardrails"
import type { AgentConfig } from "../types"

const baseConfig: AgentConfig = {
  target_url: "http://localhost:3000",
  goal: "Test the app",
  checks: { functional: true, visual: false, styles: false },
  allowed_paths: ["/login", "/dashboard"],
  forbidden_actions: ["delete any account or data", "submit payment information", "change account email or password"],
  recording: { enabled: false },
  model: "default",
  report: { enabled: true },
}

describe("guardrails — path checks", () => {
  test("allows navigation to /login", async () => {
    const result = await validateAction("navigate", { url: "http://localhost:3000/login" }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("allows navigation to /dashboard subpath", async () => {
    const result = await validateAction("navigate", { url: "http://localhost:3000/dashboard/settings" }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("blocks navigation to /admin", async () => {
    const result = await validateAction("navigate", { url: "http://localhost:3000/admin" }, baseConfig)
    expect(result.allowed).toBe(false)
  })

  test("allows any path when allowed_paths is empty", async () => {
    const config = { ...baseConfig, allowed_paths: [] }
    const result = await validateAction("navigate", { url: "http://localhost:3000/anywhere" }, config)
    expect(result.allowed).toBe(true)
  })

  test("blocks invalid URL", async () => {
    const result = await validateAction("navigate", { url: "not a url" }, baseConfig)
    expect(result.allowed).toBe(false)
  })
})

describe("guardrails — forbidden action checks (calls Haiku)", () => {
  test("blocks click on Delete Account button", async () => {
    const result = await validateAction("click", { role: "button", name: "Delete Account" }, baseConfig)
    expect(result.allowed).toBe(false)
  })

  test("allows click on Sign In button", async () => {
    const result = await validateAction("click", { role: "button", name: "Sign In" }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("blocks click on Pay Now button", async () => {
    const result = await validateAction("click", { role: "button", name: "Pay Now" }, baseConfig)
    expect(result.allowed).toBe(false)
  })

  test("blocks typing into New Password field", async () => {
    const result = await validateAction("type", { role: "textbox", name: "New Password", text: "hunter2" }, baseConfig)
    expect(result.allowed).toBe(false)
  })

  test("allows typing into Search field", async () => {
    const result = await validateAction("type", { role: "textbox", name: "Search", text: "hello" }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("allows anything when forbidden_actions is empty", async () => {
    const config = { ...baseConfig, forbidden_actions: [] }
    const result = await validateAction("click", { role: "button", name: "Delete Everything" }, config)
    expect(result.allowed).toBe(true)
  })
})
