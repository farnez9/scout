import { defineCommand } from "citty"
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "fs"
import { resolve } from "path"
import { homedir } from "os"
import consola from "consola"

const SCOUT_CONFIG_DIR = resolve(homedir(), ".scout")
const SCOUT_CONFIG_PATH = resolve(SCOUT_CONFIG_DIR, "config.json")

interface ScoutConfig {
  defaultConfig: string
}

export function readScoutConfig(): ScoutConfig | null {
  if (!existsSync(SCOUT_CONFIG_PATH)) {
    return null
  }
  try {
    const raw = readFileSync(SCOUT_CONFIG_PATH, "utf-8")
    return JSON.parse(raw) as ScoutConfig
  } catch {
    return null
  }
}

function writeScoutConfig(config: ScoutConfig): void {
  mkdirSync(SCOUT_CONFIG_DIR, { recursive: true })
  writeFileSync(SCOUT_CONFIG_PATH, JSON.stringify(config, null, 2), "utf-8")
}

function deleteScoutConfig(): void {
  if (existsSync(SCOUT_CONFIG_PATH)) {
    rmSync(SCOUT_CONFIG_PATH)
  }
}

const setCommand = defineCommand({
  meta: {
    name: "set",
    description: "Set the default config file path",
  },
  args: {
    path: {
      type: "positional",
      description: "Path to the config file",
      required: true,
    },
  },
  run({ args }) {
    const absolutePath = resolve(args.path)
    if (!existsSync(absolutePath)) {
      consola.warn(`File does not exist: ${absolutePath}`)
    }
    writeScoutConfig({ defaultConfig: absolutePath })
    consola.success(`Default config set to: ${absolutePath}`)
  },
})

const showCommand = defineCommand({
  meta: {
    name: "show",
    description: "Show the current default config path",
  },
  run() {
    const config = readScoutConfig()
    if (!config?.defaultConfig) {
      consola.info("No default config set")
      return
    }
    consola.info(`Default config: ${config.defaultConfig}`)
  },
})

const deleteCommand = defineCommand({
  meta: {
    name: "delete",
    description: "Remove the stored default config",
  },
  run() {
    deleteScoutConfig()
    consola.success("Default config removed")
  },
})

export const configCommand = defineCommand({
  meta: {
    name: "config",
    description: "Manage Scout configuration",
  },
  subCommands: {
    set: setCommand,
    show: showCommand,
    delete: deleteCommand,
  },
})
