import { describe, test, expect } from "bun:test"
import { isSensitiveField, redactParams, sanitizeUrl } from "./sanitize"

describe("isSensitiveField", () => {
  test("detects password fields", () => {
    expect(isSensitiveField("Password")).toBe(true)
    expect(isSensitiveField("password")).toBe(true)
    expect(isSensitiveField("new_password")).toBe(true)
    expect(isSensitiveField("PASSWD")).toBe(true)
  })

  test("detects token and secret fields", () => {
    expect(isSensitiveField("API Token")).toBe(true)
    expect(isSensitiveField("secret_key")).toBe(true)
    expect(isSensitiveField("api_key")).toBe(true)
    expect(isSensitiveField("apikey")).toBe(true)
  })

  test("detects financial fields", () => {
    expect(isSensitiveField("credit_card")).toBe(true)
    expect(isSensitiveField("CVV")).toBe(true)
    expect(isSensitiveField("SSN")).toBe(true)
    expect(isSensitiveField("PIN code")).toBe(true)
  })

  test("does not flag non-sensitive fields", () => {
    expect(isSensitiveField("Email")).toBe(false)
    expect(isSensitiveField("Username")).toBe(false)
    expect(isSensitiveField("First Name")).toBe(false)
    expect(isSensitiveField("Search")).toBe(false)
  })
})

describe("redactParams", () => {
  test("redacts text when name is a sensitive field", () => {
    const params = { role: "textbox", name: "Password", text: "hunter2" }
    const result = redactParams(params)
    expect(result.text).toBe("[REDACTED]")
    expect(result.role).toBe("textbox")
    expect(result.name).toBe("Password")
  })

  test("does not mutate original params", () => {
    const params = { role: "textbox", name: "Password", text: "hunter2" }
    redactParams(params)
    expect(params.text).toBe("hunter2")
  })

  test("leaves non-sensitive params unchanged", () => {
    const params = { role: "textbox", name: "Email", text: "user@test.com" }
    const result = redactParams(params)
    expect(result.text).toBe("user@test.com")
  })

  test("returns original object reference for non-sensitive fields", () => {
    const params = { role: "textbox", name: "Email", text: "user@test.com" }
    const result = redactParams(params)
    expect(result).toBe(params)
  })

  test("handles params without name field", () => {
    const params = { url: "http://localhost:3000" }
    const result = redactParams(params)
    expect(result).toBe(params)
  })

  test("handles params without text field", () => {
    const params = { role: "button", name: "Reset Password" }
    const result = redactParams(params)
    expect(result).toEqual({ role: "button", name: "Reset Password" })
  })
})

describe("sanitizeUrl", () => {
  test("strips username and password from URL", () => {
    const result = sanitizeUrl("http://admin:secret123@localhost:3000/app")
    expect(result).not.toContain("admin")
    expect(result).not.toContain("secret123")
    expect(result).toContain("localhost:3000/app")
  })

  test("strips username only", () => {
    const result = sanitizeUrl("http://admin@localhost:3000")
    expect(result).not.toContain("admin@")
    expect(result).toContain("localhost:3000")
  })

  test("leaves clean URLs unchanged", () => {
    expect(sanitizeUrl("http://localhost:3000/login")).toBe("http://localhost:3000/login")
    expect(sanitizeUrl("https://staging.example.com")).toBe("https://staging.example.com/")
  })

  test("preserves query parameters", () => {
    const result = sanitizeUrl("http://user:pass@localhost:3000/search?q=test&page=2")
    expect(result).toContain("q=test")
    expect(result).toContain("page=2")
    expect(result).not.toContain("user")
    expect(result).not.toContain("pass")
  })

  test("preserves hash fragments", () => {
    const result = sanitizeUrl("http://user:pass@localhost:3000/app#section")
    expect(result).toContain("#section")
    expect(result).not.toContain("user")
  })

  test("returns original string for invalid URLs", () => {
    expect(sanitizeUrl("not-a-url")).toBe("not-a-url")
    expect(sanitizeUrl("")).toBe("")
  })
})
