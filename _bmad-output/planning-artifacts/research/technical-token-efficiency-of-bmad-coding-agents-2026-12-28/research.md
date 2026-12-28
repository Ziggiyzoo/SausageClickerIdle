---
title: 'technical research: token efficiency of BMAD-driven Claude Code coding agents'
type: 'technical'
topic: 'Token efficiency of BMAD-driven Claude Code coding agents'
decision: 'Which changes to adopt in this repo''s orchestrator and agent setup to cut tokens per story while keeping code quality, with output limited to code results plus a final summary'
source: 'native run (inline, no subagents) + import of this repo''s measured transcript usage'
status: complete
preset: 'deep (inline)'
validation: 'normal'
created: '2026-12-28'
updated: '2026-12-28'  # recommendations 1-2 revised after implementation check
claims_verified: 6
claims_unverified: 4
claims_disputed: 2
---

# technical research: token efficiency of BMAD-driven Claude Code coding agents

**Decision this research serves:** which changes to adopt in this repo's orchestrator and agent setup to cut tokens per story while keeping code quality, with the owner seeing only code results and a final summary.

## Executive summary

**Cut steps and context, not words.** Under prompt caching, a coding agent's bill is set by how many requests it makes multiplied by how much context each request re-reads. How much prose it writes barely matters. In this repo's last 7 days, cache reads were 45% of spend, 36% of spend was at contexts of 200k tokens or more, and prose shown to you was 1% of output [21]. Independent controlled tests agree. Visible prose was about 0.05% of Claude Code session tokens, and the savings that held up came from agents taking fewer steps [4].

**Most advertised token savers don't pay on agentic coding.**

- **Caveman:** advertised 65%, measured 8.5% fewer output tokens [1].
- **rtk:** advertised 60–90%, measured +7.6% cost per task, because sessions ran longer [2].
- **IDE-style code-navigation MCP servers:** added tokens or broke even in the tests found [7][8].
- **Pre-built repository context:** retrieved code [9], context files and repository overviews [11] all raised cost without reliable quality gains.
- **The exceptions:** the Ponytail "write less code" skill (−10.3% cost, statistically significant) [3], and developer-designed procedural skills (up to −41% in 5 of 8 settings) [10].

**What to do here.** Bound how long the BUILD and FIX subagents run in one context, and run well-specified subagent work at `medium` effort instead of `high`. Both are native Claude Code settings: the Agent tool's `effort` parameter, and `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, which subagents inherit [13][15]. Against this repo's measured week, they are worth roughly $70 and $50 of $679 [21].

**Biggest caveat.** Both changes trade against quality, and the evidence conflicts. Lower effort lost 5 points of Pass@3 in one benchmark [4]. Removing context mid-session raised cost under caching in another [9]. So pilot each change on one epic and measure it with `~/token_audit.py` before making it standard.

Hiding thinking or narration from your screen saves nothing: thinking is billed as output whether or not it is shown [13][14].

## D1 Advertised token-saving tools

The only controlled, paired benchmarks found are JetBrains' series on SkillsBench (Claude Code 2.1.200/201, Sonnet 5, 80–86 tasks, several hundred billed trials) and Janea Systems' 900-trial study.

| Tool | Claim | Independent result | Confidence |
|---|---|---|---|
| Caveman (terse-speech skill) | −65% tokens | −8.5% output tokens with the skill forced on; quality unchanged (p=0.82); one long-context task made the cumulative bill higher [1]. Janea: −24.5% cost, ~92% of it from 17% fewer steps; Pass@3 91.7%→86.7% (CI crosses zero) [4] | high |
| rtk (Bash output compressor) | −60–90% | +7.6% median cost per task at low effort (p=0.004), +13.8% turns; ±0 at high effort. Its hook sees about a fifth of tool output, and its own analytics claimed 96.2M tokens saved while the bill rose [2] | high, single publisher |
| Ponytail (write-less-code skill) | −54% code, −20% cost | −10.3% cost (p=0.004), −15.4% code (p=0.088), quality unchanged; gains concentrated where agents over-build [3] | high, single publisher |
| Token-savior MCP, a rules-only CLAUDE.md, token-optimizer MCP/plugin, code-review-graph | various | −4.8% to −29% cost in one run each, on a read-only task with no quality check [5] | low |
| Spotify shunt / token-reducer (block reads over 350 lines, route them to a cheaper model) | −90% | Counts main-context tokens only, with no task count and no total cost; summaries lack line numbers, and the worker missed a thread-safety bug [6] | medium (primary, thin method) |
| Serena (LSP code-navigation MCP) | more efficient than reading files | +40% tokens, +24% time on 10 HTTPX refactorings, both arms passing [7]; most tokens of 5 tools in an exploration benchmark run by a competitor's author [8] | low |

