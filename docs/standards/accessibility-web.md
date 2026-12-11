# Accessibility: websites

Standard: WCAG 2.2 (W3C Recommendation, https://www.w3.org/TR/WCAG22/).
WCAG 3 is a draft and does not apply.

## Levels

| Status | Criteria |
|---|---|
| Required | All Level A and Level AA success criteria |
| Adopted by default | 1.4.6 Contrast (Enhanced), 2.1.3 Keyboard (No Exception), 2.2.6 Timeouts, 2.4.9 Link Purpose (Link Only), 2.4.10 Section Headings, 2.4.12 Focus Not Obscured (Enhanced), 2.4.13 Focus Appearance, 2.5.5 Target Size (Enhanced), 3.1.3 Unusual Words, 3.1.4 Abbreviations, 3.2.5 Change on Request, 3.3.6 Error Prevention (All), 3.3.9 Accessible Authentication (Enhanced) |
| Assessed per story | Every other Level AAA criterion |
| Not applicable by default | 1.2.6 Sign Language, 1.2.8 Media Alternative. They apply if the product ships prerecorded video. |

W3C does not recommend requiring AAA for whole sites, because some content
cannot meet every AAA criterion. An adopted-by-default criterion may be set
aside for a story only with a reason recorded in the story and the PR.

## Evidence

Machine-checkable criteria are tested automatically, using axe-core run
through Playwright in CI. Automation finds only part of the
problems, so every PR that changes UI also completes this checklist in its
description:

- [ ] Every interactive element is reachable and operable by keyboard alone,
      in a logical order, with a visible focus indicator.
- [ ] Every control and image has an accessible name that matches its purpose.
- [ ] Content reflows at 320 CSS px wide without horizontal scrolling.
- [ ] Text spacing can be increased without loss of content (1.4.12).
- [ ] Errors are announced, say what is wrong, and say how to fix it.
- [ ] Nothing relies on colour, shape or position alone.
- [ ] Motion can be paused or is absent; nothing flashes more than three
      times a second.

Cite criteria by number (e.g. "1.4.6") in stories, tests and PRs.
