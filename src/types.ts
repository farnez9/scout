export interface ChecksConfig {
  functional: boolean  // a11y tree checks
  visual: boolean      // screenshot-based visual checks
  styles: boolean      // computed CSS style checks
}

export interface AgentConfig {
  target_url: string
  goal: string
  checks: ChecksConfig
  model?: string
  guardrail_model?: string
  allowed_paths?: string[]
  forbidden_actions?: string[]
  style_targets?: string[]
  max_steps?: number
  screenshot_width?: number
  recording: { enabled: boolean; output?: string }
  report: { format: "html" | "json" | "both"; output?: string }
  storage_state?: string
}

// What the collector gathers each step
export interface StepContext {
  url: string
  a11y_tree?: string           // present if checks.functional
  screenshot_b64?: string      // always present (for report); sent to Claude only if checks.visual + checkpoint
  computed_styles?: StyleSnapshot[]  // present if checks.styles + is_checkpoint
  is_checkpoint: boolean       // true after navigation or significant UI change
}

export interface StyleSnapshot {
  selector: string
  text: string
  color: string
  backgroundColor: string
  fontSize: string
  fontFamily: string
  fontWeight: string
  borderRadius: string
  padding: string
}

export type ActionType = "navigate" | "click" | "type" | "scroll" | "wait" | "done" | "error"

export interface CheckFinding {
  check: "functional" | "visual" | "styles"
  severity: "info" | "warning" | "error"
  message: string
  element?: string
}

export interface AgentStep {
  index: number
  action: ActionType
  reasoning: string
  params: Record<string, unknown>
  context: StepContext
  findings: CheckFinding[]     // issues Claude reported at this step
  success: boolean
  error?: string
  timestamp: string
}

export interface RunResult {
  config: AgentConfig
  goal: string
  steps: AgentStep[]
  findings: CheckFinding[]     // all findings aggregated across all steps
  success: boolean
  summary: string
  video_path?: string
  report_path?: string
  started_at: string
  finished_at: string
  total_steps: number
}