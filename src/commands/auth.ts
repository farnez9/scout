import { defineCommand } from "citty"
import { chromium } from "playwright"
import { existsSync, rmSync } from "fs"
import { resolve } from "path"
import { createInterface } from "readline"
import consola from "consola"

const DEFAULT_OUTPUT = "./auth.json"
const DEFAULT_VIEWPORT = { width: 1280, height: 720 }

function waitForEnter(): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((res) => {
    rl.question("Press Enter after you have logged in...", () => {
      rl.close()
      res()
    })
  })
}

export const authCommand = defineCommand({
  meta: {
    name: "auth",
    description: "Authenticate with a target app and save session for reuse",
  },
  args: {
    url: {
      type: "string",
      description: "Login page URL",
    },
    output: {
      type: "string",
      description: "Output path for storage state file (default: ./auth.json)",
    },
    clear: {
      type: "boolean",
      description: "Delete the storage state file",
      default: false,
    },
  },
  async run({ args }) {
    const outputPath = resolve(args.output ?? DEFAULT_OUTPUT)

    if (args.clear) {
      if (existsSync(outputPath)) {
        rmSync(outputPath)
        consola.success(`Deleted: ${outputPath}`)
      } else {
        consola.info(`Nothing to delete: ${outputPath} does not exist`)
      }
      return
    }

    if (!args.url) {
      consola.error("--url is required. Example: scout auth --url http://localhost:3000/login")
      process.exit(1)
    }

    consola.info("A browser will open. Log in to your app, then come back here and press Enter.")

    const browser = await chromium.launch({ headless: false })
    const context = await browser.newContext({ viewport: DEFAULT_VIEWPORT })
    const page = await context.newPage()

    try {
      await page.goto(args.url, { waitUntil: "load" })
      await waitForEnter()

      await context.storageState({ path: outputPath })
      consola.success(`Session saved to: ${outputPath}`)
      consola.info("")
      consola.info("Next steps:")
      consola.info(`  1. Add this to your config file:  storage_state: ${outputPath}`)
      consola.info("  2. Run your test:                 scout run --config ./agent.config.yaml")
    } finally {
      await context.close()
      await browser.close()
    }
  },
})
