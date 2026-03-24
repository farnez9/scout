import { describe, test, expect, beforeAll, afterAll } from "bun:test"
import { BrowserController } from "./browser"

describe("BrowserController — a11y tree length cap", () => {
  let browser: BrowserController

  beforeAll(async () => {
    browser = new BrowserController({
      headless: true,
      recording: { enabled: false },
    })
    await browser.launch()
  }, 30_000)

  afterAll(async () => {
    try {
      await browser.close()
    } catch {}
  })

  test("short a11y tree is returned unchanged", async () => {
    const html = `data:text/html,${encodeURIComponent(`
      <html><body>
        <h1>Simple Page</h1>
        <button>Click me</button>
      </body></html>
    `)}`
    await browser.navigate(html)
    const snapshot = await browser.getA11ySnapshot()

    expect(snapshot).toContain("Simple Page")
    expect(snapshot).toContain("Click me")
    expect(snapshot).not.toContain("[truncated")
  }, 10_000)

  test("long a11y tree is truncated with element count", async () => {
    // Generate a page with many elements to exceed 8000 chars
    const items = Array.from({ length: 500 }, (_, i) =>
      `<li><a href="/item-${i}">Item number ${i} with a longer description to pad the tree</a></li>`
    ).join("\n")
    const html = `data:text/html,${encodeURIComponent(`
      <html><body>
        <h1>Big List Page</h1>
        <ul>${items}</ul>
      </body></html>
    `)}`
    await browser.navigate(html)
    const snapshot = await browser.getA11ySnapshot()

    expect(snapshot.length).toBeLessThanOrEqual(8_200) // some slack for the truncation note
    expect(snapshot).toContain("[truncated")
    expect(snapshot).toMatch(/\d+ more elements/)
  }, 15_000)

  test("truncation cuts at a newline boundary", async () => {
    const items = Array.from({ length: 500 }, (_, i) =>
      `<li><a href="/item-${i}">Item number ${i} with padding text here</a></li>`
    ).join("\n")
    const html = `data:text/html,${encodeURIComponent(`
      <html><body><ul>${items}</ul></body></html>
    `)}`
    await browser.navigate(html)
    const snapshot = await browser.getA11ySnapshot()

    // The truncation note should be on its own line
    const lines = snapshot.split("\n")
    const lastLine = lines[lines.length - 1]!
    expect(lastLine).toContain("[truncated")
  }, 15_000)
})
