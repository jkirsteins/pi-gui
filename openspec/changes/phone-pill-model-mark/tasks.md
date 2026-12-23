## 1. Protocol: the pill carries an optional provider

- [x] 1.1 In `crates/pi-remote-protocol/tests/generated.rs`, extend `thread_summaries_carry_task_fields_and_read_without_them` as its scenario says: give the "Designer" pill `provider: Some("claude-bridge".into())`, and assert the "Lead" pill's JSON has no `provider` key. Confirm it fails to compile or fails before 1.2.
- [x] 1.2 In `crates/pi-remote-protocol/src/envelope.rs`, add to `TaskThread` the field `pub provider: Option<String>` with a doc comment and `#[serde(default, skip_serializing_if = "Option::is_none")]`. Add `provider: None` to every `TaskThread` literal in the workspace (`crates/pi-remote-core/src/demo.rs`, `crates/pi-remote-core/tests/`, `crates/pi-remote-protocol/tests/`).
- [x] 1.3 Regenerate the TypeScript and Swift types: `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.
- [x] 1.4 Run the scenario's `Verified by` command in `specs/remote-protocol/spec.md`, then `cargo test -p pi-remote-protocol`. Commit with this change folder and push.

## 2. Desktop projection: task pills carry their provider

- [x] 2.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, add the test "task pills carry their thread's provider" as its scenario says. Confirm it fails.
- [x] 2.2 In `apps/desktop/electron/remote/phone-projection.ts`, make `ownPill` add `provider` when `entry?.session.config?.provider ?? entry?.session.modelProvider` is defined. Leave the workflow subtask-lead pills in `workflowFields` without it.
- [x] 2.3 Run the scenario's `Verified by` command in `specs/desktop-remote-api/spec.md`, then `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts`. Commit and push.

## 3. Core: pills carry a model mark

- [x] 3.1 In `crates/pi-remote-core/tests/task_threads.rs`, add `worker_and_helper_pills_get_the_model_mark_of_their_provider` as its scenario says. Confirm it fails.
- [x] 3.2 In `crates/pi-remote-core/src/view.rs`, add `pub enum ModelMarkView { Claude, Openai, Generic }` (derive `Facet, Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq`, `#[repr(C)]`, doc comments) and the field `pub model_mark: Option<ModelMarkView>` on `PillView`.
- [x] 3.3 In `crates/pi-remote-core/src/mirror.rs`, add `fn model_mark(provider: Option<&str>) -> Option<ModelMarkView>` with the map in design.md. In `pills_view`, set `model_mark` to `model_mark(pill.provider.as_deref())` for pills from `lead.task_threads` whose id is not `lead.id`, and `None` for the lead's own pill, pills from `workflow_threads` and the "Workflow" pill.
- [x] 3.4 Run the scenario's `Verified by` command in `specs/remote-client-core/spec.md`, then `cargo test -p pi-remote-core --test task_threads`, then `pnpm check:rust`. Commit and push.

## 4. iOS: the pill row draws the mark

- [x] 4.1 In `crates/pi-remote-core/src/demo.rs`, give the `demo-5` "Lead" and `demo-6` "Designer" pills (in `demo-5`'s `task_threads`) `provider` "claude-bridge", the `demo-7` pill "openai-codex", and the `demo-10` pill (in `demo-9`'s `task_threads`) "openrouter". Leave every other pill without a provider.
- [x] 4.2 In `apps/ios/PiUITests/DemoTests+Pills.swift`, add `testWorkerPillsShowTheirModelMark` as its scenario says. `openWorkflowAndCheckPills` in `DemoTests.swift` is private; drop `private` to reuse it. Use `app.tapBack()` to go back, and swipe up until `thread-demo-9-title` is hittable, as `testLeadThatRunsAWorkflowShowsBothListsInOneRow` does. Confirm it fails.
- [x] 4.3 Add the image sets `ModelMarkClaude`, `ModelMarkOpenAI` and `ModelMarkGeneric` to `apps/ios/Pi/Assets.xcassets`, as design.md says.
- [x] 4.4 In `apps/ios/Pi/Views/TaskPillRow.swift` `pillButton`, add the placeholder and the trailing overlay as design.md says. The overlay draws `Image("ModelMarkClaude")`, `Image("ModelMarkOpenAI")` or `Image("ModelMarkGeneric")` resized to 12 by 12, with `.accessibilityLabel` "Claude model", "OpenAI model" or "Model", `.accessibilityIdentifier("pill-\(pill.id)-model-mark")` and `.allowsHitTesting(false)`. Draw nothing when `pill.modelMark` is nil.
- [x] 4.5 Run the scenario's `Verified by` command in `specs/ios-app/spec.md`. Then run, one at a time, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow`. Never run the whole PiUITests or DesktopE2ETests suite. Then run `node apps/ios/scripts/ios.mjs lint`. Commit and push.
