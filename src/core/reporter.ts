import { mkdirSync, writeFileSync } from "fs"
import { resolve } from "path"
import consola from "consola"
import type { RunResult, CheckFinding, AgentStep } from "../types"
import { redactParams, sanitizeUrl } from "./sanitize"

const DEFAULT_OUTPUT_DIR = "./outputs/reports"

function formatTimestamp(iso: string): string {
  return iso.replace(/:/g, "-").replace(/\.\d+Z$/, "")
}

function formatDuration(startedAt: string, finishedAt: string): string {
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime()
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  if (minutes > 0) {
    return `${minutes}m ${remainingSeconds}s`
  }
  return `${seconds}s`
}

function severityOrder(severity: CheckFinding["severity"]): number {
  switch (severity) {
    case "error": return 0
    case "warning": return 1
    case "info": return 2
  }
}

function severityColor(severity: CheckFinding["severity"]): string {
  switch (severity) {
    case "error": return "#dc2626"
    case "warning": return "#d97706"
    case "info": return "#2563eb"
  }
}

function severityBg(severity: CheckFinding["severity"]): string {
  switch (severity) {
    case "error": return "#fef2f2"
    case "warning": return "#fffbeb"
    case "info": return "#eff6ff"
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}


function renderFindingsSection(findings: CheckFinding[]): string {
  if (findings.length === 0) {
    return `<div class="section"><h2>Findings</h2><p class="muted">No issues found.</p></div>`
  }

  const sorted = [...findings].sort((a, b) => severityOrder(a.severity) - severityOrder(b.severity))

  const grouped: Record<string, CheckFinding[]> = {}
  for (const f of sorted) {
    const check = f.check
    if (!grouped[check]) grouped[check] = []
    grouped[check].push(f)
  }

  let html = `<div class="section"><h2>Findings (${findings.length})</h2>`

  for (const [check, items] of Object.entries(grouped)) {
    html += `<h3>${escapeHtml(check)}</h3>`
    for (const f of items) {
      html += `<div class="finding" style="border-left: 4px solid ${severityColor(f.severity)}; background: ${severityBg(f.severity)}">`
      html += `<span class="badge" style="background: ${severityColor(f.severity)}">${escapeHtml(f.severity)}</span> `
      html += escapeHtml(f.message)
      if (f.element) {
        html += ` <code>${escapeHtml(f.element)}</code>`
      }
      html += `</div>`
    }
  }

  html += `</div>`
  return html
}

function renderAction(action: string, params: Record<string, unknown>, success: boolean, error?: string): string {
  let html = `<code>${escapeHtml(action)}</code>`
  const safeParams = redactParams(params)
  const paramStr = Object.entries(safeParams)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(", ")
  if (paramStr) {
    html += ` <span class="muted">(${escapeHtml(paramStr)})</span>`
  }
  if (!success) {
    html += ` <span class="badge" style="background: #dc2626">failed</span>`
    if (error) {
      html += ` <span class="muted">${escapeHtml(error)}</span>`
    }
  }
  return html
}

function renderStep(step: AgentStep): string {
  let html = `<div class="step">`
  html += `<div class="step-header">`
  html += `<strong>Step ${step.index + 1}</strong>`

  if (step.actions && step.actions.length > 0) {
    // Show all actions in this step
    html += `<div style="margin-top: 4px;">`
    for (const a of step.actions) {
      html += `<div style="margin-left: 16px;">→ ${renderAction(a.action, a.params, a.success, a.error)}</div>`
    }
    html += `</div>`
  } else {
    // Fallback for steps without actions array (backwards compat)
    html += ` — ${renderAction(step.action, step.params, step.success, step.error)}`
  }

  html += `</div>`

  if (step.reasoning) {
    html += `<div class="reasoning">${escapeHtml(step.reasoning)}</div>`
  }

  if (step.error) {
    html += `<div class="error">Error: ${escapeHtml(step.error)}</div>`
  }

  if (step.context.screenshot_b64) {
    html += `<img class="screenshot" src="data:image/jpeg;base64,${step.context.screenshot_b64}" alt="Step ${step.index + 1} screenshot" />`
  }

  if (step.findings.length > 0) {
    html += `<div class="step-findings">`
    for (const f of step.findings) {
      html += `<div class="finding-inline" style="border-left: 3px solid ${severityColor(f.severity)}">`
      html += `<span class="badge-sm" style="background: ${severityColor(f.severity)}">${escapeHtml(f.severity)}</span> `
      html += escapeHtml(f.message)
      html += `</div>`
    }
    html += `</div>`
  }

  html += `</div>`
  return html
}

function buildHtml(result: RunResult): string {
  const duration = formatDuration(result.started_at, result.finished_at)
  const statusColor = result.success ? "#16a34a" : "#dc2626"
  const statusText = result.success ? "PASSED" : "FAILED"

  const activeChecks: string[] = []
  if (result.config.checks.functional) activeChecks.push("functional")
  if (result.config.checks.visual) activeChecks.push("visual")
  if (result.config.checks.styles) activeChecks.push("styles")

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Scout Report — ${escapeHtml(result.goal)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f9fafb; color: #111827; line-height: 1.6; padding: 24px; max-width: 960px; margin: 0 auto; }
  h1 { font-size: 1.5rem; margin-bottom: 8px; }
  h2 { font-size: 1.25rem; margin-bottom: 12px; border-bottom: 1px solid #e5e7eb; padding-bottom: 8px; }
  h3 { font-size: 1rem; margin: 12px 0 8px; color: #374151; }
  .header { background: white; border-radius: 8px; padding: 20px; margin-bottom: 20px; border: 1px solid #e5e7eb; }
  .meta { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 12px; font-size: 0.875rem; color: #6b7280; }
  .meta span { display: flex; align-items: center; gap: 4px; }
  .status { display: inline-block; padding: 2px 10px; border-radius: 4px; color: white; font-weight: 600; font-size: 0.875rem; }
  .section { background: white; border-radius: 8px; padding: 20px; margin-bottom: 20px; border: 1px solid #e5e7eb; }
  .finding { padding: 8px 12px; margin-bottom: 8px; border-radius: 4px; font-size: 0.875rem; }
  .finding-inline { padding: 4px 8px; margin-top: 6px; border-radius: 3px; font-size: 0.8125rem; background: #f9fafb; }
  .badge, .badge-sm { display: inline-block; color: white; border-radius: 3px; font-weight: 600; text-transform: uppercase; }
  .badge { padding: 2px 8px; font-size: 0.75rem; }
  .badge-sm { padding: 1px 6px; font-size: 0.6875rem; }
  .step { background: white; border-radius: 8px; padding: 16px; margin-bottom: 12px; border: 1px solid #e5e7eb; }
  .step-header { margin-bottom: 8px; }
  .reasoning { font-size: 0.875rem; color: #4b5563; margin-bottom: 8px; white-space: pre-wrap; }
  .error { font-size: 0.875rem; color: #dc2626; margin-bottom: 8px; }
  .screenshot { max-width: 100%; border-radius: 6px; border: 1px solid #e5e7eb; margin-top: 8px; }
  .muted { color: #9ca3af; }
  .summary-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 12px 16px; font-size: 0.875rem; white-space: pre-wrap; }
  .summary-box.failed { background: #fef2f2; border-color: #fecaca; }
  code { background: #f3f4f6; padding: 1px 5px; border-radius: 3px; font-size: 0.8125rem; }
</style>
</head>
<body>

<div class="header">
  <h1>${escapeHtml(result.goal)}</h1>
  <div class="meta">
    <span><strong>URL:</strong> ${escapeHtml(sanitizeUrl(result.config.target_url))}</span>
    <span><strong>Status:</strong> <span class="status" style="background: ${statusColor}">${statusText}</span></span>
    <span><strong>Steps:</strong> ${result.total_steps}</span>
    <span><strong>Findings:</strong> ${result.findings.length}</span>
    <span><strong>Duration:</strong> ${escapeHtml(duration)}</span>
    <span><strong>Checks:</strong> ${escapeHtml(activeChecks.join(", "))}</span>
    ${result.token_usage ? `<span><strong>Cost:</strong> $${result.token_usage.estimated_cost.toFixed(4)} (${result.token_usage.input_tokens} in / ${result.token_usage.output_tokens} out)</span>` : ""}
  </div>
</div>

${renderFindingsSection(result.findings)}

<div class="section">
  <h2>Summary</h2>
  <div class="summary-box${result.success ? "" : " failed"}">${escapeHtml(result.summary)}</div>
</div>

${result.video_path ? `<div class="section"><h2>Video</h2><p>${escapeHtml(result.video_path)}</p></div>` : ""}

<div class="section">
  <h2>Steps</h2>
  ${result.steps.map(renderStep).join("\n")}
</div>

</body>
</html>`
}

function buildJson(result: RunResult): string {
  const stripped = {
    ...result,
    steps: result.steps.map((step) => ({
      ...step,
      context: { ...step.context, screenshot_b64: undefined },
    })),
  }
  return JSON.stringify(stripped, null, 2)
}

export async function generateReport(result: RunResult): Promise<string> {
  const outputDir = result.config.report.output ?? DEFAULT_OUTPUT_DIR
  mkdirSync(outputDir, { recursive: true })

  const timestamp = formatTimestamp(result.started_at)
  const prefix = result.config.name ?? "report"
  const format = result.config.report.format ?? "html"
  let primaryPath = ""

  if (format === "html" || format === "both") {
    const htmlPath = resolve(outputDir, `${prefix}-${timestamp}.html`)
    writeFileSync(htmlPath, buildHtml(result), "utf-8")
    consola.success(`HTML report: ${htmlPath}`)
    primaryPath = htmlPath
  }

  if (format === "json" || format === "both") {
    const jsonPath = resolve(outputDir, `${prefix}-${timestamp}.json`)
    writeFileSync(jsonPath, buildJson(result), "utf-8")
    consola.success(`JSON report: ${jsonPath}`)
    if (format === "json") primaryPath = jsonPath
  }

  return primaryPath
}
