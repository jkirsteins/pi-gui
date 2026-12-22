## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, texts, steps and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`. The relay tests need it.
- [x] 0.4 Every new Rust test file starts with a `//!` doc line (the workspace denies missing docs) and passes `cargo clippy --workspace --all-targets --all-features --locked -- -D warnings`.

## 1. Protocol crate (Decisions 1 and 3)

- [x] 1.1 In `crates/pi-remote-protocol/tests/readme.rs`, write `readme_states_the_compatibility_policy_and_the_supported_range` as in Decision 1. See it fail.
- [x] 1.2 Edit `crates/pi-remote-protocol/README.md`: replace the "version 1 only" sentence and add the "Compatibility policy" section, word for word from Decision 1, and add the threat model link line of Decision 8 at the end of the "Threat model" section. Run the scenario's `Verified by` command and `readme_documents_the_protocol_and_threat_model`.
- [x] 1.3 In `crates/pi-remote-protocol/tests/versions.rs`, write `a_relay_cannot_change_the_version_ranges` as in Decision 3. Run its `Verified by` command.

## 2. Phone core: versions and paging (Decisions 2 and 4)

- [x] 2.1 Create `crates/pi-remote-core/tests/versions.rs` with `a_paired_phone_shows_update_needed_both_ways_and_recovers_by_itself` as in Decision 2. See it fail.
- [x] 2.2 Change the incompatible branch of `Model::on_reply` in `crates/pi-remote-core/src/connection.rs` as in Decision 2. Run the scenario's `Verified by` command and `node scripts/check-cargo-test.mjs pi-remote-core pairing ending_answers_stop_retrying` and `node scripts/check-cargo-test.mjs pi-remote-core screen screen_and_banner_follow_the_connection`.
- [x] 2.3 In `crates/pi-remote-core/tests/mirror.rs`, write `a_thread_of_5000_entries_loads_older_entries_page_by_page` as in Decision 4. Run its `Verified by` command.

## 3. Reconnect (Decision 5)

- [x] 3.1 Add `Shell::suspend` to `crates/pi-remote-core/tests/common/mod.rs` as in Decision 5.
- [x] 3.2 Create `crates/pi-remote-core/tests/reconnect.rs` with the helpers `online_with_t`, `advance_until` and `back_online` and the four tests of Decision 5. Run each.
- [x] 3.3 Add `reconnect_phone` and the three bridge tests of Decision 5 at the end of `crates/pi-remote-node/tests/bridge.rs`. Run each.
- [x] 3.4 Run the `Verified by` command of each of the five scenarios in `specs/remote-reconnect/spec.md`. If a test fails because of the core or the bridge, fix the code in this change, keep the scenario text, and say so in the pull request.

## 4. Relay load test (Decision 7)

- [x] 4.1 Create `apps/relay/test/load.test.mjs` as in Decision 7. Run its `Verified by` command.
- [x] 4.2 In `apps/relay/test/readme.test.mjs`, write "the readme records a load test run of 100 rooms" as in Decision 7. See it fail.
- [x] 4.3 Run `node apps/relay/test/load.test.mjs` from the repository root. Add the "Load test" section to `apps/relay/README.md` with the date, the machine, the command and the `RELAY_LOAD_OK` line of that run. Run the scenario's `Verified by` command and the existing readme test "the readme documents the protocol, the limits, App Attest, self-hosting and the live run".

## 5. Threat model (Decision 8)

- [x] 5.1 Create `crates/pi-remote-protocol/tests/threat_model.rs` with `check` and `the_threat_model_links_every_mitigation_to_an_existing_test` as in Decision 8. See it fail (no document yet).
- [x] 5.2 Write `docs/remote-threat-model.md` with the content of Decision 8. Run the scenario's `Verified by` command.

## 6. Finish

- [x] 6.1 Run `pnpm check:rust` and `pnpm --filter @pi-gui/relay test`.
- [x] 6.2 Run the `Verified by` command of every scenario in this change once more, and report each result.
