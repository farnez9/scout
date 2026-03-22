import { describe, test, expect } from "bun:test"

// Test the cost estimation logic extracted from agent.ts
// These constants and function mirror what's in agent.ts

const TOKEN_PRICING: Record<string, { input: number; output: number }> = {
  "claude-haiku-4-5": { input: 0.80, output: 4.00 },
  "claude-sonnet-4-5": { input: 3.00, output: 15.00 },
  "claude-opus-4": { input: 15.00, output: 75.00 },
}
const FALLBACK_PRICING = { input: 0.80, output: 4.00 }

function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
  const pricing = TOKEN_PRICING[model] ?? FALLBACK_PRICING
  return (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000
}

describe("estimateCost", () => {
  test("haiku pricing", () => {
    // 1M input = $0.80, 1M output = $4.00
    const cost = estimateCost("claude-haiku-4-5", 1_000_000, 1_000_000)
    expect(cost).toBeCloseTo(4.80, 2)
  })

  test("sonnet pricing", () => {
    // 1M input = $3.00, 1M output = $15.00
    const cost = estimateCost("claude-sonnet-4-5", 1_000_000, 1_000_000)
    expect(cost).toBeCloseTo(18.00, 2)
  })

  test("opus pricing", () => {
    // 1M input = $15.00, 1M output = $75.00
    const cost = estimateCost("claude-opus-4", 1_000_000, 1_000_000)
    expect(cost).toBeCloseTo(90.00, 2)
  })

  test("unknown model uses fallback (haiku) pricing", () => {
    const cost = estimateCost("some-future-model", 1_000_000, 1_000_000)
    expect(cost).toBeCloseTo(4.80, 2)
  })

  test("zero tokens returns zero cost", () => {
    expect(estimateCost("claude-haiku-4-5", 0, 0)).toBe(0)
  })

  test("typical 20-step functional run cost", () => {
    // ~4000 input tokens, ~1000 output tokens per step, 20 steps
    const inputTokens = 4000 * 20
    const outputTokens = 1000 * 20
    const cost = estimateCost("claude-haiku-4-5", inputTokens, outputTokens)
    // (80000 * 0.80 + 20000 * 4.00) / 1_000_000 = 0.064 + 0.08 = 0.144
    expect(cost).toBeCloseTo(0.144, 3)
  })

  test("input-only cost", () => {
    const cost = estimateCost("claude-haiku-4-5", 1_000_000, 0)
    expect(cost).toBeCloseTo(0.80, 2)
  })

  test("output-only cost", () => {
    const cost = estimateCost("claude-haiku-4-5", 0, 1_000_000)
    expect(cost).toBeCloseTo(4.00, 2)
  })
})
