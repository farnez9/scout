# Scout

AI-powered web testing agent. Point it at a URL, give it a goal, and it navigates your app autonomously using a real browser — checking functionality, visual layout, and style consistency. Generates an HTML report with screenshots, findings, and a recorded video of the full session.

Scout uses Claude as the reasoning engine and Playwright for browser control.

## Setup

**Prerequisites:** [Bun](https://bun.sh) and an [Anthropic API key](https://console.anthropic.com/).

```bash
# Install dependencies
bun install

# Install Playwright's Chromium
bunx playwright install chromium

# Set your API key
export ANTHROPIC_API_KEY=sk-ant-...
```

## Quick start

Create a config file (or copy `agent.config.example.yaml`):

```yaml
target_url: http://localhost:3000
goal: "Test the login and signup flow"
model: default

checks:
  functional: true
  visual: true
  styles: true

forbidden_actions:
  - delete any account or data
  - submit payment information

recording:
  enabled: true
  output: ./outputs/videos

report:
  enabled: true
  output: ./outputs/reports
```

Run it:

```bash
bun run src/index.ts run --config ./agent.config.yaml
```

When the run finishes, open the HTML report in your browser. It contains every step the agent took, screenshots, and all findings.

## Commands

### `run` — Run the testing agent

```bash
# Basic usage
bun run src/index.ts run --config ./agent.config.yaml

# Override target URL and goal from CLI
bun run src/index.ts run --config ./agent.config.yaml --url http://localhost:8080 --goal "Test the checkout flow"

# Run only functional checks (cheapest, no screenshots sent to Claude)
bun run src/index.ts run --config ./agent.config.yaml --checks functional

# Run visual + styles checks only (designer audit)
bun run src/index.ts run --config ./agent.config.yaml --checks visual,styles

# Override the Claude model
bun run src/index.ts run --config ./agent.config.yaml --model claude-sonnet-4-5-20250514

# Custom output directories
bun run src/index.ts run --config ./agent.config.yaml --report-output ./my-reports --video-output ./my-videos
```

**Flags:**

| Flag | Type | Description |
|---|---|---|
| `--config` | string | Path to config file (YAML, JSON, or TS) |
| `--url` | string | Override `target_url` from config |
| `--goal` | string | Override `goal` from config |
| `--checks` | string | Comma-separated checks to run: `functional`, `visual`, `styles` |
| `--headless` | boolean | Run browser in headless mode (default: `true`) |
| `--model` | string | Override Claude model (`default` uses `claude-haiku-4-5`) |
| `--report-output` | string | Override report output directory |
| `--video-output` | string | Override video output directory |

CLI flags override config file values.

### `auth` — Authenticate and save session

For apps that require login, save a browser session first and reuse it across runs.

```bash
# Open a browser, log in manually, press Enter to save
bun run src/index.ts auth --url http://localhost:3000/login

# Save to a custom file (for multiple users)
bun run src/index.ts auth --url http://localhost:3000/login --output ./admin-auth.json

# Delete a saved session
bun run src/index.ts auth --clear

# Delete a specific session file
bun run src/index.ts auth --clear --output ./admin-auth.json
```

**Flags:**

| Flag | Type | Description |
|---|---|---|
| `--url` | string | Login page URL (required unless using `--clear`) |
| `--output` | string | Output path for session file (default: `./auth.json`) |
| `--clear` | boolean | Delete the session file |

**How it works:**

1. A real browser window opens at the URL you provide
2. Log in to your app manually (type credentials, click buttons, complete MFA, etc.)
3. Come back to the terminal and press Enter
4. Playwright saves all cookies and localStorage to the output file
5. Add `storage_state: ./auth.json` to your config file
6. Future `scout run` commands start already logged in

To switch users, run `auth` again with a different `--output` path and update `storage_state` in your config.

### `config` — Manage default config path

```bash
# Set a default config so you don't need --config every time
bun run src/index.ts config set ./agent.config.yaml

# Show the current default
bun run src/index.ts config show

# Remove the stored default
bun run src/index.ts config delete
```

With a default set, you can run `bun run src/index.ts run` without `--config`.

## Config reference

Full config file with all options and defaults:

```yaml
# Required
target_url: http://localhost:3000
goal: "Test the login and onboarding flow"
model: default                    # "default" → claude-haiku-4-5, or any Claude model ID

checks:
  functional: true                # a11y tree — navigation, interactions, form validation
  visual: true                    # screenshots at checkpoints — layout, alignment, spacing
  styles: true                    # computed CSS — colour, typography, design consistency

recording:
  enabled: true
  output: ./outputs/videos        # default output directory

report:
  enabled: true
  output: ./outputs/reports       # default output directory

# Optional
allowed_paths: []                 # only navigate within these path prefixes (empty = no restriction)
forbidden_paths: []               # never navigate to these path prefixes (empty = no restriction)
forbidden_actions:                # actions Claude must never perform (checked by guardrail model)
  - delete any account or data
  - submit payment information
  - change account email or password

max_steps: 30                     # max steps before the agent stops
action_timeout_ms: 5000           # timeout for each browser action (click, type, etc.)
retry_delay_s: 60                 # seconds to wait before retrying after a rate limit
max_retries: 3                    # max retries for rate limit or connection errors
screenshot_width: 960             # screenshot resize width in pixels
guardrail_model: claude-haiku-4-5 # model used for forbidden action checks
storage_state: ./auth.json        # Playwright storage state for pre-authenticated sessions

style_targets:                    # CSS selectors for style extraction
  - button
  - h1, h2, h3
  - input, textarea
  - a
  - p
```

### Path guardrails

`allowed_paths` and `forbidden_paths` control where the agent can navigate. Both use path prefix matching.

```yaml
# Agent can only visit /login and /dashboard (and subpaths)
allowed_paths:
  - /login
  - /dashboard

# Agent can go anywhere except /admin and /settings
forbidden_paths:
  - /admin
  - /settings
```

If both are set, both apply — the path must be allowed AND not forbidden. Forbidden paths take precedence when there's overlap.

### Action guardrails

`forbidden_actions` are natural-language rules checked by a Claude guardrail model before every click, type, or select action. No API call is made if the list is empty.

```yaml
forbidden_actions:
  - delete any account or data
  - submit payment information
  - change account email or password
  - publish or unpublish any content
```

## Checks

The agent has three complementary checks it can apply during a run. They are not mutually exclusive — any combination is valid.

### functional

Uses the page's accessibility tree (what screen readers see) as the primary input. Claude navigates entirely via structured text — no screenshots needed.

- Collected **every step**
- Token cost: ~100-200 tokens per step
- Checks: navigation flow, button/link responses, form validation, interactive element labels, error states

### visual

Sends screenshots to Claude at **checkpoints only** (page load, after navigation, after significant UI changes). A 20-step run triggers roughly 5-8 screenshots, not 20.

- Token cost: ~1,200 tokens per screenshot
- Checks: element alignment, layout correctness, spacing consistency, overlapping elements, broken images

### styles

Extracts computed CSS (color, font, padding, border-radius) from targeted DOM elements and sends structured JSON to Claude. No images involved.

- Collected at **checkpoints only**
- Token cost: ~200-400 tokens per extraction
- Checks: button color consistency, typography consistency, border-radius consistency, text contrast

### Cost comparison

| Checks | Data sent to Claude | ~Cost per 20-step run |
|---|---|---|
| functional only | a11y tree (text) | ~$0.02 |
| styles only | computed CSS at checkpoints | ~$0.01 |
| visual only | screenshots at checkpoints | ~$0.06 |
| all three | a11y + screenshots + styles at checkpoints | ~$0.08 |

### Combination examples

```bash
# Cheapest: functional only, no images at all
bun run src/index.ts run --config ./config.yaml --checks functional

# Designer audit: visual layout + style consistency
bun run src/index.ts run --config ./config.yaml --checks visual,styles

# Full QA run (default)
bun run src/index.ts run --config ./config.yaml --checks functional,visual,styles
```

## Agent tools

These are the actions Claude can perform during a run:

| Tool | Parameters | Description |
|---|---|---|
| `navigate` | `url` | Go to a URL (triggers checkpoint) |
| `click` | `role`, `name` | Click element by accessible role + name |
| `click_selector` | `selector` | Click element by CSS selector (fallback) |
| `type` | `role`, `name`, `text` | Type into an input field |
| `check` | `role`, `name`, `checked` | Check/uncheck a checkbox or toggle |
| `select_option` | `role`, `name`, `value` | Select an option from a dropdown |
| `scroll` | `direction`, `amount` | Scroll up or down by pixel amount |
| `wait` | `ms` | Pause up to 3,000ms |
| `report_finding` | `check`, `severity`, `message`, `element?` | Log an issue (does not consume a step) |
| `done` | `summary` | Signal completion |

## Reports

Each run generates a self-contained HTML report with:

- **Header** — goal, URL, status (PASSED/FAILED), duration, step count, active checks
- **Findings summary** — all issues grouped by check type, sorted by severity (errors first)
- **Summary** — Claude's final assessment
- **Video** — path to the recorded `.webm` file
- **Steps** — each step with action, parameters, Claude's reasoning, embedded screenshot, and findings

Reports are saved to `./outputs/reports/report-{timestamp}.html` by default.

Sensitive data is handled in reports:
- Passwords and tokens typed into form fields are redacted as `[REDACTED]`
- Credentials in URLs (`user:pass@host`) are stripped automatically

## Limitations

### Bot detection

Sites with bot protection (Cloudflare, reCAPTCHA, hCaptcha, etc.) will block Playwright's browser. The `auth` command and the agent both use Playwright's bundled Chromium, which is detectable as automation.

**This is by design.** Scout is built for testing your own apps on localhost or private staging, where there is no bot protection. If you encounter bot detection:

- You are probably running Scout against a site it was not designed for
- There is no built-in workaround — Playwright's Chromium is inherently detectable

### API rate limits

Scout makes one API call per step, plus one additional call per action step if `forbidden_actions` is configured. On low-tier Anthropic API plans (50 requests/minute), you may hit rate limits during a run.

When rate-limited, Scout retries automatically (default: up to 3 retries, 60-second delay between each). You can adjust this in config:

```yaml
retry_delay_s: 60    # seconds between retries
max_retries: 3       # max retry attempts
```

### Action timeout

Each browser action (click, type, etc.) has a 5-second timeout by default. If Playwright can't find the element within that time, the step fails and Claude tries a different approach. Configurable via `action_timeout_ms`.

### Form interactions

Scout supports text inputs, checkboxes, toggles, dropdowns, and buttons. It does not currently support:

- File uploads
- Drag-and-drop (sliders, sortable lists)
- Date pickers (custom widget implementations vary)
- Canvas-based or WebGL interfaces (no accessibility tree available)

For canvas apps, Scout falls back to screenshot-based navigation, which is less reliable.

### Single browser, single tab

Scout runs one browser instance with one tab. It does not support multi-tab flows, popups, or browser dialogs (alert, confirm, prompt).

### No production use

Scout sends page content (accessibility tree, screenshots, computed styles) to the Anthropic API. Do not run it against production apps with real user data, third-party services you don't own, or pages containing other people's personal information.

### Session expiry

The `auth` command saves a session snapshot. If the session expires (cookies timeout, server-side invalidation), you need to run `auth` again. There is no automatic session refresh.

## Security

- **API key** — read from `ANTHROPIC_API_KEY` environment variable. Never logged, never written to reports.
- **Credentials** — passwords typed into forms are redacted in reports. URL credentials (`user:pass@host`) are stripped from reports and from the system prompt sent to Claude.
- **auth.json** — contains session cookies and localStorage tokens. Included in `.gitignore` by default. Never commit it.
- **Reports** — contain embedded screenshots which may show sensitive page content. Review before sharing.
- **Video** — records the full browser session including all visible content. Review before sharing.

## Privacy

```
Scout sends page content (accessibility tree, screenshots, computed styles)
to the Anthropic API so Claude can reason about the page.

This tool is designed for testing your own app during development.
Run it against localhost or a private staging environment you own.

I recommend not to run Scout against:
- Production apps containing real user data
- Third-party services you don't own
- Any page with other people's personal information

auth.json contains session tokens. Add it to .gitignore.
Never commit it. Never share it.
```