## D2 Code maps, diagrams, indexes, context files

- **Retrieved code:** 20,000+ runs across three SWE-bench variants. Adding retrieved code cut search commands by 18–34% but raised cost by 33–42% when cache reads were priced at a tenth of input, with no resolution gain [9] (medium; preprint, open models).
- **Structure-aware retrieval** raised cost by up to 28%. **Developer-designed procedural skills** were the most consistent saver, cutting cost by up to 41% in 5 of 8 settings. Redundant retrieval, regenerating similar scripts and re-running tests made up as much as 22.77% of task cost [10] (peer-reviewed; single source).
- **AGENTS.md / CLAUDE.md files** did not generally raise success and added more than 20% inference cost. Agents follow their instructions, and repository overviews were not helpful [11]. This is disputed: another study reports efficiency gains (Lulla et al., cited in [11]'s follow-up literature).
- **Architecture diagrams:** visual repository graphs *alongside* text tools cut input tokens by up to 26% for multimodal models, mainly in fault localisation. Vision-only representations raised cost [12]. No evidence was found for diagrams as a token saver in story builds.
- **BMAD-specific:** no rigorous measurement exists. One single-run account on v6.12 found almost all of a feature's tokens were cache reads [22] (low).

## D3 Output you don't need to see

- **Thinking** is billed as output even when it isn't shown [13][14]. In this repo it was 42% of output tokens [21].
- **Effort** governs all output: thinking, text, and the number and verbosity of tool calls. Lower effort combines calls, skips preamble and writes terse confirmations [13]. Anthropic's guidance for Sonnet 5.5 on agentic coding is to start at `medium` for well-specified tasks and use `high` for harder or longer ones [13].
- **Prose compression** has little left to cut. Visible prose was 1% of output here and about 0.05% of session tokens in [4]. A plain "answer concisely" instruction matches Caveman's default mode within 3% (Caveman README, reported in [1]).
- **Mandated artefacts** are modest. Docs, specs and logs plus PR and commit text were about 8% of this repo's output tokens [21], roughly 2% of total spend.

## D4 Context and subagent structure

- **Long sessions** cost more because every tool call re-sends the whole conversation, re-read at the cached rate. `/clear` is free, while `/compact` is itself a large request [14]. Prompt caching is exact-prefix, so compaction and tool-result clearing cause rebuilds, and switching model or effort mid-session recomputes everything [16].
- **Subagent settings:** each subagent definition (`.claude/agents/<name>.md`) can fix `model`, `effort`, `maxTurns`, `autoCompactWindow` (minimum 100k), `skills` and `omitClaudeMd` [15]. `CLAUDE_CODE_AUTO_COMPACT_WINDOW` applies to subagents too. The default compaction point on 1M-context models is about 400k [15], which is why this repo's BUILD agents ran past 300k [21].
- **Quality:** coding-agent failures rise with context length, from 2/10 at about 11k characters to 7/10 at about 299k [18]. Chroma reports the same across 18 models [20]. Bounded context with autocompaction matched full-context quality at lower cost in [19]. A compaction case study shows decisions can be lost [23].
- **Skills** marked `disable-model-invocation: true` load nothing until invoked [17]. That is a lever on the ~8k skill listing every subagent starts with [21].

## Cross-dimension insights

1. **Per-step savings lose to extra steps.** Tools that shrink each step's tokens but add steps lose under caching: rtk [2], retrieval [9][10], Serena [7]. Changes that cut steps win: effort [4][13], procedural skills [10], Ponytail [3]. This repo's cost shape, dominated by cache reads over many steps, is exactly where that applies [21].
2. **What you see is not what you pay for.** Your wish to see only code and a summary is already mostly met: subagent results returned to the main thread were 3% of spend [21]. The unseen part, thinking and re-reading long contexts, is the bill.

## Contrary evidence

- **Bounding context can backfire.** Removing old observations under 1/10-price caching raised cost by 38–116% [9]. For Sonnet 5.5 a rewritten token costs about 25 cache reads, so bounding pays only where many requests remain. This repo's 16 agents with 150+ requests qualify; short reviewer agents don't.
- **Lower effort can cost quality.** Pass@3 fell from 91.7% to 86.7% at medium effort in [4], and at `low` the model checks its work less [13].
- **The skeptic case for add-ons has one exception.** Ponytail's −10.3% cost survived a controlled test [3].

## Recommendations

Each recommendation is ranked by estimated saving against this repo's measured week [21]. Each changes files the owner controls; none touches CI or tests.

1. **Bound context in long-running BUILD and FIX agents (~$70/week, ~10%; medium confidence).** Set `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000` in the `env` block of `.claude/settings.json` (owner-only file). Subagents inherit it, and short reviewer agents never reach 200k, which respects the break-even in Contrary evidence. Custom definitions in `.claude/agents/` with `autoCompactWindow` were the first plan, but a custom subagent's body replaces Claude Code's system prompt entirely [15], which would change every pipeline agent's instructions; the env var changes only the compaction point. Rests on [14][15][18][21], with [9] against. Feeds: architecture/orchestrator spine.
2. **Run well-specified subagent work at `medium` effort (~$50/week, ~7%, more if steps fall as in [4]; medium confidence).** Pass `effort: "medium"` on each reviewer and fix agent launch (an agent launched without it inherits its parent's level [15]), and change `docs/design/epic-orchestrator-prompt.md:56`, which currently sets `high` for every BUILD, REVIEW and RETRO agent and everything they launch. Keep `high` for BUILD until a pilot epic shows CI first-pass rate and review findings holding. Rests on [4][13]; quality risk [4].
3. **Don't install Caveman, rtk, code-navigation MCP servers or "token optimiser" plugins (prevents losses; high confidence for Caveman and rtk, low for the rest).** They target per-step bytes, not this repo's driver [1][2][7][8]. Ponytail is the one add-on worth a pilot epic [3].
4. **Don't add architecture diagrams or repository overviews to CLAUDE.md, AGENTS.md or skills to save tokens (medium confidence).** Turn repeated procedures into scripts instead: one command that runs tests and prints only failures, one that waits on CI. That targets the redundant-script and test re-run waste in [10]. In this repo it is under 5% of spend [21].
5. **Small items, each under 5%:**
   - Mark skills agents never auto-invoke (most `gds-*` and planning skills) as `disable-model-invocation: true` through BMAD's `_bmad/custom/` overrides [17].
   - Shorten the Review Triage Log and PR-template prose that AGENTS.md mandates (about 2% of spend [21]).
   - Note that your new main-thread default, Opus at `xhigh`, will raise main-thread cost compared with the `medium` it ran at this week [13][21].

Measure each change on the next epic: `python3 -I ~/token_audit.py --since <epic start>`.

## Open questions

- **Quality at medium effort:** what happens to BUILD and FIX quality on this repo's gates (CI first-pass, review findings, owner corrections)? Answering it needs one pilot epic with effort as the only change.
- **Compaction and mandated detail:** does compacting at 200k lose detail AGENTS.md requires (spec change logs, triage dispositions)? Answering it means comparing the PRs of one compacted epic with an uncompacted one.
- **Sonnet 5.6:** does it, at the same price and with a `medium` default, use fewer tokens than 5.5 for this work? No evidence was found.
- **BMAD workflow overhead:** no rigorous BMAD-specific token study exists. This repo's own audit is the best available measurement.

## Source appendix

| # | Claim/finding it supports | Publisher | Pub date | Accessed | Confidence |
|---|---|---|---|---|---|
| [1] | Caveman −8.5% output tokens, quality unchanged | [JetBrains (D. Shiryaev)](https://blog.jetbrains.com/ai/2026/07/speak-to-ai-agents-like-cavemen-tosave-tokens/) | 2026-07-06 | 2026-12-28 | high |
| [2] | rtk +7.6% cost at low effort; hook coverage | [JetBrains (D. Shiryaev)](https://blog.jetbrains.com/ai/2026/07/rtk-claude-code-token-savings/) | 2026-07-20 | 2026-12-28 | high |
| [3] | Ponytail −10.3% cost | [JetBrains (D. Shiryaev)](https://blog.jetbrains.com/ai/2026/07/ponytail-skill-claude-tested/) | 2026-07-28 | 2026-12-28 | high |
| [4] | Savings come from fewer steps; prose ~0.05% of tokens; medium-effort cost and Pass@3 | [Janea Systems (B. Baruffaldi)](https://www.janeasystems.com/blog/caveman-token-optimization-tested-claude-code-vs-codex) | 2026-09-17 | 2026-12-28 | medium |
| [5] | Single-run tool comparison | [ComputingForGeeks](https://computingforgeeks.com/reduce-claude-code-token-usage-tools/) | 2026-04-22 | 2026-12-28 | low |
| [6] | Spotify shunt method and caveats | [Spotify Engineering](https://engineering.atspotify.com/2026/9/portal-by-spotify-cut-my-claude-code-token-usage-by-90) | 2026-09-03 | 2026-12-28 | medium |
| [7] | Serena on HTTPX refactorings | [wpnews (aggregator)](https://wpnews.pro/news/ide-style-code-navigation-and-refactoring-dont-automatically-improve-your-coding) | 2026-10 | 2026-12-28 | low |
| [8] | MCP code-intelligence exploration benchmark | [luuuc / Sense](https://luuuc.github.io/sense/benchmark.html) | 2026-05-14 | 2026-12-28 | low |
| [9] | Adding/removing context under prefix caching | [arXiv 2611.22238](https://arxiv.org/abs/2611.22238) | 2026-11-17 | 2026-12-28 | medium |
| [10] | Cost-inefficient behaviours; skills vs retrieval | [arXiv 2609.30725 (ICLR 2027)](https://arxiv.org/abs/2609.30725) | 2026-09-25 | 2026-12-28 | high |
| [11] | Context files: +20% cost, overviews unhelpful | [arXiv 2602.11988](https://arxiv.org/abs/2602.11988) | 2026-02-12 | 2026-12-28 | medium |
| [12] | Visual repo graphs as a supplement | [arXiv 2606.14061 (ASE 2026)](https://arxiv.org/abs/2606.14061) | 2026-06-12 | 2026-12-28 | medium |
| [13] | Effort semantics and per-model guidance | [Anthropic docs: effort](https://platform.claude.com/docs/en/build-with-claude/effort) | current | 2026-12-28 | high |
| [14] | Claude Code cost guidance; long-session mechanics | [Anthropic docs: costs](https://code.claude.com/docs/en/costs) | current | 2026-12-28 | high |
| [15] | Subagent frontmatter; auto-compaction settings | [Anthropic docs: sub-agents](https://code.claude.com/docs/en/sub-agents) | current | 2026-12-28 | high |
| [16] | Prompt-cache prefix rules; invalidation | [Anthropic docs: prompt caching](https://code.claude.com/docs/en/prompt-caching) | current | 2026-12-28 | high |
| [17] | disable-model-invocation loads nothing until invoked | [Anthropic docs: .claude directory](https://code.claude.com/docs/en/claude-directory) | current | 2026-12-28 | high |
| [18] | Context rot in coding agents | [arXiv 2607.17937](https://arxiv.org/abs/2607.17937) | 2026-07 | 2026-12-28 | medium |
| [19] | Bounded context with compaction, lower cost | [arXiv 2609.26779](https://arxiv.org/pdf/2609.26779) | 2026-09 | 2026-12-28 | low |
| [20] | Performance degrades with input length (18 models) | [Chroma](https://www.trychroma.com/research/context-rot) | 2025-07 | 2026-12-28 | medium |
| [21] | This repo's measured usage, 2026-12-21..28 | [Import: token audit](imports/token-audit-2026-12-28.md) | 2026-12-28 | 2026-12-28 | high (measured) |
| [22] | BMAD v6.12 single-run cost profile | [felipefontoura.com](https://felipefontoura.com/articles/bmad-method/) | 2026-10 | 2026-12-28 | low |
| [23] | Compaction can lose earlier decisions | [arXiv 2611.38421](https://arxiv.org/pdf/2611.38421) | 2026-11 | 2026-12-28 | low |

## Staleness map

Computed with `recon_kit.py staleness` (windows: performance 3 months, as AI-adjacent landscape; version 1 month; pattern 24 months), today 2026-12-28. **8 of 12 ledger claims are already past their re-check date**, because this field moves faster than its evidence base: most controlled tests are from mid-2026, on Sonnet 5 and Claude Code 2.1.20x.

| Re-check by | Class | Claim |
|---|---|---|
| 2026-05-01 (overdue) | performance | [11] Context files add >20% cost; overviews unhelpful |
| 2026-09-01 (overdue) | performance | [12] Visual repo graphs cut input tokens up to 26% |
| 2026-10-01 (overdue) | performance | [1] Caveman −8.5%; [2] rtk +7.6%; [3] Ponytail −10.3%; [18] context rot |
| 2026-12-01 (overdue) | performance | [4] Fewer steps, not less prose; [10] procedural skills up to −41% |
| 2027-01-01 | version | [13] Effort semantics and Sonnet 5.5 guidance; [15] subagent frontmatter and auto-compaction settings |
| 2027-02-01 | performance | [9] Context Has a Price |
| 2027-03-01 | performance | [21] This repo's measured usage (rerun `~/token_audit.py`) |

Earliest re-check: 2026-05-01. A Refresh should start with the effort and subagent docs [13][15], since the recommendations depend on those settings.
