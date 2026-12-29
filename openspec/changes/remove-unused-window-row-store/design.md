# Design

## Context

- `DesktopClient<R, C, V>` in `crates/pi-client-wasm/src/client.rs` has a field `transcript: Transcript<R>` and the functions `open_thread`, `rows`, `replace_record` and `apply_patch`. `ClientCore` in `src/lib.rs` exposes none of them to the window. Only `patch_tokens`, on a temporary client, and `tests/client_core.rs` use them.
- The window keeps its record in TypeScript. For a pushed patch, `applyTranscriptPatch` calls `patch_tokens` with the thread and row count of that record. Then the window calls `transcriptPayload` and `rememberTranscript`. `shownTranscript` picks the record to show for the selected thread.
- The core also keeps opaque handles of recent records (`records: ThreadCache<C>`). It never reads the rows in them. This stays.

## Decisions

### Decision 1: Remove the store, keep the shared fit check

- In `client.rs`, remove the field `transcript`, the four functions and the type parameter `R`. The type becomes `DesktopClient<C, V>`. Correct the first comment of the file, which names the row type.
- `patch_tokens` keeps its signature. It makes a local `Transcript<u32>` and calls `open`, `replace_all` and `splice` on it, then returns `rows()` when the splice fits. So the phone and the window still use the same fit check and splice.
- In `lib.rs`, the field type becomes `DesktopClient<JsValue, JsValue>`. In `tests/draft_open.rs`, the alias becomes `DesktopClient<(), ()>`.

Alternative: store the tokens in the core. Rejected by the user. After each patch the tokens are only 0..n, so the store adds a second row count that can disagree with the window's.

### Decision 2: The test adapter does what the window does

In `crates/pi-client-wasm/tests/client_core.rs`:

- `push_record` always calls `remember_transcript` and takes the record, as the window does. It has no thread check of its own. `shown_transcript` keeps the rows of another thread off the screen.
- `push_patch` gives `patch_tokens` the thread of the record held (`record_thread`), not the open thread. The window does this too. The step that wrote the tokens back goes away.
- `jump_button` makes its content marker from `shown_rows()`, not from `record`. The window makes its marker from the shown rows, and the record can now belong to another thread.
- The two `open_thread` calls go away.

The suite's tests, names and cases do not change.

### Decision 3: The owner guard keeps the store out

In `scripts/check-client-core-owner.mjs`, the `transcript` area reads the fields of `struct DesktopClient` with the existing `structFields`. It reports each field whose type matches `/\bTranscript\b/`, and it reports a missing struct. The message names the file and the field and says that the window keeps its own rows.

In `scripts/check-client-core-owner.test.mjs`:

- `areaTree` also copies `crates/pi-client-wasm/src/client.rs`. Without it, the existing transcript tests fail on a missing file.
- The new test `a transcript store in the window's client fails` runs the area on an unchanged copy, which passes. Then it adds the field `held: Transcript<u32>` and expects one error that names the file and `held`.

The guard checks the type and not the field name, so a renamed field is found too.

### Decision 4: Remove the unused resend effect and getter

The user added this to the scope.

- In `client.rs`, remove the variant `DesktopEffect::ResendTranscript` and the function `DesktopClient::resend_requested()`.
- In `apps/desktop/contracts/client-core.ts`, remove the member `{ readonly kind: "resend-transcript" }` from the type `DesktopEffect`.
- The field `resend_requested` and the function `transcript_payload` stay as they are. The window asks for the whole transcript when `transcript_payload` answers `Resend`.

Nothing makes or reads the effect, and nothing calls the function. The scenario's check command ends with a source search for the three names. `git grep` exits 1 only when it finds nothing. It exits 0 on a match and more than 1 on an error. So `test $? -eq 1` fails on a match and on an error. The search skips ignored files, such as build output, and it does not read `openspec/`, so it does not match itself. The owner guard gets no rule for this.

## Review bar

- The checks prove: the fit check, the merged row order, the row objects that stay the same, the resend, which thread's rows show, that `DesktopClient` has no `Transcript` field, and that the unused effect, its type member and the getter are gone.
- They leave out: rendering in the real app, because the only change in the window's TypeScript is an unused type member. They also leave out a row list made from another type, such as a plain `Vec`, and whether the test adapter matches the window's TypeScript call by call.

## Spike results

The spike made the whole change in a clone of `jk` at `1cb40d46b`, which holds TASK-473.25. Decision 4 came after the first run. The last two rows ran before it. All other rows ran with it.

