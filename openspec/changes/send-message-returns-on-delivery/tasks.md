# Tasks

## 1. Tests first

- [ ] 1.1 Add a reply to `apps/desktop/tests/helpers/scripted-openai-server.ts` that never answers (the request stays pending until the server closes), and expose a pending-request count. Verified by its use in 1.3.
- [ ] 1.2 Add the package script `test:core:thread-message-delivery` to `apps/desktop/package.json`, following the existing `test:core:*` scripts and pointing at `apps/desktop/tests/core/thread-message-delivery.spec.ts`. Verified by `pnpm --filter @pi-gui/desktop run test:core:thread-message-delivery --list` listing the five tests.
- [ ] 1.3 Write `apps/desktop/tests/core/thread-message-delivery.spec.ts` with the five tests named in `specs/thread-messages/spec.md`. Confirm the idle-recipient tests and the failure test fail on the current code before changing it. Verified by running the script and recording which tests fail.

## 2. Return on delivery

- [ ] 2.1 Generalize the start acknowledgement in `launchInitialChildPrompt` (`apps/desktop/electron/orchestration/app-store-orchestration.ts`) so it can wrap any delivery, and keep `create_child_thread` on it. Verified by the existing `orchestration-runtime-tools.spec.ts` tests passing.
- [ ] 2.2 Use it in `sendMessageToThreadToolResult` for an idle recipient on the same-project and cross-project paths; a start failure returns `sendMessageToThreadErrorResult` with the failure text. Verified by every Verified-by command in `specs/thread-messages/spec.md` passing.
- [ ] 2.3 Run `apps/desktop/tests/core/cross-project-thread-messages.spec.ts` and `apps/desktop/tests/core/orchestration-runtime-tools.spec.ts` to confirm no regressions, plus `pnpm typecheck` and `pnpm lint` from the repo root. Verified by all passing.
