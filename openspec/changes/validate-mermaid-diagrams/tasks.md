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
