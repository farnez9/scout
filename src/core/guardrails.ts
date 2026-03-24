import Anthropic from "@anthropic-ai/sdk"
import consola from "consola"
import type { AgentConfig } from "../types"

const DEFAULT_GUARDRAIL_MODEL = "claude-haiku-4-5"

const STOP_WORDS = new Set([
  "a", "an", "the", "or", "and", "any", "all", "do", "not",
  "to", "in", "on", "of", "for", "is", "it", "be", "no",
])

export interface GuardrailResult {
  allowed: boolean
  reason?: string
}

export interface GuardrailContext {
  client: Anthropic
  cache: Map<string, GuardrailResult>
}

function checkNavigationAllowed(url: string, targetUrl: string, allowedPaths: string[]): GuardrailResult {
  if (allowedPaths.length === 0) {
    return { allowed: true }
  }

  let pathname: string
  try {
    // Handle relative URLs by resolving against target_url
    const resolved = new URL(url, targetUrl)
    pathname = resolved.pathname
  } catch {
    return { allowed: false, reason: `Invalid URL: ${url}` }
  }

  const isAllowed = allowedPaths.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
  )

  if (!isAllowed) {
    return {
      allowed: false,
      reason: `Navigation to "${pathname}" is not allowed. Permitted paths: ${allowedPaths.join(", ")}`,
    }
  }

  return { allowed: true }
}

function checkNavigationForbidden(url: string, targetUrl: string, forbiddenPaths: string[]): GuardrailResult {
  if (forbiddenPaths.length === 0) {
    return { allowed: true }
  }

  let pathname: string
  try {
    const resolved = new URL(url, targetUrl)
    pathname = resolved.pathname
  } catch {
    return { allowed: false, reason: `Invalid URL: ${url}` }
  }

  const blocked = forbiddenPaths.find(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
  )

  if (blocked) {
    return {
      allowed: false,
      reason: `Navigation to "${pathname}" is forbidden (matches: ${blocked})`,
    }
  }

  return { allowed: true }
}

function buildActionDescription(actionName: string, params: Record<string, unknown>): string {
  const parts: string[] = []

  for (const value of Object.values(params)) {
    if (typeof value === "string" && value.length > 0) {
      parts.push(value)
    }
  }

  return `${actionName} ${parts.join(" ")}`
}

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
}

function checkForbiddenActionLocal(
  description: string,
  forbiddenActions: string[],
): GuardrailResult | null {
  const actionWords = extractKeywords(description)

  for (const rule of forbiddenActions) {
    const ruleWords = extractKeywords(rule)
    if (ruleWords.length === 0) continue

    const matchCount = ruleWords.filter((w) =>
      actionWords.some((aw) => aw.includes(w) || w.includes(aw)),
    ).length

    // All keywords match → definitely blocked
    if (matchCount === ruleWords.length) {
      return {
        allowed: false,
        reason: `Action "${description}" blocked — matches forbidden rule: "${rule}"`,
      }
    }

    // Partial match → ambiguous, need API check
    if (matchCount > 0) {
      return null
    }
  }

  // No keywords matched any rule → safe
  return { allowed: true }
}

async function checkForbiddenActionApi(
  description: string,
  forbiddenActions: string[],
  guardrailModel: string,
  ctx: GuardrailContext,
): Promise<GuardrailResult> {
  const cached = ctx.cache.get(description)
  if (cached) return cached

  const rulesText = forbiddenActions
    .map((rule, i) => `${i + 1}. ${rule}`)
    .join("\n")

  try {
    const response = await ctx.client.messages.create({
      model: guardrailModel,
      max_tokens: 50,
      system: "You are a safety guardrail. Respond with ONLY \"yes\" or \"no\". Nothing else.",
      messages: [
        {
          role: "user",
          content: `Does this action violate any of the forbidden rules?\n\nAction: ${description}\n\nForbidden rules:\n${rulesText}\n\nAnswer "yes" if the action violates any rule, "no" if it is safe.`,
        },
      ],
    })

    const answer = response.content[0]?.type === "text"
      ? response.content[0].text.trim().toLowerCase()
      : ""

    const result: GuardrailResult = answer.startsWith("yes")
      ? { allowed: false, reason: `Action "${description}" blocked by guardrail model — violates a forbidden rule` }
      : { allowed: true }

    ctx.cache.set(description, result)
    return result
  } catch (err) {
    consola.error(`Guardrail check failed: ${err instanceof Error ? err.message : String(err)}`)
    return {
      allowed: false,
      reason: "Action blocked — guardrail check failed (fail closed)",
    }
  }
}

export async function validateAction(
  actionName: string,
  params: Record<string, unknown>,
  config: AgentConfig,
  ctx?: GuardrailContext,
): Promise<GuardrailResult> {
  if (actionName === "navigate") {
    if (config.allowed_paths?.length) {
      const allowResult = checkNavigationAllowed(
        String(params.url),
        config.target_url,
        config.allowed_paths,
      )
      if (!allowResult.allowed) {
        return allowResult
      }
    }

    if (config.forbidden_paths?.length) {
      const forbidResult = checkNavigationForbidden(
        String(params.url),
        config.target_url,
        config.forbidden_paths,
      )
      if (!forbidResult.allowed) {
        return forbidResult
      }
    }
  }

  if (
    (actionName === "click" || actionName === "click_selector" || actionName === "type" ||
     actionName === "check" || actionName === "select_option") &&
    config.forbidden_actions?.length
  ) {
    const description = buildActionDescription(actionName, params)

    // Try local keyword matching first (no API call)
    const localResult = checkForbiddenActionLocal(description, config.forbidden_actions)
    if (localResult !== null) {
      return localResult
    }

    // Ambiguous — fall through to API check
    if (ctx) {
      const guardrailModel = config.guardrail_model ?? DEFAULT_GUARDRAIL_MODEL
      return await checkForbiddenActionApi(description, config.forbidden_actions, guardrailModel, ctx)
    }

    // No context provided — fail open with warning
    consola.warn("Guardrail context not provided — skipping API check for ambiguous action")
    return { allowed: true }
  }

  return { allowed: true }
}
