import { defineCommand } from "citty"
import { readdirSync, statSync, existsSync } from "fs"
import { resolve, extname } from "path"
import { exec } from "child_process"
import { platform } from "os"
import consola from "consola"

const DEFAULT_OUTPUT_DIR = "./outputs/reports"

export function findLatestReport(dir: string): string | null {
  if (!existsSync(dir)) return null

  const files = readdirSync(dir)
    .filter((f) => extname(f) === ".html" || extname(f) === ".json")
    .map((f) => {
      const fullPath = resolve(dir, f)
      return { path: fullPath, mtime: statSync(fullPath).mtimeMs }
    })
    .sort((a, b) => b.mtime - a.mtime)

  const first = files[0]
  return first ? first.path : null
}

function openInBrowser(filePath: string): void {
  const os = platform()
  const cmd = os === "darwin" ? "open" : os === "win32" ? "start" : "xdg-open"
  exec(`${cmd} "${filePath}"`, (err) => {
    if (err) {
      consola.error(`Failed to open: ${err.message}`)
    }
  })
}

export const reportCommand = defineCommand({
  meta: {
    name: "report",
    description: "Open the most recent report in the default browser",
  },
  args: {
    last: {
      type: "boolean",
      description: "Open the last generated report",
      default: true,
    },
    dir: {
      type: "string",
      description: "Report output directory to search",
    },
  },
  async run({ args }) {
    const dir = args.dir ?? DEFAULT_OUTPUT_DIR
    const reportPath = findLatestReport(dir)

    if (!reportPath) {
      consola.error(`No reports found in ${resolve(dir)}`)
      consola.info("Run scout first: scout run --config <config-file>")
      return
    }

    consola.info(`Opening: ${reportPath}`)
    openInBrowser(reportPath)
  },
})
