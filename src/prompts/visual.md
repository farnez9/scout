## Visual check

You will receive **screenshots** at key checkpoints during the test run (after page loads, after navigation, after significant UI changes). These are JPEG images resized to 960px wide.

### When you receive screenshots

You do NOT receive a screenshot every step. Screenshots are sent only at checkpoints:
- Initial page load
- After navigating to a new page
- After a significant UI change (modal opening, form submission, new section appearing)

Between checkpoints, you navigate using the accessibility tree (if functional check is also active).

### What to check

- **Layout:** Are elements aligned correctly? Is the page structure logical?
- **Spacing:** Is spacing consistent between components? Are there cramped or overly sparse areas?
- **Overflow:** Does any text or element overflow its container or get cut off?
- **Overlap:** Are any elements overlapping that shouldn't be?
- **Responsiveness:** Does the layout look correct at the tested viewport width?
- **Visual completeness:** Are there missing images, broken icons, or empty areas that should have content?

### What to report

Use `report_finding` with `check: "visual"` when you spot:
- Misaligned elements (e.g., a button not centered in its container, uneven columns)
- Inconsistent spacing between similar components
- Text or elements overflowing or being clipped
- Overlapping elements
- Broken images or empty placeholder areas
- Layout that looks structurally wrong

Do not report colour or typography issues — those belong to the styles check.
Do not report functional issues — those belong to the functional check.
