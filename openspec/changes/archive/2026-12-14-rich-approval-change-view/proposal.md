## Why

When an approved contract changes, the user judges the change on the "Changes" tab of the re-approval card or the amendment card. Today that tab shows a line diff of the spec's markdown source in a monospace code block. Raw markers such as `**WHEN**` and backticks show. Diff markers collide with list dashes (`+- **AND** ...`). A whole line is marked when only one word changed. Long identifiers wrap mid-word. So approvals are slow and mistakes slip through, against the goal of the parent epic TASK-305: cheaper approvals.

Two related gaps are folded in. An edit to spec text outside requirements, such as a Purpose paragraph, is not listed, and the card can say that nothing changed (TASK-320). In the "Two panes" layout the Changes tab opens on the first requirement, so the lead's reason is hidden until the user clicks it (TASK-321).

## What Changes

- **The plugin sends the old and the new text.** Each changed requirement, scenario, review bar and capability text in the "Changes" outline gets an optional `change` with its old text, its new text and an optional note. Its `markdown` stays the `diff` block it is today. The card message does not change, so a client that renders only plain markdown reads it as before.
- **The plan amendment card gets the same tab.** In a Plan task, the `amend_contract` card gets a "Changes" tab. Its outline has the group "Why it changes" with the reason, and the group "Plan" with the `diff` block and the old and the new plan. The message stays as today.
- **Text outside requirements is listed.** When a capability's text outside its requirements changed, that capability is listed with the line "Changed text outside requirements" and a `diff` block. The card then no longer says that nothing changed.
- **The driver passes the change through.** The host UI outline types get the optional `change`. A malformed `change` is dropped alone.
- **pi-gui draws the change as rendered rows.** In both layouts, an entry's note shows first, then its rows. Each line of the text is one row, so each scenario step is its own row. Markdown is rendered: keywords bold, identifiers as inline code, no raw markers, no `+` or `-` prefix. In a changed row only the changed words are marked: removed words struck through, added words underlined, each also tinted. A wholly added or removed row is marked as a whole. Unchanged rows are plain context. Far from any change, unchanged rows fold into one row such as "11 unchanged lines". Code blocks and tables change as whole rows. Rows wrap at word boundaries and never overflow the card.
- **A toggle shows the source.** A tab with a change has a "Source diff" button. It switches every entry of the tab to its `diff` block, and back.
- **Two panes open on the first entry.** The list now selects its first entry when the tab opens. On a Changes tab that is "Why it changes", so the reason shows without a click.

Out of scope:

- The rest of epic TASK-305, such as evidence screenshots (TASK-305.14).
- Plain-markdown word marking in the message. The message keeps its `diff` blocks.
- Rich rendering anywhere else, such as the Specs tab, turn diffs or file diffs.
- Splitting a plan into sections or items. The plan is one group.
- A link to open the full text, or a way to unfold the "<n> unchanged lines" row.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `design-gate`: changed texts carry their old and new text; edits to text outside requirements are listed.
- `contract-amendments`: the plan amendment card carries the plan change as a "Changes" tab.
- `user-questions`: an outline entry can carry a text change; pi-gui draws it as rendered rows with marked words and a source toggle; two panes select the first entry.

## Impact

- `plugins/lifecycle/src/ask.ts`, `plugins/lifecycle/src/design-changes.ts`, `plugins/lifecycle/src/amend.ts`, `plugins/lifecycle/extensions/lifecycle.ts`.
- `packages/session-driver/src/types.ts`, `packages/session-driver/src/index.ts`, `packages/pi-sdk-driver/src/confirm-tabs.ts`.
- `apps/desktop/src/features/extensions/`: new `text-change.ts` and `text-change-view.tsx`; `tab-outline.tsx` and `question-card.tsx` change. `apps/desktop/src/styles/main.css`.
- `apps/desktop/package.json` and `pnpm-lock.yaml`: `unified` and `remark-parse` become direct dependencies, at the versions already installed for `react-markdown`.
- No main-process, IPC or persisted state change.
