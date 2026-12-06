# Design

## Context

- The lifecycle plugin asks for approval in `set_stage` (`plugins/lifecycle/extensions/lifecycle.ts`) with `ctx.ui.confirm(title, designSummary(dir, change), { signal })`.
- pi's `confirm(title, message, opts)` has no slot for structured content. `ExtensionUIDialogOptions` only has `signal`, `timeout` and `blockedKind`. pi's runner passes `opts` to the host UI by reference (`runner.js`: `ui.confirm(title, message, opts)`).
- pi-gui's host UI is built in `packages/pi-sdk-driver/src/session-supervisor.ts`. It turns `confirm` into a `HostUiRequest` of kind `confirm` (`packages/session-driver/src/types.ts`), which reaches the renderer unchanged as a `SessionExtensionDialogRecord`.
- `QuestionCard` (`apps/desktop/src/features/extensions/question-card.tsx`) renders the message with `MessageMarkdown` (react-markdown + remark-gfm) inside `.question-card__body`, which scrolls at `min(38vh, 360px)`. No stylesheet styles headings inside rendered markdown, so `#`-`####` get browser default sizes (h1 is 2em). Spec files are mostly headings, so this would look wrong in the card.
- Archived changes have 1 to 7 capabilities, and about half have no design.md.

## Goals / Non-Goals

**Goals:**

- Tabs are a generic confirmation feature. OpenSpec knowledge stays in the lifecycle plugin.
- No fork or patch of pi.

**Non-Goals:**

- One tab per capability (rejected with the user: up to 7 kebab-case tabs crowd the strip, and a one-capability change gets a lone tab).
- A tasks.md tab. Tasks are not part of what the user approves.
- Making Confirm wait until the Specs tab has been opened.
- Heading styles in the transcript. Only question cards change.
- Remembering the selected tab across thread switches. The card opens on the first tab again.

## Decisions

- **Transport: an extra `tabs` field on the confirm options.** The plugin builds `{ signal, tabs }` and passes it as `ExtensionUIDialogOptions`. The supervisor reads `opts.tabs`, and pi's terminal UI ignores it and shows the message.
  - Rejected: markers in the message markdown (for example `<!-- tab: Specs -->`) that the renderer splits on. They are fragile, show up in the terminal UI, and make every confirmation message subject to parsing.
  - Rejected: a new pi UI method. It needs a pi change, and `ctx.ui.custom` is a terminal-only component factory.
- **Validate at the driver boundary.** Extensions are untrusted input. The supervisor accepts `tabs` only as an array of 1 to 8 objects, each with a non-empty string `label` and a string `markdown`. Anything else drops all tabs, so a half-valid list never produces a confusing card. `HostUiRequest` confirm gains `tabs?: readonly { label: string; markdown: string }[]`.
- **The message stays.** The plugin still sends `designSummary` as the message, so the terminal UI and any older host show today's summary. Existing `design-gate` scenarios about the summary still hold.
- **Plugin: `designTabs(changeDir)` in `ask.ts`.** It reuses `parseChange` for the scenario count. Proposal comes from `proposal.md`. Specs come from `specs/**/spec.md` in path order, each written as `# <capability path>` followed by the file's content. Delta specs start at `##`, so the capability heading sits above them. Design comes from `design.md`. Missing or blank (whitespace-only) files get no tab. The label is `Specs (N scenario|scenarios)`.
- **Card: ARIA tabs pattern.** `role="tablist"`, `role="tab"` with `aria-selected` and roving `tabIndex`, Left/Right arrows to move, and one `role="tabpanel"` holding `MessageMarkdown` for the selected tab. The tab strip sits outside the scrolling body so it stays visible. Selection is component state. The card is keyed by `requestId`, so a new question starts on the first tab. Opening the card never takes focus, as with other question cards.
- **Markdown formatting.** Reuse `MessageMarkdown`, which already renders GFM and escapes raw HTML, so file contents cannot inject markup. Add `.question-card__body h1`-`h4` rules: 18px, 16px, 15px and 1em (the card text size, `--text-base`), semibold, spaced by the markdown grid gap. Lists, bold and code already render.
- **Not shown in the tabbed card:** the summary's closing line with the change path and "passed the checks". The path is in the transcript from earlier stage calls, and the gate results are reported in the tool result.

## Risks / Trade-offs

- [pi starts copying or narrowing `opts` before it reaches the host] -> The driver test calls `confirm` from a real extension through pi's runner, so a pi upgrade that drops the field fails that test.
- [A huge spec makes a tab expensive to render] -> Only the selected tab is rendered. Changes are small markdown files (tens of lines).
- [Users may approve after reading only the Proposal tab] -> The scenario count in the Specs label shows there is more to review. A hard gate was considered and left out.
