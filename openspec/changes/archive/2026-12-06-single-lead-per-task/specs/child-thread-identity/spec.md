# child-thread-identity Specification

## Purpose

Lets extensions running in a thread know whether pi-gui started that thread for a parent thread, so the task lifecycle can tell a task's lead (a thread with no parent) from its workers.

## ADDED Requirements

### Requirement: Extensions are told a thread's parent

While the `pi-gui-lifecycle` built-in is enabled, pi-gui SHALL pass the extension flag `pi-gui-parent-session`, set to the parent's session id, to every session it lists as a child thread, when it is created and whenever it is opened again. Other sessions, and all sessions while the built-in is disabled, SHALL NOT get it. Other extension flags SHALL be unchanged.

#### Scenario: A created child gets the flag

- **WHEN** a parent thread calls `create_child_thread` while `pi-gui-lifecycle` is enabled
- **THEN** the child session is created with the extension flag `pi-gui-parent-session` set to the parent's session id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/child-parent-flag.spec.ts -g "a created child thread gets the parent session flag"`

#### Scenario: Reopened sessions get the flag only as children

- **WHEN** extension flags are computed for reopening a session listed as a child that also has a saved flag, a session not listed as a child, and a listed child while `pi-gui-lifecycle` is disabled
- **THEN** the first gets `pi-gui-parent-session` set to its parent's session id plus its saved flag, and the other two get no `pi-gui-parent-session`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/child-parent-flag.spec.ts -g "reopened sessions get the parent flag only when they are children and the lifecycle is on"`

#### Scenario: A child's extensions see the parent in the running app

- **WHEN** in the running desktop app a parent thread starts a child with `create_child_thread`, the app is restarted, and the child receives another message
- **THEN** an extension in the child that registers `pi-gui-parent-session` reads the parent's session id on both runs, and the same extension in the parent reads no value
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/child-parent-flag.spec.ts -g "a child thread reads its parent session id, also after a restart"`
