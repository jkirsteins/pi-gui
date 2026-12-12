## Why

The Settings, Skills and Extensions screens still call Electron's main process directly, mostly through `updateSnapshot`. When main is slow, a click shows nothing, a second click sends a second request, and a failure is only logged to the console or shown far from the control with Electron's "Error invoking remote method" prefix. TASK-204.2 built a shared action helper that fixes this for the sidebar. Backlog task TASK-204.7 (subtask of the epic TASK-281) moves the settings screens to the same helper. TASK-204.9 will then add a check that nothing bypasses the helper. The epic workflow agent (not the user directly) set the goal that these screens have no direct user-action calls to main left for TASK-204.9.

## What Changes

- Every user action on the Settings, Skills and Extensions screens that calls main goes through the shared helper (`runStateAction` or `runAction`): every action in `apps/desktop/src/app/secondary-surfaces.tsx`, the MCP Sign in, Cancel sign-in and Sign out buttons in `settings-mcp-section.tsx`, the custom endpoint "Detect models" button in `settings-custom-endpoints-section.tsx`, the MCP "Check again" button (its click path in `use-mcp-status.ts`) and the Claude Code "Check again" button on the Providers page (`use-claude-code-status.ts`).
- Each action marks its control or row busy at once, shows a pending indicator after 150 ms, disables its control while pending, sends one request only, and shows its error inline next to its own control with a Dismiss button and without Electron's prefix.
- Per-item actions (a skill, an extension, an MCP server, a provider, a custom endpoint) have per-item keys and show feedback on that item's row. The same action on another item still runs.
- Theme mode, color preset, window transparency and the notification preference switches change at once and go back with the inline error when main fails. All other settings keep main's value until main answers.
- Forms (provider API key, custom endpoint save, MCP add server) take their pending state and error from the helper, in the place they show their error today.
- One static unit test proves the five files call main only through the helper, except the named read-only loads and automatic MCP refreshes. One new core spec proves the feedback with main held or failing.

Out of scope:

- Read-only loads when a screen opens or the window gets focus: `getNotificationPermissionStatus`, `listMcpServers`, `listCustomProviders`, `getMcpStatus`, `getClaudeCodeStatus`, `getPupSkillsStatus`, and event subscriptions.
- Automatic MCP refreshes: on window focus, on folder shown, and the re-check after a server change. They stay direct calls.
- The sidebar's use of `useMcpStatus` and `useClaudeCodeStatus`: unchanged.
- The "Check again" button on a thread's MCP card (`mcp-card.tsx`), which belongs to the thread view.
- The extension view panel (`extension-view-panel.tsx`), which belongs to the thread view.
- The duplicate `lastError` banner, which belongs to TASK-204.9.
- Translated progress labels: labels are plain English, as in TASK-204.2.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `action-feedback`: adds requirements for the settings screens: they call main only through the helper, their actions give feedback on their control or item row, UI preferences apply at once and roll back, and the existing settings flows keep working.

## Impact

- Renderer: `apps/desktop/src/app/secondary-surfaces.tsx`, `apps/desktop/src/app/actions/action-keys.ts`, the settings sections under `apps/desktop/src/features/settings/` (`settings-utils.tsx`, `settings-controls.tsx`, `settings-view.tsx`, `settings-appearance-section.tsx`, `settings-general-section.tsx`, `settings-notifications-section.tsx`, `settings-models-section.tsx`, `settings-providers-section.tsx`, `settings-custom-endpoints-section.tsx`, `settings-mcp-section.tsx`), the hooks `apps/desktop/src/features/mcp/use-mcp-status.ts` and `apps/desktop/src/features/claude-code/use-claude-code-status.ts`, and the Skills and Extensions pages under `apps/desktop/src/features/extensions/` (`customize-page.tsx`, `skills-view.tsx`, `extensions-view.tsx`, `resource-list.tsx`, `resource-detail.tsx`). `App.tsx` stops passing `setSnapshot` to `SecondarySurfaces`.
- Tests: new unit spec `apps/desktop/tests/unit/settings-actions-use-helper.spec.ts` and new core spec `apps/desktop/tests/core/responsive-settings-actions.spec.ts`.
- No change to Electron main, preload, contracts, the action helper itself, or `packages/`.
