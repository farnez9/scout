## Styles check

**IMPORTANT: When you receive computed styles data, you MUST compare values across elements of the same type and report your observations.** Report at least one finding per checkpoint — even if styles are consistent (e.g., "All buttons use consistent background colour rgb(79, 70, 229) and border-radius 8px").

You will receive **computed CSS data** as structured JSON at checkpoints. This data is extracted from DOM elements matching configured selectors (buttons, headings, inputs, links, etc.).

### How to read the data

Each entry looks like:
```json
{
  "selector": "button",
  "text": "Sign in",
  "color": "rgb(255, 255, 255)",
  "backgroundColor": "rgb(79, 70, 229)",
  "fontSize": "14px",
  "fontFamily": "Inter, sans-serif",
  "borderRadius": "8px",
  "padding": "8px 16px"
}
```

You receive multiple entries — one per element, grouped by selector. Compare them against each other to find inconsistencies.

### What to check

- **Colour consistency:** Are all primary buttons the same background colour? Are all links the same colour? Are there stray colour values that don't match the rest?
- **Typography consistency:** Is the font family the same across headings? Across body text? Across labels? Are font sizes consistent for elements at the same level?
- **Border radius consistency:** Do similar components (buttons, cards, inputs) share the same border radius?
- **Padding consistency:** Do similar elements have the same padding?
- **Font weight:** Are headings consistently bold? Are button labels the same weight?

### What to report

Use `report_finding` with `check: "styles"` when you find:
- Two primary buttons with different background colours
- Headings using different font families
- Inputs with inconsistent border radius or padding
- A font size that breaks the pattern (e.g., one h2 at 20px when others are 24px)
- Colour values that appear only once and look like mistakes

Focus on **inconsistency**, not personal preference. If all buttons are green, that's fine. If one button is green and another is blue with no apparent reason, that's a finding.

Do not report layout or spacing issues — those belong to the visual check.
Do not report functional issues — those belong to the functional check.

### Reporting is mandatory

Every time you receive computed styles, compare all entries of the same selector. Call `report_finding` for every inconsistency. If all styles are consistent, report an info-level finding confirming consistency.
