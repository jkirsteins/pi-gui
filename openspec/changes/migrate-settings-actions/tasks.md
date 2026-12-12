# Tasks

Read `design.md` first. It names the keys, labels, placements and test rules. Run `pnpm install` once in the worktree before the first check. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Title each test exactly as the `-g` text of its scenario's "Verified by" line. Unit commands are `pnpm exec playwright test -c apps/desktop/playwright.config.ts <file> -g "<name>"`. Core commands build first through `test:e2e:runner`.

## 1. Static check

- [x] 1.1 Write `apps/desktop/tests/unit/settings-actions-use-helper.spec.ts` with "settings screens call main only through the action helper" (design Decision 9). Run it and verify it fails today and lists the unmigrated calls.

## 2. Keys and shared feedback

- [x] 2.1 Add the keys of design Decision 3 to `apps/desktop/src/app/actions/action-keys.ts`, in their own block at the end. Add `actionStatuses` to `SettingsRow` and `ProviderRow` in `settings-utils.tsx`, and `disabled` to `SettingsSelect` and `SettingsSegmented` in `settings-controls.tsx` (Decision 4). Verify `pnpm --dir apps/desktop typecheck` passes.

## 3. Appearance (optimistic)

- [x] 3.1 Create `apps/desktop/tests/core/responsive-settings-actions.spec.ts` with its launch and hold helpers (Decision 10) and write "a theme change shows at once and a failure restores the old theme". Move `setThemeMode`, `setThemePresetId` and `setEnableTransparency` in `secondary-surfaces.tsx` to `runStateAction` with the patches of Decision 2, and render their feedback in `settings-appearance-section.tsx` (Decision 4). Verify the scenario's command passes.

## 4. General, notifications and models

- [x] 4.1 Write "a model scope change shows progress, runs once and keeps the saved value on failure". Move `setModelSettingsScopeMode`, `setEnableSkillCommands` and `setIntegratedTerminalShell` to `runStateAction` and render their feedback in `settings-general-section.tsx`, with the shell draft reset on failure (Decision 4). Verify the scenario's command passes.
- [x] 4.2 Move `setNotificationPreferences` (optimistic, Decision 2), `requestNotificationPermission` and `openSystemNotificationSettings` (`runAction`) and render their feedback in `settings-notifications-section.tsx`; remove `notificationPermissionPending` from `secondary-surfaces.tsx` and `settings-view.tsx`. Move `setDefaultModel`, `setDefaultThinkingLevel` and `setScopedModelPatterns` and render their feedback in `settings-models-section.tsx` (Decisions 4 and 7). Verify `pnpm --dir apps/desktop typecheck` and the core specs `settings-general`, `notification-settings`, `model-scope-toggle` and `enabled-model-globs` pass.

## 5. Providers and custom endpoints

- [x] 5.0 Move the Claude Code "Check again" click path in `use-claude-code-status.ts` to `runAction` and render its feedback on the `claude-code-notice` row in `settings-providers-section.tsx` (Decisions 4 and 5a). Leave the mount read and the sidebar unchanged. Verify `pnpm --dir apps/desktop typecheck` and the core spec `claude-code-check` pass.
- [x] 5.1 Write "detecting endpoint models shows progress, runs once and shows its error in the dialog". Move the probe to `runAction` (Decision 6), and move `loginProvider`, `logoutProvider`, `setProviderApiKey`, the API key removal, `setCustomProvider` and `deleteCustomProvider` to `runStateAction`. Change the handler types and the dialogs and rows in `settings-providers-section.tsx`, `settings-custom-endpoints-section.tsx`, `settings-utils.tsx` and `settings-view.tsx` as Decisions 4 and 5 say. Verify the scenario's command and the core specs `provider-settings` and `custom-endpoints` pass.

## 6. MCP

- [x] 6.1 Move the `mcpActions` in `secondary-surfaces.tsx` to `runStateAction` and the Sign in, Cancel and Sign out buttons in `settings-mcp-section.tsx` to `runAction`. Replace the shared `pending` flag and action errors with per-row feedback, keep the re-read after each action (Decision 4), and change `McpSettingsActions` as Decision 5 says. Split `useMcpStatus` into the helper `checkAgain` and the direct `refreshAfterChange`, call `refreshAfterChange()` after server changes, and render the "Check again" feedback on its row (Decisions 4 and 5a). Leave the focus and mount refreshes and the sidebar unchanged. Verify the core specs `mcp-settings`, `mcp-sign-in`, `bundled-mcp-servers` and `shared-mcp-servers` pass (`mcp-sign-in` also covers the sidebar badge).

## 7. Skills and Extensions

- [x] 7.1 Write "a skill switch shows progress on its own row and a failure shows under that row". Move `setSkillEnabled`, `setExtensionEnabled`, `openSkillInFinder`, `openExtensionInFinder` and the page Refresh (`refreshRuntime`) to the helper, and render their feedback in `resource-list.tsx`, `resource-detail.tsx`, `skills-view.tsx`, `extensions-view.tsx` and `customize-page.tsx` (Decision 4). Verify the scenario's command and the core specs `skills-settings`, `extensions` and `claude-code-check` pass.

## 8. Clean up and integration

- [x] 8.1 Remove `setSnapshot` and the `updateSnapshot` import from `SecondarySurfaces` and stop passing `setSnapshot` from `App.tsx` (Decision 1). Verify task 1.1's test now passes.
- [x] 8.2 Run every "Verified by" command of this change, including the regression scenario, `openspec validate migrate-settings-actions --strict` and `pnpm check`. Verify they all pass.
- [x] 8.3 Run `responsive-settings-actions.spec.ts` once with `PI_APP_TEST_MODE=foreground` on the visible Electron window, verify it passes, and save screenshots of a settings row indicator and an inline alert for the pull request.
- [x] 8.4 Review the diff for unused code (old pending and error state, unused props), duplicate paths and abstractions the design does not name. Simplify, rerun the affected checks, commit and push.