| Assumption | Command | Result |
| --- | --- | --- |
| The suite passes with the new adapter, with the same names on both surfaces | `node scripts/check-client-core-suite.mjs` | 17 suite tests pass on both |
| The other tests of the wasm crate pass | `cargo test -p pi-client-wasm` | all pass |
| The crate passes the lints, native and for wasm32 | `cargo clippy -p pi-client-wasm` with `--all-targets`, then with `--target wasm32-unknown-unknown`, both with `-D warnings` | no warnings |
| The crate builds for wasm32 | `node scripts/build-client-core.mjs` | builds |
| The window's transcript tests pass and unchanged rows stay the same objects | the Playwright command of the scenario | 18 pass |
| The phone transcript tests pass | `cargo test -p pi-remote-core --test mirror --test items` | 14 pass |
| The guard and its tests pass | `node scripts/check-client-core-owner.mjs` and its test file | pass, 23 tests |
| The desktop typechecks without the `resend-transcript` type | `pnpm --dir apps/desktop run typecheck` | passes |
| Nothing uses the effect or the getter | `git grep` for `ResendTranscript`, `resend-transcript` and `resend_requested(` | only the three definitions |
| The source search passes after the removal | the search at the end of the scenario's check, before and after the next tests | exits 0 both times |
| The search fails when one piece is back | the search with the effect, the type member or the getter put back, one at a time | exits 1 each time and names the line |
| The search also reads new files that git does not track | the search with `resend-transcript` in a new file under `apps/desktop/src` | exits 1 and names the file |
| The search fails when it cannot run | the search with a broken `GIT_DIR` | exits 1 |
| The guard finds the store of today | the guard with the old `client.rs` | fails and names the field `transcript` |
| The adapter tests the window's own thread filter | the suite with the filter in `shown_transcript` broken | 4 suite tests fail, one of them `suite_transcript_rows_for_another_thread_are_dropped` |

## Risks

- TASK-473.26 is being built and adds to the same test adapter, guard and guard test. The edits here are small, so a merge conflict is small.

## Review fix round 1

- R1.1 Accepted under rule 3: the owner guard misses a `Transcript` field with a raw name, such as `r#type`.
  - First the test. In `scripts/check-client-core-owner.test.mjs`, change the test `a transcript store in the window's client fails`. Keep its first two lines. Put the rest in a loop: `for (const [field, name] of [["held", "held"], ["r#type", "type"]])`. In the loop, insert the text `${field}: Transcript<u32>,` as the first field of `DesktopClient`. Expect one error that includes `WINDOW_CLIENT` and `field ${name};`. Run the file. The test fails on `r#type`, because the guard finds no error.
  - Then the fix. In `structFields` in `scripts/check-client-core-owner.mjs`, put `(?:r#)?` in the field regex, directly before `(\w+)`. The regex becomes `/^(?:pub(?:\([^)]*\))?\s+)?(?:r#)?(\w+)\s*:\s*([\s\S]+)$/`. Change nothing else.
  - `rustFieldErrors` also uses `structFields`, for `Mirror` and `Model`. Those rules now see raw field names too, without the `r#`. No crate has a raw field name today, so their results do not change.
  - Run `node --test scripts/check-client-core-owner.test.mjs` and `node scripts/check-client-core-owner.mjs`. Both pass.
- R1.2 Accepted under rule 3: the source search misses the getter when its name is written `r#resend_requested`.
  - The designer already changed the search in the scenario's `Verified by` line from `fn resend_requested` to `fn (r#)?resend_requested`. Commit that edit of `specs/shared-client-core/spec.md` and this section with R1.1. Change no product code.
  - Prove it: add `pub fn r#resend_requested() {}` at the end of `crates/pi-client-wasm/src/client.rs` and run the search from the `Verified by` line. It exits 1. Remove the line and run it again. It exits 0.
- R1.3 Run the full `Verified by` command of the scenario and `pnpm format:check`. Commit and push.

Tried in a scratch clone of the pull request head `e0cebe386`:

| Case | Before the fix | After the fix |
| --- | --- | --- |
| The guard with `r#type: Transcript<u32>` in `DesktopClient` | exits 0 | exits 1 and names the field `type` |
| The guard's test file with the new test case | 1 of 23 tests fails | 23 pass |
| The guard, all areas, on the real sources | passes | passes |
| The search with `pub fn r#resend_requested() {}` in `client.rs` | exits 0 | exits 1 and names the line |
| The search with `pub fn resend_requested() {}` in `client.rs` | exits 1 | exits 1 |
| The search on the real sources | exits 0 | exits 0 |
