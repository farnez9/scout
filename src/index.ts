#!/usr/bin/env bun
import { defineCommand, runMain } from "citty"
import { runCommand } from "./commands/run"
import { configCommand } from "./commands/config"
import { authCommand } from "./commands/auth"
import { reportCommand } from "./commands/report"

const main = defineCommand({
  meta: {
    name: "scout",
    description: "AI-powered web testing agent",
    version: "0.1.0",
  },
  subCommands: {
    run: runCommand,
    config: configCommand,
    auth: authCommand,
    report: reportCommand,
  },
})

runMain(main)
