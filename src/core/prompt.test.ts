import { describe, test, expect } from "bun:test"
import { formatAction } from "./prompt"

describe("formatAction", () => {
  test("formats action with params", () => {
    const result = formatAction("click", { role: "button", name: "Submit" }, "")
    expect(result).toContain("click(")
    expect(result).toContain('role="button"')
    expect(result).toContain('name="Submit"')
  })

  test("includes reasoning when provided", () => {
    const result = formatAction("navigate", { url: "http://localhost:3000" }, "Going to login page")
    expect(result).toContain("navigate(")
    expect(result).toContain("Reasoning: Going to login page")
  })

  test("omits reasoning line when empty", () => {
    const result = formatAction("scroll", { direction: "down", amount: 300 }, "")
    expect(result).not.toContain("Reasoning:")
  })

  test("truncates long reasoning at 200 chars", () => {
    const longReasoning = "A".repeat(250)
    const result = formatAction("click", { role: "link", name: "Next" }, longReasoning)
    expect(result).toContain("...")
    expect(result).not.toContain("A".repeat(250))
  })

  test("handles empty params", () => {
    const result = formatAction("done", {}, "Finished testing")
    expect(result).toContain("done()")
    expect(result).toContain("Reasoning: Finished testing")
  })
})
