const SENSITIVE_FIELD_PATTERNS = ["password", "passwd", "secret", "token", "api_key", "apikey", "credit_card", "ssn", "cvv", "pin"]

export function isSensitiveField(fieldName: string): boolean {
  const lower = fieldName.toLowerCase()
  return SENSITIVE_FIELD_PATTERNS.some((pattern) => lower.includes(pattern))
}

export function redactParams(params: Record<string, unknown>): Record<string, unknown> {
  const name = params.name as string | undefined
  if (!name || !isSensitiveField(name)) return params
  const redacted = { ...params }
  if ("text" in redacted) {
    redacted.text = "[REDACTED]"
  }
  return redacted
}

export function sanitizeUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.username || parsed.password) {
      parsed.username = ""
      parsed.password = ""
    }
    return parsed.toString()
  } catch {
    return url
  }
}
