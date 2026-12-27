## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the file paths, names and commands. Use them as written.
- [ ] 0.3 Run tests with the `PI_*` variables of the pi-gui thread unset, for example `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_CLAUDE_EXECUTABLE -u PI_GUI_RUNTIME_CONFIG ...`, except the `Verified by` commands, which must pass as written.

## 1. Upgrade pi and the bridge (Decisions 1 and 2)

- [ ] 1.1 In `packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`, delete `PI_GUI_CLAUDE_EXECUTABLE` and `PI_GUI_PROCESS_ROLE` from `process.env` before `const bridge = bundledClaudeBridge();` (Decision 4).
- [ ] 1.2 In the same file, write "the bundled bridge offers Opus 5.6 and Sonnet 5.6 at the 5.5 context window" and "a turn on Opus 5.6 or Sonnet 5.6 asks claude for 1M context" from their scenarios in `specs/bundled-claude-bridge/spec.md`. Use the file's `setup`, `modelListBridgeModels`-style model list (filter `claude-bridge` and `anthropic`), `bridgeModels`-style `getAllModels("claude-bridge")` with `contextWindow`, `standIn`, `withPath` and `readLog`. For the turn test, run one turn per model like `runTurn` with `initialModel: { provider: "claude-bridge", modelId }`. See both fail on pi 1.8.
- [ ] 1.3 Bump the four pi lines to `^1.12.0` and the bridge to `0.13.4` (Decision 1 and 2). Port the patch as Decision 2 says, register `patches/pi-claude-bridge@0.13.4.patch` in `pnpm-workspace.yaml`, delete `patches/pi-claude-bridge@0.13.2.patch`, and run `pnpm install`. Check that `node_modules/pi-claude-bridge/src/cc-child.ts` contains `PI_GUI_CLAUDE_EXECUTABLE` and `node_modules/pi-claude-bridge/src/served-tools.ts` exists.
- [ ] 1.4 Strip pi's `<model>` section in the two tests of Decision 3. Run `pnpm build:shared && pnpm --filter @pi-gui/pi-sdk-driver test`: all pass. Run both `Verified by` commands of 1.2.

## 2. Role table (Decision 5)

- [ ] 2.1 Change `plugins/lifecycle/roles.json`. Update the expected models in `roles.test.ts`, `lifecycle-lead-model.test.ts` and `lifecycle-model-fallback.test.ts` to the 5.6 ids. Add to "a reviewer whose OpenAI model is unknown runs on Opus and says so" the asserts Decision 5 lists. Run each `Verified by` command in `specs/role-models/spec.md` and `pnpm --dir plugins/lifecycle test`.

## 3. Desktop picker (Decision 6)

- [ ] 3.1 Add the `test:core:claude-bridge-models` script to `apps/desktop/package.json`, next to the other `test:core:*` scripts. Write `apps/desktop/tests/core/claude-bridge-models.spec.ts` with the code in Decision 6. Run `pnpm --filter @pi-gui/desktop run test:core:claude-bridge-models`.

## 4. Close

- [ ] 4.1 Run `pnpm check`. Fix what this change broke.
- [ ] 4.2 Run `grep -rn "claude-opus-5-5\|claude-sonnet-5-5" plugins/lifecycle/roles.json packages/*/src apps/desktop/src`: no match.
