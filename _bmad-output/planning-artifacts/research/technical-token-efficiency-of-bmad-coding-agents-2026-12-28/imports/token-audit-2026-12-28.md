---
source: "Claude Code transcripts for this repo, 2026-12-21 13:44 to 2026-12-28 13:44 UTC, parsed by ~/token_audit.py (stdlib script, usage deduplicated per message.id, list prices from platform.claude.com pricing page fetched 2026-12-28)"
publisher: "this repository's own session data (measured)"
pub_date: 2026-12-28
accessed: 2026-12-28
---
# Imported measurement: where tokens went (7 days, 11 sessions, 19,447 requests)

Measured (per request usage):
- Total $679.00 at list price. Sonnet 5.5 subagents $576.97 (85.0%); main Opus 5.5 orchestrator threads $102.04 (15.0%).
- Token types: cache reads $307.15 (45.2%, 2,876M tokens); output $168.04 (24.7%, 15.6M); 5-minute cache writes $164.21 (24.2%); 1-hour cache writes $39.52 (5.8%); uncached input $0.09.
- Requests at >=200k context: 4,891 requests, $242.61 (35.7%). Cache reads above 100k context: $141.45 (20.8%).
- 16 BUILD/FIX subagents with >=150 requests each: $172.27 (25.4%); the largest (BUILD Story 10.6 accessibility pass) made 631 requests, $41.74.
- Reviewer subagents (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor): 353 runs, $169.11 (24.9%).
- Subagent effort: 14,795 requests at effort high, 3,484 at medium. Thinking at high: 6.0M tokens, $59.68 as output. Fix agents: 238 thinking tokens/request at high vs 116 at medium.
- Starting context: main session 31k median; general-purpose subagent 21k median (skill listing ~8k, system+tools ~7k, CLAUDE.md/AGENTS.md ~5k, task prompt ~1k; composition estimated).
- Cache rebuilds: $31.46 (4.6%); 14 main-thread resumes after >1h idle, 38 subagents idle >5m. None from model or tool changes.

Estimated (attribution below request level, by context growth split by characters; 2.3 chars/token measured):
- Bash tool results held in context and re-read: $199.11 (29.3%), 20.6M tokens added over 17,232 results. Read results: $68.02 (10.0%).
- Retained thinking re-read later: ~$47.
- Requests triggered only by waiting/polling: $70.42 (10.4%); repeat polls (all but the last check): $25.14 (3.7%).
- Re-reads of unchanged files: $3.30 (0.5%). Retry loops: $0.10.
- Output composition (15.62M output tokens): thinking 41.7%; shell commands 25.5%; prose/report to parent 9.5%; prompts to subagents 4.2%; PR/commit/comment text 4.0%; docs/specs/logs (.md) 3.9%; code and tests 7.9%; prose to user 1.0%; other 2.2%.
- Early whole-file reads in long threads dominate single-item cost: ~10k-token files read at the start of a 631-request agent cost ~$0.70 each through ~600 later re-reads.
