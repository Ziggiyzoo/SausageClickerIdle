# Accessibility: Discord bots (house rules)

WCAG does not cover Discord bots, and Discord's client provides most of the
interface accessibility. These house rules cover what the bot controls: the
text, structure and behaviour of its messages and interactions. They are
derived from WCAG 2.2 Level AA, plus the text-only AAA criteria. They are this
repository's rules, not a published standard.

Cite rules by ID (e.g. "DH-05") in stories, tests and PRs. Each rule is written
to be tested as an assertion on the message or interaction payload.

| ID | Rule | Derived from |
|---|---|---|
| DH-01 | Every image or attachment has a text description; meaning never sits only in an emoji, reaction or image | 1.1.1 |
| DH-02 | Structure uses Discord markdown (headings, lists), not ASCII-art tables or spacing for layout | 1.3.1 |
| DH-03 | Instructions never depend on sensory cues ("the green button", "on the right") | 1.3.3 |
| DH-04 | Embed colour is never the only signal of status or meaning | 1.4.1 |
| DH-05 | Buttons and menus that expire say when, and offer a way to retry | 2.2.1, 2.2.6 |
| DH-06 | Link text says where the link goes; never "click here" or a bare masked link | 2.4.4, 2.4.9 |
| DH-07 | Command and option names say what they do; every option has a description and an example | 2.4.6, 3.3.2 |
| DH-08 | One term per concept throughout; commands follow one naming scheme | 3.2.4 |
| DH-09 | Errors say what went wrong and how to fix it, in one or two sentences | 3.3.1, 3.3.3 |
| DH-10 | Destructive actions ask for confirmation first | 3.3.4, 3.3.6 |
| DH-11 | Button labels are words, or an emoji plus words; never an emoji alone | 4.1.2 |
| DH-12 | Operations over about three seconds acknowledge at once, then report the result | 4.1.3 |
| DH-13 | Plain language: short sentences; unusual words and abbreviations explained on first use | 3.1.3, 3.1.4, 3.1.5 |
| DH-14 | A `/help` command lists every command with an example | 3.3.5 |
