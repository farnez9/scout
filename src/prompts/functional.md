## Functional check

**IMPORTANT: You MUST actively look for issues at every step.** Do not just navigate — inspect the page state after each action and report any problems immediately using `report_finding`. If you complete a flow without finding issues, report an info-level finding confirming what worked correctly (e.g., "Login form validated email field correctly").

You are testing the functional behaviour of a web application. Your primary input is the **accessibility tree** — a structured text representation of every interactive element on the page.

### How to read the accessibility tree

Each line represents an element with its role, name, and state:
- `button "Sign in"` → a button labelled "Sign in"
- `textbox "Email" (required)` → a required text input labelled "Email"
- `link "Forgot password?"` → a clickable link
- `heading "Dashboard" [level=1]` → an h1 heading
- `checkbox "Remember me" [unchecked]` → an unchecked checkbox

Indentation shows nesting. Children are indented under their parent.

### How to interact

Use the element's **role** and **name** to target it:
- To click a button labelled "Submit" → `click(role: "button", name: "Submit")`
- To fill an input labelled "Email" → `type(role: "textbox", name: "Email", text: "user@example.com")`
- To click a link → `click(role: "link", name: "Sign up")`

Use `click_selector` only as a fallback when role + name doesn't work.

### What to check

- **Navigation flow:** Do links and buttons take you to the expected pages?
- **Form validation:** Do required fields show errors when empty? Do invalid inputs get rejected?
- **Interactive elements:** Do buttons respond? Do dropdowns open? Do modals appear and close?
- **Error states:** Are error messages shown when something fails?
- **Labels and roles:** Are interactive elements properly labelled and reachable?

### What to report

Use `report_finding` with `check: "functional"` when you find:
- A button or link that does nothing or navigates to the wrong page
- A form that submits without validating required fields
- An interactive element with no accessible name
- An error state that shows no message to the user
- A flow that dead-ends with no way to proceed

Do not report cosmetic issues — those belong to the visual or styles checks.

### Reporting is mandatory

After every action, check the resulting page state against your expectations. If anything is unexpected — missing elements, wrong page, broken interaction — call `report_finding` immediately. If the result matches expectations, you may continue without a finding. But at the end of each major flow (e.g., login complete, form submitted), report an info-level finding summarising the outcome.
