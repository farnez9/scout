# Scout

AI-powered web testing agent for developers. Point it at your localhost or staging URL, give it a goal, and it navigates your app autonomously using a real browser — checking functionality, visual layout, and style consistency. Generates a report with screenshots, findings, and a recorded video of the full session.

Scout is a **developer tool** — designed to test your own applications. It uses Playwright's Chromium which is detectable as automation, so it won't work against sites with bot protection (Cloudflare, reCAPTCHA, etc.), and that's intentional. Login screens, payment flows, and other protected pages on third-party sites will block it.

Scout uses Claude as the reasoning engine and Playwright for browser control.

## Install

**Prerequisites:** [Bun](https://bun.sh) and an [Anthropic API key](https://console.anthropic.com/).

```bash
git clone https://github.com/farnez9/scout.git
cd scout
bun install
bunx playwright install chromium
bun link
```

This registers the `scout` command globally. You can now run `scout` from any directory.

To uninstall: `bun unlink` from the scout directory.

Set your API key:

```bash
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
  format: html
  output: ./outputs/reports
```

Run it:

```bash
scout run --config ./agent.config.yaml
```

When the run finishes, open the report with `scout report` or find it in `./outputs/reports/`. It contains every step the agent took, screenshots, findings, and estimated cost.

## Commands

### `run` — Run the testing agent

```bash
# Basic usage
scout run --config ./agent.config.yaml

# Override target URL and goal from CLI
scout run --config ./agent.config.yaml --url http://localhost:8080 --goal "Test the checkout flow"

# Run only functional checks (cheapest, no screenshots sent to Claude)
scout run --config ./agent.config.yaml --checks functional

# Run visual + styles checks only (designer audit)
scout run --config ./agent.config.yaml --checks visual,styles

# Override the Claude model
scout run --config ./agent.config.yaml --model claude-sonnet-4-5-20250514

# Custom output directories
scout run --config ./agent.config.yaml --report-output ./my-reports --video-output ./my-videos
```

**Flags:**

| Flag | Type | Description |
|---|---|---|
| `--config` | string | Path to config file (YAML, JSON, or TS) |
| `--name` | string | Run name — used as prefix for report and video filenames |
| `--url` | string | Override `target_url` from config |
| `--goal` | string | Override `goal` from config |
| `--checks` | string | Comma-separated checks to run: `functional`, `visual`, `styles` |
| `--visible` | boolean | Show the browser window (default: hidden) |
| `--model` | string | Override Claude model (`default` uses `claude-haiku-4-5`) |
| `--report-output` | string | Override report output directory |
| `--video-output` | string | Override video output directory |
| `--format` | string | Report format: `html`, `json`, or `both` |
| `--interaction-mode` | string | `auto` (default), `confirm`, or `supervised` |

CLI flags override config file values.

### `auth` — Authenticate and save session

For apps that require login, save a browser session first and reuse it across runs.

```bash
# Open a browser, log in manually, press Enter to save
scout auth --url http://localhost:3000/login

# Save to a custom file (for multiple users)
scout auth --url http://localhost:3000/login --output ./admin-auth.json

# Delete a saved session
scout auth --clear

# Delete a specific session file
scout auth --clear --output ./admin-auth.json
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
scout config set ./agent.config.yaml

# Show the current default
scout config show

# Remove the stored default
scout config delete
```

With a default set, you can run `scout run` without `--config`.

### `report` — Open the last report

```bash
# Open the most recent report in your default browser
scout report

# Search in a custom directory
scout report --dir ./my-reports
```

**Flags:**

| Flag | Type | Description |
|---|---|---|
| `--dir` | string | Report directory to search (default: `./outputs/reports`) |
| `--last` | boolean | Open the last generated report (default: `true`) |

Finds the most recently modified `.html` or `.json` report in the output directory and opens it.

## Config reference

Full config file with all options and defaults:

```yaml
# Required
target_url: http://localhost:3000
goal: "Test the login and onboarding flow"
model: default                    # "default" → claude-haiku-4-5, or any Claude model ID
name: login-flow                  # optional — prefix for report and video filenames (default: "report")

checks:
  functional: true                # a11y tree — navigation, interactions, form validation
  visual: true                    # screenshots at checkpoints — layout, alignment, spacing
  styles: true                    # computed CSS — colour, typography, design consistency

recording:
  enabled: true
  output: ./outputs/videos        # default output directory

report:
  enabled: true
  format: html                    # html | json | both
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
retry_delay_s: 5                  # base delay for retry backoff (exponential, capped at 60s)
max_retries: 3                    # max retries for rate limit or connection errors
screenshot_width: 960             # screenshot resize width in pixels
guardrail_model: claude-haiku-4-5 # model used for forbidden action checks
storage_state: ./auth.json        # Playwright storage state for pre-authenticated sessions
visible: false                    # show the browser window (default: false — headless)
interaction_mode: auto            # auto | confirm | supervised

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

`forbidden_actions` are natural-language rules checked before every click, type, check, or select action. Scout uses a two-tier system to minimize latency:

1. **Local keyword matching** — extracts keywords from the action and each rule (stripping stop words like "do", "not", "any"). If all keywords from a rule appear in the action description, the action is blocked immediately with no API call. If no keywords match, it's allowed immediately.
2. **API fallback** — for ambiguous cases (partial keyword match), a lightweight Claude call confirms whether the action violates a rule. Results are cached for the duration of the run.

Most actions resolve locally. The API fallback only fires for genuinely ambiguous cases.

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

### Cost and when to use each check

**`functional` and `styles` are cheap.** They send only text (a11y tree and JSON) to Claude — no images. Together they cover ~80% of what you'd catch manually: broken flows, missing labels, form bugs, color inconsistencies, font mismatches, spacing issues in CSS.

**`visual` is expensive.** Each screenshot costs ~1,200 tokens. Use it when you need to catch things that only a human eye would see: layout overlap, broken alignment, elements off-screen, visual regressions between deploys.

**Recommended workflow:**
- **During development:** `functional` or `functional,styles` — fast, cheap, catches most bugs (~$0.03-0.05 per run)
- **Before a PR:** `functional,visual,styles` — full audit including layout review (~$0.10-0.15 per run)
- **Design review:** `visual,styles` — focused on appearance, no interaction testing

| Checks | Data sent to Claude | ~Cost (15 steps) |
|---|---|---|
| functional only | a11y tree (text) | ~$0.03-0.05 |
| functional + styles | a11y tree + computed CSS at checkpoints | ~$0.05-0.08 |
| visual only | screenshots at checkpoints (~6-8 images) | ~$0.12-0.18 |
| all three | a11y + screenshots + styles at checkpoints | ~$0.15-0.25 |

Costs are estimates based on `claude-haiku-4-5` (default model) and a real 13-step test run that cost $0.17 with all checks enabled (March 2026). Actual cost depends on page complexity, number of checkpoints, and conversation length. API pricing changes over time — check [Anthropic's pricing page](https://www.anthropic.com/pricing) for current rates. Using a larger model will cost significantly more.

### Combination examples

```bash
# Daily dev: functional only, no images, cheapest
scout run --config ./config.yaml --checks functional

# Dev + consistency: functional + style checks, still no images
scout run --config ./config.yaml --checks functional,styles

# Pre-PR: full QA run (default)
scout run --config ./config.yaml --checks functional,visual,styles

# Designer audit: visual layout + style consistency, no interaction testing
scout run --config ./config.yaml --checks visual,styles
```

## Interaction modes

Control how much autonomy the agent has during a run. The browser is hidden by default — set `visible: true` in your config or pass `--visible` to watch the browser while using `confirm` or `supervised` mode.

### auto (default)

Fully autonomous — the agent runs without pausing.

### confirm

Pause before every action. The agent shows what it wants to do and waits for your input:

- **[a]ccept** — execute this action
- **[s]kip** — skip this action, tell Claude it was skipped
- **[b]lock** — stop the entire run
- **[A]uto-accept** — switch to auto mode for the remaining steps

```bash
scout run --config ./config.yaml --interaction-mode confirm
```

### supervised

Same as auto, but pauses when a guardrail blocks an action (forbidden action or navigation outside allowed paths). You can then:

- **[a]llow** — override the guardrail and execute anyway
- **[s]kip** — keep the block, skip the action
- **[b]lock** — stop the run

Useful for building trust with a new config — let the agent run freely but intervene when it hits a boundary you set.

```bash
scout run --config ./config.yaml --interaction-mode supervised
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

Each run generates a report in your chosen format (`html`, `json`, or `both`). Default is HTML.

```bash
# HTML only (default)
scout run --config ./config.yaml --format html

# JSON only (for CI or programmatic use)
scout run --config ./config.yaml --format json

# Both formats
scout run --config ./config.yaml --format both
```

**HTML reports** are self-contained single files with:

- **Header** — goal, URL, status (PASSED/FAILED), duration, step count, active checks, estimated cost
- **Findings summary** — all issues grouped by check type, sorted by severity (errors first)
- **Summary** — Claude's final assessment
- **Video** — path to the recorded `.webm` file
- **Steps** — each step with action, parameters, Claude's reasoning, embedded screenshot, and findings

**JSON reports** contain the same data (without embedded screenshots) for CI integration or programmatic processing.

Reports are saved to `./outputs/reports/{name}-{timestamp}.html` (or `.json`). The `{name}` defaults to `report` unless you set `name` in config or pass `--name` via CLI. Videos follow the same naming pattern when a name is set.

At the end of each run, Scout prints token usage and estimated cost based on the model used.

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

Scout makes one API call per step. Each step can produce multiple actions (e.g. filling several form fields at once), so the number of API calls is typically much lower than the number of actions performed. Guardrail checks resolve locally in most cases — an additional API call only happens for ambiguous forbidden action matches. On low-tier Anthropic API plans (50 requests/minute), you may still hit rate limits during longer runs.

When rate-limited, Scout reads the `retry-after` header from the API response and waits accordingly. If the header is absent, it uses exponential backoff starting from `retry_delay_s` (default: 5 seconds), capped at 60 seconds. You can adjust this in config:

```yaml
retry_delay_s: 5     # base delay in seconds (exponential backoff: 5s, 10s, 20s...)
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

### Large pages

The accessibility tree is capped at ~8,000 characters per step. On very large pages, elements beyond the cap are truncated with a `[truncated — N more elements]` note. The agent still functions but may miss elements deep in the page. Use `allowed_paths` to scope runs to specific sections if needed.

### Video recording length

Video recording captures the entire browser session continuously, including idle time while waiting for Claude's API responses. A 15-step run that takes 5 minutes will produce a 5-minute video, even though the actual browser interactions only take a few seconds. Playwright does not support pausing or resuming video recording mid-session

If you need a concise video, you will need to trim it after the run. The HTML report is usually a better way to review what happened — it shows a screenshot at every step with no idle time.

### Single browser, single tab

Scout runs one browser instance with one tab. It does not support multi-tab flows, popups, or browser dialogs (alert, confirm, prompt).

### Intended for your own applications

Scout sends page content (accessibility tree, screenshots, computed styles) to the Anthropic API. It is designed for testing your own applications. Avoid running it against production apps with real user data or pages containing other people's personal information.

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

This tool is designed for testing your own applications.

I recommend not running Scout against:
- Production apps containing real user data
- Any page with other people's personal information

auth.json contains session tokens. Add it to .gitignore.
Never commit it. Never share it.
```