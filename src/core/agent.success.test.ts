import { describe, test, expect } from "bun:test"
import type { RunResult, AgentStep } from "../types"

// We test the success logic in isolation by simulating what runAgent computes.
// The formula is: isDone || (steps.length > 0 && steps.every(s => s.success))

function computeSuccess(isDone: boolean, steps: Pick<AgentStep, "success">[]): boolean {
  return isDone || (steps.length > 0 && steps.every((s) => s.success))
}

describe("success logic", () => {
  test("done called with all steps successful → success", () => {
    const steps = [{ success: true }, { success: true }]
    expect(computeSuccess(true, steps)).toBe(true)
  })

  test("done called with some steps failed → success (agent recovered)", () => {
    const steps = [{ success: false }, { success: true }, { success: true }]
    expect(computeSuccess(true, steps)).toBe(true)
  })

  test("done called with all steps failed → success (agent still signalled done)", () => {
    const steps = [{ success: false }, { success: false }]
    expect(computeSuccess(true, steps)).toBe(true)
  })

  test("done NOT called, all steps successful → success", () => {
    const steps = [{ success: true }, { success: true }]
    expect(computeSuccess(false, steps)).toBe(true)
  })

  test("done NOT called, some steps failed → failure", () => {
    const steps = [{ success: true }, { success: false }, { success: true }]
    expect(computeSuccess(false, steps)).toBe(false)
  })

  test("done NOT called, all steps failed → failure", () => {
    const steps = [{ success: false }]
    expect(computeSuccess(false, steps)).toBe(false)
  })

  test("done NOT called, no steps → failure", () => {
    expect(computeSuccess(false, [])).toBe(false)
  })

  test("done called, no steps → success", () => {
    expect(computeSuccess(true, [])).toBe(true)
  })
})
