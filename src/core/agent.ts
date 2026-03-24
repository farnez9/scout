import Anthropic from "@anthropic-ai/sdk"
import type { Tool, MessageParam, ToolResultBlockParam } from "@anthropic-ai/sdk/resources/messages/messages"
import { readFileSync } from "fs"
import { resolve, dirname } from "path"
import { fileURLToPath } from "url"
import consola from "consola"
import { BrowserController } from "./browser"
import { Collector } from "./collector"
import { validateAction, type GuardrailContext, type GuardrailResult } from "./guardrails"
import { promptForAction, promptForGuardrailOverride } from "./prompt"
import { sanitizeUrl } from "./sanitize"
import type {
  AgentConfig,
  AgentStep,
  StepAction,
  RunResult,
  ActionType,
  CheckFinding,
} from "../types"

const DEFAULT_MODEL = "claude-haiku-4-5"
const DEFAULT_MAX_STEPS = 30
const DEFAULT_RETRY_DELAY_S = 5
const DEFAULT_MAX_RETRIES = 3
const MAX_RETRY_DELAY_S = 60
const CONTEXT_WINDOW_SIZE = 6
const MESSAGES_PER_STEP = 3
const MIN_A11Y_TREE_LENGTH = 20

// Token pricing per million tokens (as of 2025)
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

