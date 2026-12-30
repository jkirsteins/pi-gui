## Why

Backlog task TASK-473.33. The shared desktop test setup puts threads on `openai/gpt-5`. Pi 1.12 no longer lists that model. The app then says "Selected model unavailable" and keeps Send disabled, so many core tests fail on `jk` before they reach the thing they test. These tests guard the composer send rules that TASK-473.6 and TASK-473.7 change next.

The user also wants a lean, high-quality test code base. Five of the send tests repeat what other tests already check.

## What Changes

- The shared setup defines the GPT-5 model it names, so a test does not depend on pi's current model list.
- `sidebar-model-mark` "a child thread's mark follows a model change" brings its own model list and needs GPT-5. It now defines GPT-5 in that list.
- Five redundant send tests are removed. What only they checked moves into tests that stay:
  - "a held send shows progress and a second send runs nothing" also tries a typed `/tree` command and the slash menu.
  - "an older failed send and a newer rejected send" also checks the error text without Electron's prefix, and the Dismiss button.
- The `composer-send` spec no longer names the removed tests.

App behaviour does not change.

Not in this change: app code, CI workflows, packaged-app tests, and core tests that fail for another cause.

## Capabilities

### New Capabilities

- `desktop-test-model`: the model that the shared desktop test setup gives a test's threads.

### Modified Capabilities

- `composer-send`: the scenario of a held send also covers commands. The rejected-send scenario points at a test that stays. The retyped-text scenario is replaced by one that a Rust test checks. The rules stay the same.

## Impact

- `apps/desktop/tests/helpers/electron-app.ts`
- `apps/desktop/tests/core/composer-responsive-actions.spec.ts`
- `apps/desktop/tests/core/stop-running-prompt.spec.ts`
- `apps/desktop/tests/core/sidebar-model-mark.spec.ts`
- Pull request #311 (TASK-473.22) is merged and part of this branch. Its own `seedGpt5Model` calls stay valid.
