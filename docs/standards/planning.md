# Planning standard

Applies to the product brief, PRD, UX design, architecture, and epics and
stories.

## Product type

The PRD states the product type: `website`, `discord-bot`, or both. That
choice decides which accessibility standard applies.

## Success metrics

The PRD's Success Metrics section is mandatory and holds two to four metrics.
Each metric states:

- what is measured, in one sentence;
- the target value and the date or release by which it should be met;
- how it is measured: the data source and who collects it.

A metric with no measurement method is incomplete. Do not finalise the PRD
until every metric has one. The owner runs value reviews against these metrics.

## Traceability

- Every functional requirement serves a named PRD goal or user journey.
- Every story names the FR it implements and, through it, the PRD goal.
- Work that maps to no FR is raised with the owner. It is not built until the
  PRD is updated to include it.

## Non-functional requirements

Every PRD includes, as NFRs:

- accessibility: `accessibility-web.md` (websites) or
  `accessibility-discord.md` (Discord bots), at the levels those files set;
- security: OWASP ASVS 5.0.0 Level 2, per `security.md`.

The architecture records which ASVS chapters apply and which do not, with a
one-line reason for each that does not.

## Stories

Each story's acceptance criteria:

- are testable Given/When/Then statements;
- cite, by ID, the WCAG success criteria or Discord house rules and the ASVS
  requirements the story touches;
- record any adopted-by-default AAA criterion judged not practical for the
  story, with the reason.