function isRetryable(err: unknown): boolean {
  return err instanceof Anthropic.RateLimitError || err instanceof Anthropic.APIConnectionError
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function getRetryDelayMs(err: unknown, attempt: number, defaultDelayS: number): number {
  if (err instanceof Anthropic.RateLimitError) {
    const retryAfter = err.headers?.get("retry-after")
    if (retryAfter) {
      const parsed = Number(retryAfter)
      if (!Number.isNaN(parsed) && parsed > 0) {
        const jitter = Math.random() * 1000
        return Math.min(parsed * 1000 + jitter, MAX_RETRY_DELAY_S * 1000)
      }
    }
  }
  const exponential = defaultDelayS * Math.pow(2, attempt)
  return Math.min(exponential * 1000, MAX_RETRY_DELAY_S * 1000)
}

function compactMessages(messages: MessageParam[], steps: AgentStep[]): MessageParam[] {
  const maxMessages = CONTEXT_WINDOW_SIZE * MESSAGES_PER_STEP
  if (messages.length <= maxMessages) return messages

  // Build a text summary from the older steps
  const olderStepCount = Math.max(0, steps.length - CONTEXT_WINDOW_SIZE)
  const summaryLines: string[] = []

  for (let i = 0; i < olderStepCount; i++) {
    const s = steps[i]!
    const status = s.success ? "success" : `failed: ${s.error}`
    let line = `Step ${i + 1}: ${s.action}(${JSON.stringify(s.params)}) → ${status} [${s.context.url}]`
    if (s.findings.length > 0) {
      const findingsSummary = s.findings.map((f) => `[${f.severity}] ${f.message}`).join("; ")
      line += ` Findings: ${findingsSummary}`
    }
    summaryLines.push(line)
  }

  const summaryText = `Previous steps summary (steps 1-${olderStepCount}):\n${summaryLines.join("\n")}`
  const recentMessages = messages.slice(messages.length - maxMessages)

  return [
    { role: "user" as const, content: summaryText },
    { role: "assistant" as const, content: [{ type: "text" as const, text: `Understood. Continuing from step ${olderStepCount + 1}.` }] },
    ...recentMessages,
  ]
}

const PROMPTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../prompts")

const TOOLS: Tool[] = [
  {
    name: "navigate",
    description: "Navigate to a URL. Use this to go to a specific page.",
    input_schema: {
      type: "object" as const,
      properties: {
        url: { type: "string", description: "The URL to navigate to" },
      },
      required: ["url"],
    },
  },
  {
    name: "click",
    description: "Click an element by its accessible role and name. Preferred over click_selector.",
    input_schema: {
      type: "object" as const,
      properties: {
        role: { type: "string", description: "ARIA role (e.g. button, link, textbox, checkbox)" },
        name: { type: "string", description: "Accessible name of the element" },
      },
      required: ["role", "name"],
    },
  },
  {
    name: "click_selector",
    description: "Click an element by CSS selector. Use only as a fallback when role + name doesn't work.",
    input_schema: {
      type: "object" as const,
      properties: {
        selector: { type: "string", description: "CSS selector for the element" },
      },
      required: ["selector"],
    },
  },
  {
    name: "type",
    description: "Type text into an input field identified by its accessible role and name.",
    input_schema: {
      type: "object" as const,
      properties: {
        role: { type: "string", description: "ARIA role (e.g. textbox, searchbox)" },
        name: { type: "string", description: "Accessible name of the input" },
        text: { type: "string", description: "Text to type into the input" },
      },
      required: ["role", "name", "text"],
    },
  },
  {
    name: "check",
    description: "Check or uncheck a checkbox or toggle by its accessible role and name.",
    input_schema: {
      type: "object" as const,
      properties: {
        role: { type: "string", description: "ARIA role (e.g. checkbox, switch)" },
        name: { type: "string", description: "Accessible name of the element" },
        checked: { type: "boolean", description: "true to check, false to uncheck" },
      },
      required: ["role", "name", "checked"],
    },
  },
  {
    name: "select_option",
    description: "Select an option from a dropdown/select element by its accessible role and name.",
    input_schema: {
      type: "object" as const,
      properties: {
        role: { type: "string", description: "ARIA role (e.g. combobox, listbox)" },
        name: { type: "string", description: "Accessible name of the select element" },
        value: { type: "string", description: "The option text or value to select" },
      },
      required: ["role", "name", "value"],
    },
  },
  {
    name: "scroll",
    description: "Scroll the page up or down.",
    input_schema: {
      type: "object" as const,
      properties: {
        direction: { type: "string", enum: ["up", "down"], description: "Scroll direction" },
        amount: { type: "number", description: "Pixels to scroll" },
      },
      required: ["direction", "amount"],
    },
  },
  {
    name: "wait",
    description: "Wait for a short time (max 3000ms). Use when the page needs time to load or update.",
    input_schema: {
      type: "object" as const,
      properties: {
        ms: { type: "number", description: "Milliseconds to wait (max 3000)" },
      },
      required: ["ms"],
    },
  },
  {
    name: "report_finding",
    description: "Report an issue you found without taking a navigation action. This does not consume a step.",
    input_schema: {
      type: "object" as const,
      properties: {
        check: { type: "string", enum: ["functional", "visual", "styles"], description: "Which check this finding belongs to" },
        severity: { type: "string", enum: ["info", "warning", "error"], description: "Severity level" },
        message: { type: "string", description: "Description of the issue" },
        element: { type: "string", description: "The element involved, if applicable" },
      },
      required: ["check", "severity", "message"],
    },
  },
  {
    name: "done",
    description: "Signal that you have finished testing. Provide a summary of what you tested and found.",
    input_schema: {
      type: "object" as const,
      properties: {
        summary: { type: "string", description: "Summary of the test run" },
      },
      required: ["summary"],
    },
  },
]

function buildSystemPrompt(config: AgentConfig): string {
  const parts: string[] = []

  parts.push(`You are a web testing agent. Your goal: ${config.goal}`)
  parts.push(`You are testing the application at: ${sanitizeUrl(config.target_url)}`)
  parts.push("")

  if (config.allowed_paths?.length) {
    parts.push(`You may only navigate within these paths: ${config.allowed_paths.join(", ")}`)
  }

  if (config.forbidden_paths?.length) {
    parts.push(`You must NEVER navigate to these paths: ${config.forbidden_paths.join(", ")}`)
  }

  if (config.forbidden_actions?.length) {
    parts.push(`You must NEVER do the following: ${config.forbidden_actions.join("; ")}`)
  }

  parts.push("")

  const activeChecks: string[] = []
  if (config.checks.functional) activeChecks.push("functional")
  if (config.checks.visual) activeChecks.push("visual")
  if (config.checks.styles) activeChecks.push("styles")
  parts.push(`Active checks: ${activeChecks.join(", ")}`)
  parts.push("")

  if (config.checks.functional) {
    parts.push(readFileSync(resolve(PROMPTS_DIR, "functional.md"), "utf-8"))
    parts.push("")
  }

  if (config.checks.visual) {
    parts.push(readFileSync(resolve(PROMPTS_DIR, "visual.md"), "utf-8"))
    parts.push("")
  }

  if (config.checks.styles) {
    parts.push(readFileSync(resolve(PROMPTS_DIR, "styles.md"), "utf-8"))
    parts.push("")
  }

  parts.push("You may call multiple action tools in a single step when they are independent (e.g. filling several form fields at once). After your actions execute, you will receive a fresh page snapshot — so batch what is visible now and let conditional or dynamic fields appear in the next step.")
  parts.push("You may also call report_finding alongside actions to log issues you spot.")
  parts.push("IMPORTANT: As soon as you have completed the goal described above, call done immediately with a summary. Do not continue exploring or testing beyond the goal. Be efficient — take the shortest path to achieve the goal, report findings along the way, then call done.")

  return parts.join("\n")
}

function simpleHash(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
  }
  return hash
}

