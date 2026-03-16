import type { ContentBlockParam, MessageCreateParams } from "@anthropic-ai/sdk/resources/messages/messages"
import type { BrowserController } from "./browser"
import type { AgentConfig, StepContext } from "../types"

const DEFAULT_STYLE_TARGETS = ["button", "h1", "h2", "input", "a"]

export class Collector {
  private browser: BrowserController
  private config: AgentConfig

  constructor(browser: BrowserController, config: AgentConfig) {
    this.browser = browser
    this.config = config
  }

  async collect(isCheckpoint: boolean): Promise<StepContext> {
    const url = await this.browser.getUrl()
    const context: StepContext = { url, is_checkpoint: isCheckpoint }

    // Screenshot always taken — stored for report, sent to Claude only if visual + checkpoint
    context.screenshot_b64 = await this.browser.screenshot()

    if (this.config.checks.functional) {
      context.a11y_tree = await this.browser.getA11ySnapshot()
    }

    if (this.config.checks.styles && isCheckpoint) {
      const targets = this.config.style_targets ?? DEFAULT_STYLE_TARGETS
      context.computed_styles = await this.browser.getComputedStyles(targets)
    }

    return context
  }

  buildClaudeInput(context: StepContext): MessageCreateParams["messages"][number]["content"] {
    const parts: ContentBlockParam[] = []

    parts.push({ type: "text", text: `URL: ${context.url}` })

    if (context.a11y_tree) {
      parts.push({ type: "text", text: `\nPage structure:\n${context.a11y_tree}` })
    }

    // Screenshot sent to Claude only for visual check at checkpoints
    if (this.config.checks.visual && context.is_checkpoint && context.screenshot_b64) {
      parts.push({
        type: "image",
        source: {
          type: "base64",
          media_type: "image/jpeg",
          data: context.screenshot_b64,
        },
      })
    }

    if (context.computed_styles?.length) {
      parts.push({
        type: "text",
        text: `\nComputed styles:\n${JSON.stringify(context.computed_styles, null, 2)}`,
      })
    }

    return parts
  }
}
