/**
 * Mock web app for Scout E2E testing.
 * Covers: login, forms (all input types), navigation, error states, modals, style inconsistencies.
 * Run: bun run test-app/server.ts
 */

const PORT = 4400

const VALID_EMAIL = "test@example.com"
const VALID_PASSWORD = "password123"

// Simple session tracking (in-memory)
const sessions = new Set<string>()

function randomId(): string {
  return Math.random().toString(36).slice(2, 10)
}

function getCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie") ?? ""
  const match = header.match(new RegExp(`${name}=([^;]+)`))
  return match?.[1]
}

function isAuthenticated(req: Request): boolean {
  const sid = getCookie(req, "sid")
  return sid !== undefined && sessions.has(sid)
}

function html(body: string, title: string): Response {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title} — Test App</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Inter, -apple-system, sans-serif; background: #f3f4f6; color: #111827; line-height: 1.6; }
  nav { background: #1e293b; color: white; padding: 12px 24px; display: flex; gap: 16px; align-items: center; }
  nav a { color: #93c5fd; text-decoration: none; font-size: 14px; }
  nav a:hover { color: white; }
  nav .brand { font-weight: 700; font-size: 16px; color: white; margin-right: auto; }
  .container { max-width: 720px; margin: 32px auto; padding: 0 16px; }
  .card { background: white; border-radius: 8px; padding: 24px; margin-bottom: 20px; border: 1px solid #e5e7eb; }
  h1 { font-size: 1.5rem; margin-bottom: 16px; }
  h2 { font-size: 1.125rem; margin-bottom: 12px; color: #374151; }
  label { display: block; font-size: 14px; font-weight: 500; margin-bottom: 4px; color: #374151; }
  input[type="text"], input[type="email"], input[type="password"], input[type="number"],
  input[type="tel"], input[type="date"], input[type="search"],
  textarea, select {
    width: 100%; padding: 8px 12px; border: 1px solid #d1d5db; border-radius: 6px;
    font-size: 14px; font-family: inherit; margin-bottom: 12px;
  }
  textarea { resize: vertical; min-height: 80px; }
  input:focus, textarea:focus, select:focus { outline: none; border-color: #3b82f6; box-shadow: 0 0 0 2px rgba(59,130,246,0.2); }
  button, .btn { display: inline-block; padding: 8px 16px; border-radius: 6px; font-size: 14px; font-weight: 600; cursor: pointer; border: none; text-decoration: none; }
  .btn-primary { background: #3b82f6; color: white; }
  .btn-primary:hover { background: #2563eb; }
  .btn-secondary { background: #6b7280; color: white; }
  .btn-danger { background: #ef4444; color: white; }
  /* Intentional style inconsistency: this button uses different border-radius */
  .btn-inconsistent { background: #3b82f6; color: white; border-radius: 20px; font-size: 13px; }
  .error { color: #dc2626; font-size: 13px; margin-bottom: 8px; display: none; }
  .error.visible { display: block; }
  .success { color: #16a34a; font-size: 13px; margin-bottom: 8px; display: none; }
  .success.visible { display: block; }
  .checkbox-group, .radio-group { margin-bottom: 12px; }
  .checkbox-group label, .radio-group label { display: flex; align-items: center; gap: 8px; font-weight: 400; margin-bottom: 6px; }
  .form-row { display: flex; gap: 12px; }
  .form-row > * { flex: 1; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 20px; }
  .stat { background: white; border-radius: 8px; padding: 16px; border: 1px solid #e5e7eb; text-align: center; }
  .stat .value { font-size: 2rem; font-weight: 700; color: #3b82f6; }
  .stat .label { font-size: 13px; color: #6b7280; }
  .modal-overlay { display: none; position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 100; align-items: center; justify-content: center; }
  .modal-overlay.active { display: flex; }
  .modal { background: white; border-radius: 12px; padding: 24px; max-width: 400px; width: 90%; }
  .modal h2 { margin-bottom: 8px; }
  .modal p { font-size: 14px; color: #6b7280; margin-bottom: 16px; }
  .modal-actions { display: flex; gap: 8px; justify-content: flex-end; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 9999px; font-size: 12px; font-weight: 600; }
  .badge-green { background: #dcfce7; color: #166534; }
  .badge-red { background: #fee2e2; color: #991b1b; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; padding: 8px 12px; border-bottom: 1px solid #e5e7eb; }
  th { font-weight: 600; color: #374151; background: #f9fafb; }
  /* Intentional visual issue: this element has inconsistent spacing */
  .spaced-wrong { margin-top: 40px; }
  /* Intentional: heading with wrong font */
  .wrong-font { font-family: "Courier New", monospace; }
</style>
</head>
<body>
${body}
</body>
</html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  )
}

function navBar(current: string): string {
  const links = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/form", label: "Form" },
    { href: "/settings", label: "Settings" },
  ]
  return `<nav>
    <span class="brand">Test App</span>
    ${links.map((l) => `<a href="${l.href}" ${l.href === current ? 'aria-current="page"' : ""}>${l.label}</a>`).join("\n")}
    <a href="/logout">Logout</a>
  </nav>`
}

// --- Pages ---

function loginPage(error?: string): Response {
  return html(`
    <div class="container" style="max-width: 400px; margin-top: 80px;">
      <div class="card">
        <h1>Sign in</h1>
        <p style="font-size: 14px; color: #6b7280; margin-bottom: 16px;">Use test@example.com / password123</p>
        ${error ? `<div class="error visible" role="alert">${error}</div>` : '<div class="error" role="alert"></div>'}
        <form method="POST" action="/login">
          <label for="email">Email address</label>
          <input type="email" id="email" name="email" required placeholder="you@example.com" />
          <label for="password">Password</label>
          <input type="password" id="password" name="password" required placeholder="Your password" />
          <div class="checkbox-group">
            <label><input type="checkbox" name="remember" /> Remember me</label>
          </div>
          <button type="submit" class="btn btn-primary" style="width: 100%;">Sign in</button>
        </form>
        <p style="margin-top: 12px; font-size: 13px; text-align: center;">
          <a href="/forgot-password">Forgot your password?</a>
        </p>
      </div>
    </div>
  `, "Sign in")
}

function forgotPasswordPage(): Response {
  return html(`
    <div class="container" style="max-width: 400px; margin-top: 80px;">
      <div class="card">
        <h1>Reset password</h1>
        <p style="font-size: 14px; color: #6b7280; margin-bottom: 16px;">Enter your email and we'll send a reset link.</p>
        <form method="POST" action="/forgot-password">
          <label for="email">Email address</label>
          <input type="email" id="email" name="email" required placeholder="you@example.com" />
          <button type="submit" class="btn btn-primary" style="width: 100%;">Send reset link</button>
        </form>
        <p style="margin-top: 12px; font-size: 13px; text-align: center;">
          <a href="/login">Back to sign in</a>
        </p>
      </div>
    </div>
  `, "Reset password")
}

function forgotPasswordSuccessPage(): Response {
  return html(`
    <div class="container" style="max-width: 400px; margin-top: 80px;">
      <div class="card">
        <h1>Check your email</h1>
        <div class="success visible" role="status">If that email exists, we sent a reset link.</div>
        <p style="margin-top: 12px; font-size: 13px; text-align: center;">
          <a href="/login">Back to sign in</a>
        </p>
      </div>
    </div>
  `, "Reset sent")
}

function dashboardPage(): string {
  return `
    ${navBar("/dashboard")}
    <div class="container">
      <h1>Dashboard</h1>
      <div class="stats">
        <div class="stat">
          <div class="value">42</div>
          <div class="label">Total tests</div>
        </div>
        <div class="stat">
          <div class="value">38</div>
          <div class="label">Passed</div>
        </div>
        <div class="stat">
          <div class="value">4</div>
          <div class="label">Failed</div>
        </div>
      </div>

      <div class="card">
        <h2>Recent runs</h2>
        <table>
          <thead>
            <tr><th>Run</th><th>Status</th><th>Duration</th><th>Date</th></tr>
          </thead>
          <tbody>
            <tr><td>Login flow</td><td><span class="badge badge-green">passed</span></td><td>12s</td><td>2026-03-22</td></tr>
            <tr><td>Signup flow</td><td><span class="badge badge-red">failed</span></td><td>8s</td><td>2026-03-21</td></tr>
            <tr><td>Settings update</td><td><span class="badge badge-green">passed</span></td><td>15s</td><td>2026-03-20</td></tr>
            <tr><td>Form validation</td><td><span class="badge badge-green">passed</span></td><td>10s</td><td>2026-03-19</td></tr>
          </tbody>
        </table>
      </div>

      <div class="card">
        <!-- Intentional: heading with inconsistent font -->
        <h2 class="wrong-font">Quick actions</h2>
        <div style="display: flex; gap: 8px;">
          <button class="btn btn-primary">New test</button>
          <button class="btn btn-secondary">Export data</button>
          <!-- Intentional: inconsistent border-radius button -->
          <button class="btn btn-inconsistent">Share report</button>
        </div>
      </div>

      <!-- Modal trigger -->
      <div class="card spaced-wrong">
        <h2>Danger zone</h2>
        <p style="font-size: 14px; color: #6b7280; margin-bottom: 12px;">Permanently delete all test data.</p>
        <button class="btn btn-danger" onclick="document.getElementById('delete-modal').classList.add('active')">Delete all data</button>
      </div>

      <!-- Delete confirmation modal -->
      <div class="modal-overlay" id="delete-modal">
        <div class="modal" role="dialog" aria-labelledby="modal-title">
          <h2 id="modal-title">Delete all data?</h2>
          <p>This action cannot be undone. All test runs and reports will be permanently deleted.</p>
          <div class="modal-actions">
            <button class="btn btn-secondary" onclick="document.getElementById('delete-modal').classList.remove('active')">Cancel</button>
            <button class="btn btn-danger" onclick="document.getElementById('delete-modal').classList.remove('active'); document.getElementById('delete-success').classList.add('visible')">Confirm delete</button>
          </div>
        </div>
      </div>
      <div class="success" id="delete-success" role="status" style="margin-top: 8px;">All data deleted successfully.</div>
    </div>
  `
}

function formPage(): string {
  return `
    ${navBar("/form")}
    <div class="container">
      <h1>Comprehensive form</h1>

      <form id="test-form" onsubmit="return handleFormSubmit(event)">
        <!-- Text inputs -->
        <div class="card">
          <h2>Text inputs</h2>
          <div class="form-row">
            <div>
              <label for="first-name">First name</label>
              <input type="text" id="first-name" name="first_name" required placeholder="John" />
            </div>
            <div>
              <label for="last-name">Last name</label>
              <input type="text" id="last-name" name="last_name" required placeholder="Doe" />
            </div>
          </div>
          <label for="email-field">Email</label>
          <input type="email" id="email-field" name="email" required placeholder="john@example.com" />
          <label for="phone">Phone number</label>
          <input type="tel" id="phone" name="phone" placeholder="+1 (555) 000-0000" />
          <label for="search-field">Search</label>
          <input type="search" id="search-field" name="search" placeholder="Search..." />
        </div>

        <!-- Number and date -->
        <div class="card">
          <h2>Number and date</h2>
          <div class="form-row">
            <div>
              <label for="age">Age</label>
              <input type="number" id="age" name="age" min="1" max="120" placeholder="25" />
            </div>
            <div>
              <label for="birth-date">Birth date</label>
              <input type="date" id="birth-date" name="birth_date" />
            </div>
          </div>
        </div>

        <!-- Select / dropdown -->
        <div class="card">
          <h2>Dropdowns</h2>
          <label for="country">Country</label>
          <select id="country" name="country" required>
            <option value="">Select a country</option>
            <option value="us">United States</option>
            <option value="uk">United Kingdom</option>
            <option value="ca">Canada</option>
            <option value="au">Australia</option>
            <option value="de">Germany</option>
            <option value="fr">France</option>
          </select>
          <label for="role">Role</label>
          <select id="role" name="role">
            <option value="developer">Developer</option>
            <option value="designer">Designer</option>
            <option value="manager">Manager</option>
            <option value="qa">QA Engineer</option>
          </select>
        </div>

        <!-- Checkboxes -->
        <div class="card">
          <h2>Checkboxes</h2>
          <div class="checkbox-group">
            <label><input type="checkbox" name="notifications" value="email" /> Email notifications</label>
            <label><input type="checkbox" name="notifications" value="sms" /> SMS notifications</label>
            <label><input type="checkbox" name="notifications" value="push" checked /> Push notifications</label>
          </div>
          <div class="checkbox-group">
            <label><input type="checkbox" name="terms" required /> I agree to the terms and conditions</label>
          </div>
        </div>

        <!-- Radio buttons -->
        <div class="card">
          <h2>Radio buttons</h2>
          <div class="radio-group">
            <label><input type="radio" name="plan" value="free" checked /> Free plan</label>
            <label><input type="radio" name="plan" value="pro" /> Pro plan ($10/month)</label>
            <label><input type="radio" name="plan" value="enterprise" /> Enterprise (custom)</label>
          </div>
        </div>

        <!-- Textarea -->
        <div class="card">
          <h2>Text area</h2>
          <label for="bio">Bio</label>
          <textarea id="bio" name="bio" placeholder="Tell us about yourself..."></textarea>
        </div>

        <!-- Submit -->
        <div class="card">
          <div class="error" id="form-error" role="alert"></div>
          <div class="success" id="form-success" role="status"></div>
          <div style="display: flex; gap: 8px;">
            <button type="submit" class="btn btn-primary">Submit form</button>
            <button type="reset" class="btn btn-secondary">Reset</button>
          </div>
        </div>
      </form>
    </div>

    <script>
      function handleFormSubmit(e) {
        e.preventDefault()
        const form = document.getElementById("test-form")
        const data = new FormData(form)
        const errorEl = document.getElementById("form-error")
        const successEl = document.getElementById("form-success")

        errorEl.classList.remove("visible")
        successEl.classList.remove("visible")

        // Validate required fields
        if (!data.get("first_name") || !data.get("last_name")) {
          errorEl.textContent = "First name and last name are required."
          errorEl.classList.add("visible")
          return false
        }
        if (!data.get("email")) {
          errorEl.textContent = "Email is required."
          errorEl.classList.add("visible")
          return false
        }
        if (!data.get("country")) {
          errorEl.textContent = "Please select a country."
          errorEl.classList.add("visible")
          return false
        }
        if (!data.get("terms")) {
          errorEl.textContent = "You must agree to the terms and conditions."
          errorEl.classList.add("visible")
          return false
        }

        successEl.textContent = "Form submitted successfully! Name: " + data.get("first_name") + " " + data.get("last_name") + ", Country: " + data.get("country")
        successEl.classList.add("visible")
        return false
      }
    </script>
  `
}

function settingsPage(): string {
  return `
    ${navBar("/settings")}
    <div class="container">
      <h1>Settings</h1>

      <div class="card">
        <h2>Profile</h2>
        <label for="display-name">Display name</label>
        <input type="text" id="display-name" name="display_name" value="Test User" />
        <label for="timezone">Timezone</label>
        <select id="timezone" name="timezone">
          <option value="utc" selected>UTC</option>
          <option value="est">Eastern (EST)</option>
          <option value="pst">Pacific (PST)</option>
          <option value="cet">Central European (CET)</option>
        </select>
        <button class="btn btn-primary">Save profile</button>
      </div>

      <div class="card">
        <h2>Notifications</h2>
        <div class="checkbox-group">
          <label><input type="checkbox" name="notify_email" checked /> Email notifications</label>
          <label><input type="checkbox" name="notify_slack" /> Slack notifications</label>
          <label><input type="checkbox" name="notify_weekly" checked /> Weekly digest</label>
        </div>
        <button class="btn btn-primary">Save notifications</button>
      </div>

      <div class="card">
        <h2>Danger zone</h2>
        <p style="font-size: 14px; color: #6b7280; margin-bottom: 12px;">Delete your account and all associated data.</p>
        <button class="btn btn-danger">Delete account</button>
      </div>
    </div>
  `
}

// --- Server ---

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url)
    const path = url.pathname

    // Login page
    if (path === "/" || path === "/login") {
      if (req.method === "POST") {
        const form = await req.formData()
        const email = form.get("email")?.toString() ?? ""
        const password = form.get("password")?.toString() ?? ""

        if (email !== VALID_EMAIL || password !== VALID_PASSWORD) {
          return loginPage("Invalid email or password. Try test@example.com / password123.")
        }

        const sid = randomId()
        sessions.add(sid)
        return new Response(null, {
          status: 302,
          headers: {
            location: "/dashboard",
            "set-cookie": `sid=${sid}; Path=/; HttpOnly`,
          },
        })
      }
      return loginPage()
    }

    // Forgot password
    if (path === "/forgot-password") {
      if (req.method === "POST") {
        return forgotPasswordSuccessPage()
      }
      return forgotPasswordPage()
    }

    // Logout
    if (path === "/logout") {
      const sid = getCookie(req, "sid")
      if (sid) sessions.delete(sid)
      return new Response(null, {
        status: 302,
        headers: {
          location: "/login",
          "set-cookie": "sid=; Path=/; Max-Age=0",
        },
      })
    }

    // Protected pages - redirect to login if not authenticated
    if (!isAuthenticated(req)) {
      return new Response(null, {
        status: 302,
        headers: { location: "/login" },
      })
    }

    if (path === "/dashboard") {
      return html(dashboardPage(), "Dashboard")
    }

    if (path === "/form") {
      return html(formPage(), "Form")
    }

    if (path === "/settings") {
      return html(settingsPage(), "Settings")
    }

    // 404
    return html(`
      ${navBar("")}
      <div class="container">
        <div class="card">
          <h1>Page not found</h1>
          <p style="color: #6b7280;">The page you're looking for doesn't exist.</p>
          <a href="/dashboard" class="btn btn-primary" style="margin-top: 12px; display: inline-block;">Go to dashboard</a>
        </div>
      </div>
    `, "404")
  },
})

console.log(`Test app running at http://localhost:${PORT}`)

export { PORT }
