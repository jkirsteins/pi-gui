# Design

## Context

`ask_user` lives in the lifecycle plugin and calls pi's `ctx.ui.select(title, options, opts)`. Pi's select has no message field: `ExtensionUIDialogOptions` only holds `signal`, `timeout` and `blockedKind`. Pi itself already reports a dialog by "the first line of the title". The desktop app draws select and confirm dialogs as `QuestionCard`, which renders a confirm's `message` as markdown in a capped, scrolling `.question-card__body`, and draws a select with its title only. `notification-manager.ts` uses the whole title as the body of a question's notification.

Most of this change was built before this plan was written (commit `44a1587b`). The tasks mark that work as done and list what is still missing.

## Goals / Non-Goals

Goals: the user can decide from the card alone, and agents cannot skip the context.

Non-goals: per-option descriptions (they would need a richer option type in pi's `select`), links from task ids to a backlog preview, and changes to the pi runtime or the session driver.

## Decisions

- **The context travels in the select title, after the question's first line.** The tool sends `question + "\n\n" + context` as the title. This needs no change to pi or the driver, and it matches how pi already uses titles: pi reports the first line as the status, and a terminal UI shows the whole title. Alternatives: add a `message` to pi's `select` options (a pi-mono change for one plugin), or send a `confirm` (it only offers yes/no). Both rejected.
- **The question is folded to one line.** The tool turns every run of whitespace in the question into one space, so the split between the question and the context is always the first newline.
- **One helper splits a title for both the card and the notification.** `splitQuestionTitle` in `contracts/question-dialogs.ts` is shared by the renderer and main, which both already import from it. It applies to any multi-line select or confirm title from any extension. A confirm's `message` is still drawn, after the title's context.
- **The context is required and checked in the tool.** `askError` refuses an empty or missing context with a message that says what it must contain. The schema description and `prompts/ask.md` say what to write; the old "explain in the thread first" line is replaced, because the card is now where the user reads it.
- **Sizing.** `.question-card__body` grows to `min(45vh, 480px)` and scrolls. Markdown headings inside it are drawn at 14px, so the question stays the most prominent text. `long-dialogs.spec.ts` still keeps the buttons and the message box on screen at 1000x600.

## Risks / Trade-offs

- [Another extension's multi-line select title is now split into a heading and a body] -> This is the intended reading of a multi-line title, matching pi's own first-line rule.
- [Longer contexts cost tokens for every question] -> Accepted: a question the user cannot answer costs more.
- [Agents may still write thin contexts] -> The schema and prompt say what each part must cover. Quality is not checked by code.
