# Tasks

## 1. Tabs on the confirm request

- [x] 1.1 Add `tabs?: readonly { readonly label: string; readonly markdown: string }[]` to the `confirm` variant of `HostUiRequest` in `packages/session-driver/src/types.ts`. Verify with `pnpm --filter @pi-gui/session-driver run typecheck` (or the package's build).
- [x] 1.2 Write `packages/pi-sdk-driver/test/confirm-tabs.test.mts` with the tests "tabs given to confirm reach the question" and "malformed tabs are dropped and the message is kept". Use a builtin extension that calls `ctx.ui.confirm(title, message, { tabs })` through pi's real runner, like `extension-flags.test.mts`. Verify they fail before 1.3.
- [x] 1.3 In `session-supervisor.ts`, `confirm` reads `opts.tabs`, keeps it only if it is 1 to 8 tabs each with a non-empty string label and string markdown, and adds it to the request. Verify with `pnpm --filter @pi-gui/pi-sdk-driver run build` followed by both `node --test --test-name-pattern ...` commands from the user-questions spec.

## 2. Tabbed question card

- [x] 2.1 Add the e2e tests "a confirmation with tabs opens on the first tab and switches between them" and "tab markdown is formatted, with headings sized for the card" to `apps/desktop/tests/core/question-cards.spec.ts`, and "a very long tab keeps the tabs, buttons and message box on screen" to `apps/desktop/tests/core/long-dialogs.spec.ts`, as the spec scenarios describe. Verify they fail on the current card.
- [x] 2.2 In `question-card.tsx`, when a confirm has `tabs`, render a tab strip (ARIA tablist/tab/tabpanel, roving tabIndex, Left/Right arrows) above `.question-card__body` and show only the selected tab's `MessageMarkdown` instead of the message. Key the card by `requestId`. Do not move focus when the card opens. Verify with the three new e2e tests.
- [x] 2.3 In `apps/desktop/src/styles/main.css` add the tab strip styles and `.question-card__body h1`-`h4` sizes (18/16/15px and 1em, semibold). Verify the formatting test passes, and the existing `question-cards.spec.ts` and `long-dialogs.spec.ts` tests still pass.

## 3. Lifecycle plugin sends the change as tabs

- [x] 3.1 Add the tests "the approval tabs are the proposal, the specs under their capability and the design", "a change without a design has no Design tab", "a change without a proposal opens on its specs", "a blank proposal or design gets no tab" and "a long proposal is whole in its tab and cut in the summary" to `plugins/lifecycle/test/ask.test.ts`. Verify they fail before 3.2.
- [x] 3.2 Add `designTabs(changeDir)` to `plugins/lifecycle/src/ask.ts` as described in design.md. Verify with the five `check.mjs` commands from the design-gate spec, and confirm the existing ask.test.ts tests still pass.
- [x] 3.3 In `lifecycle.ts` `set_stage`, pass `{ signal, tabs: designTabs(dir) }` to `ctx.ui.confirm`, keeping `designSummary` as the message. Verify with `pnpm check` (the call compiles) and with the real surface check in 4.2.
- [x] 3.4 Add `plugins/lifecycle/test/lifecycle-approval.test.ts`, which runs the real extension's `set_stage` from design to build with a stubbed `openspec`, a passing gate model and a recording `confirm`. Verify with its `check.mjs` command from the design-gate spec, and that it fails when the tabs are not passed.

## 4. Real surface check

- [x] 4.1 Run `pnpm check` and confirm it passes.
- [ ] 4.2 In the running Electron app, move a task with a real change (for example this one) from design to build. Confirm that the card opens on Proposal, Specs shows each capability under its heading with formatted WHEN/THEN lines and code, Design appears only when design.md exists, no raw `#` or `**` is visible, and Confirm approves the design. Take a screenshot for the PR.
