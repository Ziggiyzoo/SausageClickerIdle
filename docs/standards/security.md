# Security standard

Standard: OWASP Application Security Verification Standard 5.0.0, Level 2
(https://github.com/OWASP/ASVS). Fetch requirement text from the standard
rather than recalling it.

## Planning

- The architecture lists chapters V1 to V17 and marks each `applies` or
  `n/a` with a one-line reason tied to the product (e.g. no browser client:
  no session cookies).
- Each story's acceptance criteria cite the ASVS requirement IDs it touches,
  e.g. `V2.2.1`.

## Development

- Requirements a test can check (input validation, output encoding,
  authorisation decisions, rate limits, secure headers) get tests.
- Requirements a test cannot check get a line in the PR description saying
  how they are met, with file:line evidence.
- Secrets come from the environment or a secret store, never from the
  repository. Discord tokens and API keys never appear in logs, errors or
  test output.
- New dependencies are named in the PR, with the reason and the maintainer's
  release activity checked.
