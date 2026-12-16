## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once (the worktree has no `node_modules`), then `pnpm build:shared`.
- [ ] 0.2 Read `design.md` first. It has the names, texts, file paths and the test diagram (Decision 7). Use them as written.
- [ ] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Shared block finder and the transcript error (Decisions 1 and 8)

- [ ] 1.1 Create `apps/desktop/contracts/mermaid-blocks.ts`: move `remarkMermaidFences` there from `apps/desktop/src/features/conversation/mermaid-fences.ts`, delete the old file, and update the imports in `message-markdown.tsx` and `apps/desktop/tests/unit/mermaid-fences.spec.ts`. Add `closedMermaidBlocks` and `mermaidErrorSummary` (Decision 1).
- [ ] 1.2 In `apps/desktop/tests/core/mermaid-diagrams.spec.ts`, change `invalid mermaid shows its source and a short error` to its scenario in `specs/transcript-diagrams/spec.md`: the first source is the Decision 7 diagram; read each error element's `innerText`, drop empty lines, and compare the lines exactly. See it fail.
- [ ] 1.3 Change `mermaid-block.tsx` and the CSS as in Decision 8. Run the scenario's `Verified by` command, then the whole `mermaid-diagrams.spec.ts` with the same runner, and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mermaid-fences.spec.ts`. Run `node scripts/check-renderer-boundary.mjs` and `node scripts/check-host-boundary.mjs`. Commit and push.

## 2. The worker check, validate_mermaid and the rule (Decisions 2, 5 and 6)

- [ ] 2.1 Write `apps/desktop/tests/unit/mermaid-check.spec.ts` with the test `validate_mermaid reports the broken block and passes the fixed one` from its scenario in `specs/mermaid-checks/spec.md`. It calls `createValidateMermaidTool().execute(...)` and compares the reply text. See it fail.
- [ ] 2.2 Write `apps/desktop/electron/runtime/mermaid-check.ts` (Decision 2) and `createValidateMermaidTool` (Decision 5), and register the tool in `createOrchestrationRuntimeExtension`. Run the 2.1 check.
- [ ] 2.3 Change `MERMAID_DIAGRAM_GUIDELINE` to the Decision 6 text. In `the system prompt tells the model to draw diagrams in mermaid`, add `expect(MERMAID_DIAGRAM_GUIDELINE).toContain("validate_mermaid")`. Run that scenario's `Verified by` command. Commit and push.

## 3. The lifecycle card tools (Decision 4)

- [ ] 3.1 In `plugins/lifecycle/test/support/harness.ts`, add the option `checkMermaid?: (markdown: string) => Promise<string | undefined>`, and build the lifecycle with `createLifecycle(<plugin root>, { checkMermaid })` instead of the default export, so tests without the option behave as before.
- [ ] 3.2 Write `plugins/lifecycle/test/mermaid-check.test.ts` with the test `every card text of the lifecycle tools is checked before a card shows` from its scenario. Use one harness per call, with the state that call needs (stage and task name). The fake check records each text it gets. Compare `state.json` bytes before and after, and check that `asked` and `selected` are empty. See it fail.
- [ ] 3.3 Add `checkMermaid` to `LifecycleOptions`, `mermaidRefusal`, and the four call sites (Decision 4). Pass the check through `lifecycleFactories`, `createLifecycleBuiltin` and `buildRuntimeBuiltins`. Run the 3.2 check, then `pnpm --dir plugins/lifecycle test` (it includes `bundle.test.ts`). Commit and push.

## 4. The card in the desktop app (Decision 9)

- [ ] 4.1 Write `apps/desktop/tests/core/mermaid-checks.spec.ts` with the test `a card with a broken diagram is refused and the fixed diagram shows on the card` from its scenario in `specs/mermaid-checks/spec.md`, set up as in Decision 9. Run its `Verified by` command. It must pass. Commit and push.

## 5. Finish

- [ ] 5.1 Run every `Verified by` command of this change, and the whole `apps/desktop/tests/core/mermaid-diagrams.spec.ts`. Run `pnpm format:check`, `pnpm lint`, `pnpm check:architecture`, `pnpm typecheck` and `pnpm test:desktop-unit`. Fix what fails, then commit and push.

## Review fix round 1

Both findings are on lines this pull request added (`mermaidRefusal` and its call sites), and both were reproduced with the real check (rule 1, a demonstrated defect). One fix covers both: the app's card check checks a field as the card shows it, and refuses a field that leaves any code fence open (design.md Decision 10, spikes 6 and 7). The plugin keeps passing the raw field, so the scenario "every card text of the lifecycle tools is checked before a card shows" stays as it is.