export async function runAgent(config: AgentConfig): Promise<RunResult> {
  const startedAt = new Date().toISOString()
  const maxSteps = config.max_steps ?? DEFAULT_MAX_STEPS

  const client = new Anthropic()

  const browser = new BrowserController({
    headless: !(config.visible ?? false),
    screenshotWidth: config.screenshot_width,
    actionTimeoutMs: config.action_timeout_ms,
    recording: config.recording,
    storageState: config.storage_state,
    name: config.name,
  })

  await browser.launch()
  const collector = new Collector(browser, config)
  const guardrailCtx: GuardrailContext = { client, cache: new Map<string, GuardrailResult>() }

  const systemPrompt = buildSystemPrompt(config)
  const steps: AgentStep[] = []
  const allFindings: CheckFinding[] = []
  let messages: MessageParam[] = []

  let previousA11yHash: number | null = null
  let isCheckpoint = true // first step is always a checkpoint
  let summary = ""
  let isDone = false
  let interactionMode = config.interaction_mode ?? "auto"
  let videoPath: string | undefined
  let totalInputTokens = 0
  let totalOutputTokens = 0
  const resolvedModel = config.model === "default" ? DEFAULT_MODEL : config.model

  try {
    // Navigate to starting URL
    consola.info(`Navigating to ${config.target_url}`)
    await browser.navigate(config.target_url)

    for (let stepIndex = 0; stepIndex < maxSteps; stepIndex++) {
      // Compact older messages to keep context window bounded
      messages = compactMessages(messages, steps)

      // Collect page context
      const context = await collector.collect(isCheckpoint)
      consola.info(`[${stepIndex + 1}/${maxSteps}] ${context.url}`)

      // A11y tree fallback: if tree is empty/too short, force checkpoint for screenshot
      if (config.checks.functional && (!context.a11y_tree || context.a11y_tree.length < MIN_A11Y_TREE_LENGTH)) {
        consola.warn("A11y tree is empty or too short — falling back to screenshot")
        context.a11y_tree = undefined
        context.is_checkpoint = true
        // Re-collect styles if styles check is on and this became a checkpoint
        if (config.checks.styles && !context.computed_styles) {
          const targets = config.style_targets ?? ["button", "h1", "h2", "input", "a"]
          context.computed_styles = await browser.getComputedStyles(targets)
        }
      }

      // Build the user message content for Claude
      const claudeInput = collector.buildClaudeInput(context)
      messages.push({ role: "user", content: claudeInput })

      // Call Claude API with retry for transient errors
      const maxRetries = config.max_retries ?? DEFAULT_MAX_RETRIES
      let response: Anthropic.Message
      let lastError: unknown

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          response = await client.messages.create({
            model: resolvedModel,
            max_tokens: 1024,
            system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }],
            tools: TOOLS,
            messages,
          })
          totalInputTokens += response.usage.input_tokens
          totalOutputTokens += response.usage.output_tokens
          break
        } catch (err) {
          if (err instanceof Anthropic.AuthenticationError) {
            throw new Error("Invalid or missing ANTHROPIC_API_KEY. Set it with: export ANTHROPIC_API_KEY=sk-...")
          }

          if (isRetryable(err) && attempt < maxRetries) {
            const label = err instanceof Anthropic.RateLimitError ? "Rate limited" : "Connection error"
            const delayMs = getRetryDelayMs(err, attempt, config.retry_delay_s ?? DEFAULT_RETRY_DELAY_S)
            consola.warn(`${label} — retrying in ${(delayMs / 1000).toFixed(1)}s (attempt ${attempt + 1}/${maxRetries})`)
            await sleep(delayMs)
            lastError = err
            continue
          }

          if (err instanceof Anthropic.RateLimitError) {
            throw new Error("Anthropic API rate limit reached. Retries exhausted.")
          }
          if (err instanceof Anthropic.APIConnectionError) {
            throw new Error("Cannot reach the Anthropic API. Retries exhausted.")
          }
          throw err
        }
      }

      // @ts-expect-error response is assigned in the loop or we threw
      if (!response) {
        throw lastError ?? new Error("API call failed after retries")
      }

      // Extract tool calls and text from response
      const assistantContent = response.content
      messages.push({ role: "assistant", content: assistantContent })

      // Find reasoning text
      const reasoning = assistantContent
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("\n")

      // Process tool calls
      const toolUseBlocks = assistantContent.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
      )

      if (toolUseBlocks.length === 0) {
        consola.warn("Claude returned no tool calls — ending run")
        break
      }

      const stepFindings: CheckFinding[] = []
      const toolResults: ToolResultBlockParam[] = []
      const stepActions: StepAction[] = []
      let action: ActionType = "error"
      let actionParams: Record<string, unknown> = {}
      let actionSuccess = true
      let actionError: string | undefined

      for (const toolUse of toolUseBlocks) {
        const input = toolUse.input as Record<string, unknown>

        if (toolUse.name === "report_finding") {
          const finding: CheckFinding = {
            check: input.check as CheckFinding["check"],
            severity: input.severity as CheckFinding["severity"],
            message: input.message as string,
            element: input.element as string | undefined,
          }
          stepFindings.push(finding)
          allFindings.push(finding)
          consola.info(`Finding [${finding.severity}]: ${finding.message}`)
          toolResults.push({ type: "tool_result", tool_use_id: toolUse.id, content: "Finding recorded." })
          continue
        }

        if (toolUse.name === "done") {
          summary = input.summary as string
          isDone = true
          action = "done"
          actionParams = { summary }
          toolResults.push({ type: "tool_result", tool_use_id: toolUse.id, content: "Run complete." })
          continue
        }

        // Action tools
        action = toolUse.name as ActionType
        actionParams = input

        // Confirm mode: prompt user before every action
        if (interactionMode === "confirm") {
          const response = await promptForAction(stepIndex, toolUse.name, input, reasoning)
          if (response === "block") {
            consola.info("Run blocked by user")
            isDone = true
            summary = "Run stopped by user in confirm mode."
            toolResults.push({ type: "tool_result", tool_use_id: toolUse.id, content: "Run stopped by user.", is_error: true })
            break
          }
          if (response === "skip") {
            actionSuccess = false
            actionError = "Action skipped by user"
            toolResults.push({ type: "tool_result", tool_use_id: toolUse.id, content: "Action skipped by user.", is_error: true })
            continue
          }
          if (response === "auto") {
            interactionMode = "auto"
            consola.info("Switched to auto mode for remaining steps")
          }
          // "accept" falls through to normal execution
        }

        const guardrailResult = await validateAction(toolUse.name, input, config, guardrailCtx)
        if (!guardrailResult.allowed) {
          // Supervised mode: let user override guardrail blocks
          if (interactionMode === "supervised") {
            const response = await promptForGuardrailOverride(stepIndex, toolUse.name, input, guardrailResult.reason!)
            if (response === "accept") {
              consola.info("Guardrail overridden by user")
              // Fall through to execute the action
            } else if (response === "block") {
              consola.info("Run blocked by user")
              isDone = true
              summary = "Run stopped by user in supervised mode."
              toolResults.push({ type: "tool_result", tool_use_id: toolUse.id, content: "Run stopped by user.", is_error: true })
              break
            } else {
              // skip
              actionSuccess = false
              actionError = guardrailResult.reason
              toolResults.push({
                type: "tool_result",
                tool_use_id: toolUse.id,
                content: `Blocked: ${guardrailResult.reason}`,
                is_error: true,
              })
              continue
            }
          } else {
            consola.warn(`Guardrail blocked: ${guardrailResult.reason}`)
            actionSuccess = false
            actionError = guardrailResult.reason
            toolResults.push({
              type: "tool_result",
              tool_use_id: toolUse.id,
              content: `Blocked: ${guardrailResult.reason}`,
              is_error: true,
            })
            continue
          }
        }

        try {
          await executeAction(browser, toolUse.name, input)
          stepActions.push({ action: toolUse.name as ActionType, params: input, success: true })
          toolResults.push({ type: "tool_result", tool_use_id: toolUse.id, content: "Action executed successfully." })
          consola.success(`Step ${stepIndex + 1}: ${toolUse.name}(${JSON.stringify(input)})`)
        } catch (err) {
          const errorMessage = err instanceof Error ? err.message : String(err)
          actionSuccess = false
          actionError = errorMessage
          stepActions.push({ action: toolUse.name as ActionType, params: input, success: false, error: errorMessage })
          consola.error(`Step ${stepIndex + 1} failed: ${errorMessage}`)
          toolResults.push({ type: "tool_result", tool_use_id: toolUse.id, content: `Error: ${errorMessage}`, is_error: true })
        }
      }

      // Add tool results to messages for next turn
      if (toolResults.length > 0) {
        messages.push({ role: "user", content: toolResults })
      }

      // If Claude only called report_finding with no action, don't count as a step
      const hasAction = action !== "error"
      if (!hasAction && stepFindings.length > 0) {
        consola.info(`Findings reported without action — not counting as a step`)
        stepIndex--
        continue
      }

      // Log the step
      steps.push({
        index: steps.length,
        action,
        reasoning,
        params: actionParams,
        actions: stepActions,
        context,
        findings: stepFindings,
        success: actionSuccess,
        error: actionError,
        timestamp: new Date().toISOString(),
      })

      if (isDone) {
        consola.success("Agent signalled done")
        break
      }

      // Determine if next step is a checkpoint
      isCheckpoint = action === "navigate"
      if (!isCheckpoint && context.a11y_tree) {
        const currentHash = simpleHash(context.a11y_tree)
        if (previousA11yHash !== null && currentHash !== previousA11yHash) {
          isCheckpoint = true
        }
        previousA11yHash = currentHash
      }
    }
  } finally {
    try {
      videoPath = await browser.close()
    } catch (err) {
      consola.error(`Failed to close browser: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const cost = estimateCost(resolvedModel, totalInputTokens, totalOutputTokens)

  const result: RunResult = {
    config,
    goal: config.goal,
    steps,
    findings: allFindings,
    success: isDone || (steps.length > 0 && steps.every((s) => s.success)),
    summary: summary || "Run ended without explicit completion.",
    video_path: videoPath,
    report_path: undefined,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    total_steps: steps.length,
    token_usage: {
      input_tokens: totalInputTokens,
      output_tokens: totalOutputTokens,
      estimated_cost: cost,
    },
  }

  consola.info(`Run finished: ${result.total_steps} steps, ${result.findings.length} findings`)
  consola.info(`Tokens: ${totalInputTokens} input, ${totalOutputTokens} output`)
  consola.info(`Estimated cost: $${cost.toFixed(4)}`)
  return result
}

async function executeAction(
  browser: BrowserController,
  name: string,
  input: Record<string, unknown>,
): Promise<void> {
  switch (name) {
    case "navigate":
      await browser.navigate(input.url as string)
      break
    case "click":
      await browser.click(input.role as string, input.name as string)
      break
    case "click_selector":
      await browser.clickSelector(input.selector as string)
      break
    case "type":
      await browser.type(input.role as string, input.name as string, input.text as string)
      break
    case "check":
      await browser.check(input.role as string, input.name as string, input.checked as boolean)
      break
    case "select_option":
      await browser.selectOption(input.role as string, input.name as string, input.value as string)
      break
    case "scroll":
      await browser.scroll(input.direction as "up" | "down", input.amount as number)
      break
    case "wait":
      await browser.wait(input.ms as number)
      break
    default:
      throw new Error(`Unknown action: ${name}`)
  }
}
