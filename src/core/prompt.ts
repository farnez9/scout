import consola from "consola"
import { createInterface } from "readline"

export type PromptResponse = "accept" | "skip" | "block" | "auto"

const PROMPT_OPTIONS = "[a]ccept / [s]kip / [b]lock / [A]uto-accept remaining"

export function formatAction(actionName: string, params: Record<string, unknown>, reasoning: string): string {
  const paramStr = Object.entries(params)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(", ")

  let output = `\n  Action: ${actionName}(${paramStr})`
  if (reasoning) {
    const shortened = reasoning.length > 200 ? reasoning.slice(0, 200) + "..." : reasoning
    output += `\n  Reasoning: ${shortened}`
  }
  return output
}

function readLine(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      rl.close()
      resolve(answer.trim().toLowerCase())
    })
  })
}

export async function promptForAction(
  stepIndex: number,
  actionName: string,
  params: Record<string, unknown>,
  reasoning: string,
): Promise<PromptResponse> {
  consola.box({
    title: `Step ${stepIndex + 1} — Confirm action`,
    message: formatAction(actionName, params, reasoning),
  })

  while (true) {
    const answer = await readLine(`  ${PROMPT_OPTIONS}: `)

    switch (answer) {
      case "a":
      case "accept":
        return "accept"
      case "s":
      case "skip":
        return "skip"
      case "b":
      case "block":
        return "block"
      case "auto":
        return "auto"
      default:
        consola.warn(`Unknown option "${answer}". ${PROMPT_OPTIONS}`)
    }
  }
}

export async function promptForGuardrailOverride(
  stepIndex: number,
  actionName: string,
  params: Record<string, unknown>,
  reason: string,
): Promise<PromptResponse> {
  consola.box({
    title: `Step ${stepIndex + 1} — Guardrail triggered`,
    message: `${formatAction(actionName, params, "")}\n  Blocked: ${reason}`,
  })

  const overrideOptions = "[a]llow anyway / [s]kip / [b]lock run"

  while (true) {
    const answer = await readLine(`  ${overrideOptions}: `)

    switch (answer) {
      case "a":
      case "allow":
        return "accept"
      case "s":
      case "skip":
        return "skip"
      case "b":
      case "block":
        return "block"
      default:
        consola.warn(`Unknown option "${answer}". ${overrideOptions}`)
    }
  }
}