- [x] R1.1 (finding 1: the check sees the raw field, the card draws it trimmed; finding 2: a field's open fence is closed by text the card adds after it. Rule 1, demonstrated defects.) Do these steps in order.
  1. Test first. In `apps/desktop/tests/unit/mermaid-check.spec.ts`, add the test `card fields are checked as the card shows them and an open code fence is refused` from its scenario in `specs/mermaid-checks/spec.md`. Load the plugin's test harness with jiti, as the file already loads ESM packages: `harness` and `goodPlan` from `plugins/lifecycle/test/support/harness.ts`, `saveApprovedPlan` from `plugins/lifecycle/src/amend.ts`, and `planPath` from `plugins/lifecycle/src/state.ts`. Pass `checkMermaid: checkCardMarkdown` (step 3) to each harness. Use one harness per call:
     - (a) state `{ stage: "build", taskName: "T" }`; `ask_user` with `question: "Is this the flow?"`, `options: ["Yes", "No"]`, and `context: "    ```mermaid\nflowchart TD\nA-->\n```"`.
     - (b) state `{ stage: "discuss", taskName: "T", backlogOffer: "declined" }`; `set_stage` with `stage: "design"`, `task_name: "T"`, `understanding: "\n" + <the context of (a)>`.
     - (c) state `{ stage: "review", kind: "plan", taskName: "T" }` and the harness option `plan: goodPlan()`; then call `saveApprovedPlan(h.root, goodPlan())` and write `goodPlan().replace("Run the unit suite.", "Run it twice.")` to `planPath(h.root)`; `amend_contract` with `reason: "The flow changes:\n\n```mermaid\nflowchart TD\nA-->"`.
     - (d) state `{ stage: "build", taskName: "T" }`; `set_stage` with `stage: "done"`, `outcome: "closed"`, the `reason` of (c), and `summary: "```"`.
     - For each: read `.pi-gui/bundled-plugins/lifecycle/state.json` under `h.root` before and after the call and expect equal text; expect `h.asked` and `h.selected` to be empty; expect the reply to start with `<tool> was refused` and to contain the texts the scenario names.
     - Set `test.setTimeout(120_000)`.
     - Why it fails before the fix: `checkCardMarkdown` does not exist. With today's `checkMermaidMarkdown` in its place, (a) and (b) see an indented code block (0 blocks) and show the card, and (c) and (d) see 0 closed blocks and show the card.
  2. In `apps/desktop/contracts/mermaid-blocks.ts`:
     - Add `declare module "mdast" { interface CodeData { fence?: "open" | "closed" } }`.
     - In `remarkMermaidFences`, add a second `WeakSet<Code>` named `fenced`. In the `codeFencedFenceSequence` exit, find the `code` node on the stack as today, then add it to `closed` when `this.data.flowCodeInside === true` and to `fenced` otherwise (the opening fence). In the tree pass, for every `code` node in `fenced`, set `node.data = { ...node.data, fence: closed.has(node) ? "closed" : "open" }`. Keep the `mermaid` `hProperties` marking exactly as it is. An indented code block gets no `fence`. `mdast-util-to-hast` ignores the new key, so the rendered HTML does not change.
     - Move the processor setup into a private `function parseMarkdown(markdown: string): Root` (`unified().use(remarkParse).use(remarkGfm).use(remarkMermaidFences)`, then `runSync(parse(...))`), and use it in `closedMermaidBlocks`.
     - Add `export function firstOpenFenceLine(markdown: string): number | undefined`. It walks the tree from `parseMarkdown` in document order and returns `position.start.line` of the first `code` node with `data.fence === "open"`, or `undefined`.
  3. In `apps/desktop/electron/runtime/mermaid-check.ts`, add `export async function checkCardMarkdown(markdown: string): Promise<string | undefined>`:
     - `shown = markdown.trim()`. `offset` = the number of `\n` characters in `markdown.slice(0, markdown.length - markdown.trimStart().length)`.
     - `open = firstOpenFenceLine(shown)`. When it is defined, the first part is `The code fence that starts on line ${open + offset} is not closed. Close every code fence: the card shows more text after this one.`
     - `{ problems } = await checkMermaidMarkdown(shown)`. When there are problems, the next part is `mermaidProblemsText(problems.map((problem) => ({ ...problem, line: problem.line + offset })))`.
     - Return the parts joined with a blank line (`"\n\n"`), or `undefined` when there are none.
  4. In `apps/desktop/electron/runtime/runtime-builtins.ts`, pass `checkCardMarkdown` itself as the lifecycle's check, in place of the inline function. Remove the imports that are no longer used.
  5. In `plugins/lifecycle/extensions/lifecycle.ts`, in `mermaidRefusal`, change the first sentence to `${tool} was refused: a Mermaid diagram does not parse, or a code fence is not closed. Nothing was shown to the user and nothing changed.` and the last to `Fix it and call ${tool} again.` Change nothing else in the plugin: it still passes each field's raw text.
  6. Run the new test's `Verified by` command, `validate_mermaid reports the broken block and passes the fixed one`, `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/mermaid-check.test.ts "every card text of the lifecycle tools is checked before a card shows"`, `pnpm --dir plugins/lifecycle test`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mermaid-fences.spec.ts`, the card e2e `a card with a broken diagram is refused and the fixed diagram shows on the card`, and the whole `apps/desktop/tests/core/mermaid-diagrams.spec.ts` with the e2e runner. Run `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture` and `pnpm format:check`.
  7. Commit the test, the code, and the designer's edits to `specs/mermaid-checks/spec.md`, `design.md` and this file together, then push.

No finding was refuted.

## Review fix round 2

The finding is on lines round 1 added (`checkCardMarkdown` and `firstOpenFenceLine`), and the reviewer's run reproduces it with the real check (rule 1, a demonstrated defect). The fix replaces the open-fence rule with one general test: the field leaves nothing open at its end (design.md Decision 10, spike 8). It also resolves the round 2 NOTE: a fence that its own blockquote or list item closes now passes.

- [x] R2.1 (finding: an HTML block of types 1 to 5 that a field leaves open hides a later field's fence on the card. Rule 1, demonstrated defect.) Do these steps in order.
  1. Test first. In `apps/desktop/tests/unit/mermaid-check.spec.ts`, rename the test `card fields are checked as the card shows them and an open code fence is refused` to `card fields are checked as the card shows them and a field that leaves a block open is refused`, and extend it to its scenario in `specs/mermaid-checks/spec.md`:
     - Keep (a) to (d) as they are.
     - (e): a new harness with state `{ stage: "build", taskName: "T" }`; `set_stage` with `stage: "done"`, `outcome: "closed"`, `reason: "Dropped.\n\n<!-- draft notes"`, `summary: "```\n-->\n```mermaid\nflowchart TD\nA-->\n```"`. Expect the reply to start with `set_stage was refused`, to contain `In reason:\nThe block that starts on line 3 is not closed`, and not to contain `In summary:`. Expect `h.asked` and `h.selected` to be empty and `state.json` unchanged, as for (a) to (d).
     - (f): a new harness with state `{ stage: "build", taskName: "T" }`; `ask_user` with `question: "Merge?"`, `options: ["Yes", "No"]`, `context: "> ```\n> npm test\n\nThen merge."`. Expect `h.selected` to have length 1 and the reply not to contain `was refused`.
     - Why it fails before the fix: today's `firstOpenFenceLine` sees no open fence in (e)'s two fields, so the Done card is shown and the stage becomes done. In (f) it marks the quoted fence open, so `ask_user` is refused and no card is shown.
  2. In `apps/desktop/contracts/mermaid-blocks.ts`, remove what round 1 added for open fences: the `fenced` `WeakSet`, the `fence` data marking in the tree pass, the `declare module "mdast"` block for `CodeData.fence`, and `firstOpenFenceLine`. `remarkMermaidFences` goes back to its body before round 1 (the `closed` set and the `mermaid` `hProperties` marking only). Keep `parseMarkdown`. Add:
     ```ts
     const END_OF_FIELD = "pi-gui-end-of-field-6c1f";

     /** The block a field leaves open at its end, found by what swallows a paragraph placed after it. */
     export function openBlockAtEnd(
       markdown: string,
     ): { readonly line: number; readonly codeFence: boolean } | undefined
     ```
     It parses `${markdown}\n\n${END_OF_FIELD}` with `parseMarkdown` and takes the root's last child. When that child is a `paragraph` with exactly one child, and that child is a `text` node whose `value` is `END_OF_FIELD`, it returns `undefined`. Otherwise it returns `{ line: last.position?.start.line ?? 1, codeFence: last.type === "code" }`.
  3. In `apps/desktop/electron/runtime/mermaid-check.ts`, in `checkCardMarkdown`, replace `firstOpenFenceLine(shown)` with `openBlockAtEnd(shown)`. When it is defined, the first part is:
     - for `codeFence: true`: `The code fence that starts on line ${open.line + offset} is not closed. Close every code fence: the card shows more text after this one.` (the text round 1 used);
     - otherwise: `The block that starts on line ${open.line + offset} is not closed (for example an HTML comment or a <pre> block). Close it: the card shows more text after this one.`
     Keep the trim, the offset and the parse part as they are.
  4. In `plugins/lifecycle/extensions/lifecycle.ts`, in `mermaidRefusal`, change the first sentence to `${tool} was refused: a Mermaid diagram does not parse, or a block such as a code fence is not closed. Nothing was shown to the user and nothing changed.` Change nothing else.
  5. Run the renamed test's `Verified by` command, `validate_mermaid reports the broken block and passes the fixed one`, `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/mermaid-check.test.ts "every card text of the lifecycle tools is checked before a card shows"`, `pnpm --dir plugins/lifecycle test`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/mermaid-fences.spec.ts`, the card e2e `a card with a broken diagram is refused and the fixed diagram shows on the card`, and the whole `apps/desktop/tests/core/mermaid-diagrams.spec.ts` with the e2e runner. Run `node /tmp/pi-gui-pr161-r2-html.cjs` and see `set_stage was refused`. Run `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture` and `pnpm format:check`.
  6. Commit the test, the code, and the designer's edits to `specs/mermaid-checks/spec.md`, `proposal.md`, `design.md` and this file together, then push.

No finding was refuted.
