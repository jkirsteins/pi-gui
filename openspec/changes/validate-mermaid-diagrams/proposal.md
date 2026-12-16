## Why

A lifecycle card showed "Diagram could not be rendered: Parse error on line 9:" and nothing more. The model had written `R->>R: verify chain, app id, counter; remember key` in a sequence diagram. In Mermaid a `;` ends a statement, so the source was invalid. The model never saw the error, and the user saw only its first line. Models make many kinds of Mermaid mistakes, so better prompt guidance is not enough. The app must parse each diagram and give the model Mermaid's real error, so the model fixes the diagram itself.

## What Changes

- The lifecycle card tools check every closed `mermaid` block in the texts they show as markdown on a card: `ask_user` `context`; `set_stage` `understanding`, `summary` and `reason`; `switch_task_kind` `reason`; `amend_contract` `reason`. When a block does not parse, the call is refused before any card shows or any state changes. The refusal names the field, the block and its line, and gives Mermaid's short error (the error line, the source snippet and the caret line, without the list of expected tokens). The model fixes the diagram and calls again.
- The card tools check each field as the card shows it: with leading and trailing whitespace removed, and with line numbers of the field as it was sent. A card joins a field with other markdown, so a field that leaves a block open at its end, such as a code fence of any language or an HTML comment, is refused too, naming the line where that block starts. Otherwise the text the card adds after the field could continue that block and draw a diagram nobody checked. A block that closes before the field ends, for example a fence inside a quote, is not open.
- A new `validate_mermaid` tool takes markdown and reports every closed `mermaid` block that does not parse, in the same words, or says that all blocks parse.
- The standing Mermaid rule in every thread's system prompt tells the model to check a diagram with `validate_mermaid` before it writes it in a reply.
- The checks find blocks with the transcript's own parser (remark with the same fence plugin), so they check exactly the blocks the app would draw. `validate_mermaid` and the transcript do not check open fences: in a reply an open fence shows as code, not as a diagram.
- In the transcript, a block that does not parse shows where parsing failed: the error line plus the snippet and caret lines, not only "Parse error on line 9:".

Not changing: how valid diagrams look, the source toggle, theming, and how open fences show while streaming. No auto-repair and no automatic follow-up after a reply with a broken diagram.

## Capabilities

### New Capabilities

- `mermaid-checks`: card tools refuse Mermaid that does not parse and fields that leave a block open, and the `validate_mermaid` tool checks diagrams on request.

### Modified Capabilities

- `transcript-diagrams`: the error for a block that does not parse shows where parsing failed, and the system prompt rule names `validate_mermaid`.

## Impact

- `apps/desktop/contracts/mermaid-blocks.ts` (new): the fence plugin moves here from `src/features/conversation/mermaid-fences.ts`, plus the block finder, the open block finder and the error summary, shared by the renderer and the runtime process.
- `apps/desktop/electron/runtime/mermaid-check.ts` (new): parses blocks with Mermaid in a worker thread of the runtime process, and holds the card check (trim, open blocks, then parse).
- `apps/desktop/electron/orchestration/orchestration-runtime.ts`: the `validate_mermaid` tool and the new rule text.
- `apps/desktop/src/features/conversation/mermaid-block.tsx`: the error lines.
- `plugins/lifecycle`: an optional Mermaid check passed in by the app; the card tools call it. The plugin stays free of npm dependencies.
- No new dependency. Mermaid 12.4.1 is already a production dependency of the desktop app.
