import { defineCommand } from "citty"
import { loadConfig } from "c12"
import { defu } from "defu"
import consola from "consola"
import { existsSync } from "fs"
import { resolve, dirname } from "path"
import { runAgent } from "../core/agent"
import { generateReport } from "../core/reporter"
import { readScoutConfig } from "./config"
import type { AgentConfig, ChecksConfig } from "../types"

export function parseChecks(checksArg: string): Partial<ChecksConfig> {
  const requested = checksArg.split(",").map((s) => s.trim().toLowerCase())
  return {
    functional: requested.includes("functional"),
    visual: requested.includes("visual"),
    styles: requested.includes("styles"),
  }
}

export const runCommand = defineCommand({
  meta: {
    name: "run",
    description: "Run the testing agent against a target URL",
  },
  args: {
    config: {
      type: "string",
      description: "Path to config file (YAML, JSON, or TS)",
      required: false,
    },
    name: {
      type: "string",
      description: "Run name (used as prefix for report and video filenames)",
    },
    url: {
      type: "string",
      description: "Override target URL",
    },
    goal: {
      type: "string",
      description: "Override test goal",
    },
    checks: {
      type: "string",
      description: "Comma-separated checks to run (functional,visual,styles)",
    },
    visible: {
      type: "boolean",
      description: "Show the browser window (default: hidden)",
    },
    model: {
      type: "string",
      description: "Override Claude model for the agent",
    },
    "report-output": {
      type: "string",
      description: "Override report output directory",
    },
    "video-output": {
      type: "string",
      description: "Override video output directory",
    },
    format: {
      type: "string",
      description: 'Report format: "html", "json", or "both"',
    },
    "interaction-mode": {
      type: "string",
      description: 'Interaction mode: "auto", "confirm", or "supervised"',
    },
  },
  async run({ args }) {
    // Resolve config path: CLI flag → stored default → error
    let configPath = args.config as string | undefined
    if (!configPath) {
      const stored = readScoutConfig()
      configPath = stored?.defaultConfig
    }
    if (!configPath) {
      consola.error("No config provided. Pass --config or set a default with: scout config set <path>")
      process.exit(1)
    }

    const { config: loaded } = await loadConfig<Partial<AgentConfig>>({
      configFile: configPath,
      dotenv: false,
    })

    if (!loaded || Object.keys(loaded).length === 0) {
      consola.error(`Could not load config from: ${configPath}`)
      process.exit(1)
    }

    // Build CLI overrides
    const cliOverrides: Partial<AgentConfig> = {}

    if (args.name) cliOverrides.name = args.name
    if (args.url) cliOverrides.target_url = args.url
    if (args.goal) cliOverrides.goal = args.goal
    if (args.model) cliOverrides.model = args.model
    if (args.checks) cliOverrides.checks = parseChecks(args.checks) as ChecksConfig
    if (args["report-output"]) cliOverrides.report = { ...(loaded.report ?? { enabled: true }), output: args["report-output"] } as AgentConfig["report"]
    if (args["video-output"]) cliOverrides.recording = { ...loaded.recording, output: args["video-output"] } as AgentConfig["recording"]
    if (args.visible) cliOverrides.visible = true
    if (args.format) cliOverrides.report = { ...(loaded.report ?? { enabled: true }), format: args.format as AgentConfig["report"]["format"] } as AgentConfig["report"]
    if (args["interaction-mode"]) cliOverrides.interaction_mode = args["interaction-mode"] as AgentConfig["interaction_mode"]

    // CLI flags win over config file
    const merged = defu(cliOverrides, loaded)

    // Validate required fields
    if (!merged.target_url) {
      consola.error("target_url is required — set it in config or pass --url")
      process.exit(1)
    }
    if (!merged.goal) {
      consola.error("goal is required — set it in config or pass --goal")
      process.exit(1)
    }
    if (!merged.checks) {
      consola.error("checks configuration is required in config file")
      process.exit(1)
    }
    if (!merged.recording) {
      consola.error("recording configuration is required in config file")
      process.exit(1)
    }
    if (!merged.report) {
      consola.error("report configuration is required in config file")
      process.exit(1)
    }
    if (!merged.model) {
      consola.error('model is required — set it in config or pass --model (use "default" for claude-haiku-4-5)')
      process.exit(1)
    }

    // Resolve all relative paths against the config file's directory
    const configDir = dirname(resolve(configPath))

    if (merged.storage_state) {
      merged.storage_state = resolve(configDir, merged.storage_state)
      if (!existsSync(merged.storage_state)) {
        consola.error(`Storage state file not found: ${merged.storage_state}`)
        consola.info("Run scout auth first: scout auth --url <login-page>")
        process.exit(1)
      }
    }
    if (merged.recording?.output) {
      merged.recording.output = resolve(configDir, merged.recording.output)
    }
    if (merged.report?.output) {
      merged.report.output = resolve(configDir, merged.report.output)
    }

    // After validation, all required fields are present
    const config = merged as AgentConfig

    consola.info(`Target: ${config.target_url}`)
    consola.info(`Goal: ${config.goal}`)

    const activeChecks: string[] = []
    if (config.checks.functional) activeChecks.push("functional")
    if (config.checks.visual) activeChecks.push("visual")
    if (config.checks.styles) activeChecks.push("styles")
    consola.info(`Checks: ${activeChecks.join(", ")}`)

    const result = await runAgent(config)

    let reportPath: string | undefined
    if (config.report.enabled) {
      reportPath = await generateReport(result)
      result.report_path = reportPath
    }

    consola.box({
      title: result.success ? "Run passed" : "Run failed",
      message: [
        `Steps: ${result.total_steps}`,
        `Findings: ${result.findings.length}`,
        reportPath ? `Report: ${reportPath}` : "",
        result.video_path ? `Video: ${result.video_path}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    })
  },
})
