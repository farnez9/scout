/**
 * Tests for local-first guardrail checks (no API calls).
 * Verifies keyword matching, caching, and the local/API fallback flow.
 */
import { describe, test, expect } from "bun:test"
import { validateAction, type GuardrailContext, type GuardrailResult } from "./guardrails"
import Anthropic from "@anthropic-ai/sdk"
import type { AgentConfig } from "../types"

const baseConfig: AgentConfig = {
  target_url: "http://localhost:3000",
  goal: "Test the app",
  checks: { functional: true, visual: false, styles: false },
  forbidden_actions: ["delete any account or data", "submit payment information", "change account email or password"],
  recording: { enabled: false },
  model: "default",
  report: { enabled: true },
}

function makeCtx(): GuardrailContext {
  return {
    client: new Anthropic(),
    cache: new Map<string, GuardrailResult>(),
  }
}

describe("guardrails — local keyword matching (no API calls)", () => {
  test("blocks click on 'Delete Account Data' — all keywords match", async () => {
    const config = { ...baseConfig, forbidden_actions: ["delete account data"] }
    const result = await validateAction("click", { role: "button", name: "Delete Account Data" }, config)
    expect(result.allowed).toBe(false)
    expect(result.reason).toContain("blocked")
  })

  test("allows click on 'Sign In' — no keywords match any rule", async () => {
    const result = await validateAction("click", { role: "button", name: "Sign In" }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("allows click on 'Form' link — no keywords match", async () => {
    const result = await validateAction("click", { role: "link", name: "Form" }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("allows typing into 'First name' — no keywords match", async () => {
    const result = await validateAction("type", { role: "textbox", name: "First name", text: "John" }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("allows scroll — not a guarded action type", async () => {
    const result = await validateAction("scroll", { direction: "down", amount: 300 }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("allows wait — not a guarded action type", async () => {
    const result = await validateAction("wait", { ms: 1000 }, baseConfig)
    expect(result.allowed).toBe(true)
  })

  test("allows anything when forbidden_actions is empty", async () => {
    const config = { ...baseConfig, forbidden_actions: [] }
    const result = await validateAction("click", { role: "button", name: "Delete Everything" }, config)
    expect(result.allowed).toBe(true)
  })

  test("blocks 'Submit Payment' — matches 'submit payment information'", async () => {
    const config = { ...baseConfig, forbidden_actions: ["submit payment information"] }
    const result = await validateAction("click", { role: "button", name: "Submit Payment Information" }, config)
    expect(result.allowed).toBe(false)
    expect(result.reason).toContain("blocked")
  })

  test("blocks select_option on forbidden action", async () => {
    const config = { ...baseConfig, forbidden_actions: ["delete account"] }
    const result = await validateAction("select_option", { role: "combobox", name: "Delete Account", value: "yes" }, config)
    expect(result.allowed).toBe(false)
  })

  test("blocks check action on forbidden action", async () => {
    const config = { ...baseConfig, forbidden_actions: ["delete account"] }
    const result = await validateAction("check", { role: "checkbox", name: "Delete Account", checked: true }, config)
    expect(result.allowed).toBe(false)
  })

  test("keyword matching is case-insensitive", async () => {
    const config = { ...baseConfig, forbidden_actions: ["DELETE ACCOUNT"] }
    const result = await validateAction("click", { role: "button", name: "delete account" }, config)
    expect(result.allowed).toBe(false)
  })

  test("blocks when rule uses negation phrasing — stop words stripped", async () => {
    // "do not delete any account" → keywords: ["delete", "account"] (stop words removed)
    const config = { ...baseConfig, forbidden_actions: ["do not delete any account"] }
    const result = await validateAction("click", { role: "button", name: "Delete Account" }, config)
    expect(result.allowed).toBe(false)
    expect(result.reason).toContain("blocked")
  })

  test("keyword matching uses substring inclusion", async () => {
    // "payments" contains "payment" via substring
    const config = { ...baseConfig, forbidden_actions: ["submit payment"] }
    const result = await validateAction("click", { role: "button", name: "Submit Payments" }, config)
    expect(result.allowed).toBe(false)
  })
})

describe("guardrails — cache", () => {
  test("caches API results for identical action descriptions", async () => {
    const ctx = makeCtx()
    // Pre-populate cache with a result
    ctx.cache.set("click button Account Settings", { allowed: true })

    // This action has partial keyword match ("account") so would normally need API call
    // But the cache should return immediately
    const config = { ...baseConfig, forbidden_actions: ["delete any account or data"] }
    const result = await validateAction("click", { role: "button", name: "Account Settings" }, config, ctx)
    expect(result.allowed).toBe(true)
  })

  test("cache miss for different action descriptions", async () => {
    const ctx = makeCtx()
    ctx.cache.set("click button Other Thing", { allowed: true })

    // "Sign In" has no keyword match → resolved locally, cache not consulted
    const result = await validateAction("click", { role: "button", name: "Sign In" }, baseConfig, ctx)
    expect(result.allowed).toBe(true)
    // Cache should still only have the one entry
    expect(ctx.cache.size).toBe(1)
  })
})

describe("guardrails — without context (no API fallback)", () => {
  test("ambiguous action without ctx falls through as allowed with warning", async () => {
    // "Account Settings" partially matches "delete any account or data" → ambiguous
    // Without ctx, should allow (fail open)
    const result = await validateAction("click", { role: "button", name: "Account Settings" }, baseConfig)
    expect(result.allowed).toBe(true)
  })
})
