import Anthropic from "@anthropic-ai/sdk"
import consola from "consola"
import type { AgentConfig } from "../types"

const DEFAULT_GUARDRAIL_MODEL = "claude-haiku-4-5"

export interface GuardrailResult {
  allowed: boolean
  reason?: string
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

async function checkForbiddenAction(
  actionName: string,
  params: Record<string, unknown>,
  forbiddenActions: string[],
  guardrailModel: string,
): Promise<GuardrailResult> {
  if (forbiddenActions.length === 0) {
    return { allowed: true }
  }

  const description = buildActionDescription(actionName, params)
  const rulesText = forbiddenActions
    .map((rule, i) => `${i + 1}. ${rule}`)
    .join("\n")

  const client = new Anthropic()

  try {
    const response = await client.messages.create({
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

    if (answer.startsWith("yes")) {
      return {
        allowed: false,
        reason: `Action "${description}" blocked by guardrail model — violates a forbidden rule`,
      }
    }

    return { allowed: true }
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
    (actionName === "click" || actionName === "click_selector" || actionName === "type") &&
    config.forbidden_actions?.length
  ) {
    const guardrailModel = config.guardrail_model ?? DEFAULT_GUARDRAIL_MODEL
    const forbiddenResult = await checkForbiddenAction(actionName, params, config.forbidden_actions, guardrailModel)
    if (!forbiddenResult.allowed) {
      return forbiddenResult
    }
  }

  return { allowed: true }
}
