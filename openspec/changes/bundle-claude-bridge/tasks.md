# Tasks

## 1. Bridge dependency, patch and loading

- [ ] 1.1 Add `pi-claude-bridge` at an exact version (0.13.2 unless a newer release is current) to `packages/pi-sdk-driver/package.json`, and `patches/pi-claude-bridge@<version>.patch` to `pnpm-workspace.yaml` `patchedDependencies`, making `bundledClaudeExecutable()` return `process.env.PI_GUI_CLAUDE_EXECUTABLE` first. Verify `pnpm install --frozen-lockfile` applies the patch.
- [ ] 1.2 Write `packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts` with the five driver tests named in the spec, using stand-in `claude` scripts and temporary agent dirs. Verify they fail before 1.3.
- [ ] 1.3 Implement D1 and D2: load the bridge by path in `SessionSupervisor` and `RuntimeSupervisor`, drop it when switched off or when another `pi-claude-bridge` package is loaded, and list it as the built-in "Claude bridge". Verify with the five driver commands from the spec and `pnpm --filter @pi-gui/pi-sdk-driver test`.

## 2. Desktop: executable, check, badge and notice

- [ ] 2.1 In the main process, find `claude` on the augmented `PATH` and set `PI_GUI_CLAUDE_EXECUTABLE`. Pass the built-in to the driver, following the test-mode rule in D6.
- [ ] 2.2 Write `apps/desktop/tests/core/claude-code-check.spec.ts` with the four tests named in the spec. Verify they fail before 2.3.
- [ ] 2.3 Implement D5: the check owner, IPC, sidebar badge, Settings > Providers notice with "Check again". Verify with the four e2e commands from the spec, and that `apps/desktop/tests/core/question-cards.spec.ts` and the MCP badge tests still pass.

## 3. Packaging

- [ ] 3.1 Exclude the Agent SDK platform packages in `apps/desktop/electron-builder.yml`, add `apps/desktop/tests/production/packaged-claude-bridge.spec.ts` and the `test:prod:packaged-claude-bridge` script. Verify with that command.

## 4. Checks

- [ ] 4.1 Run `pnpm lint`, `pnpm check:architecture`, `pnpm typecheck` and `pnpm test:baseline`, and confirm they pass.
- [ ] 4.2 In the dev app with a fresh profile and the real `claude`, pick a `claude-bridge` model and send one short prompt. Confirm a reply arrives and no badge shows. Attach a screenshot to the PR.
