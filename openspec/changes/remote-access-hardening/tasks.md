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

## Review fix round 1

Every finding below is accepted. No scenario text and no `Verified by` command changes: each fix makes a check match what its scenario already says, or corrects the threat model document. Run each named `Verified by` command after its fix, and commit and push after each task.

- [x] R1.1 (Rule 3, `crates/pi-remote-core/tests/versions.rs`) The scenario says the view keeps the thread list, but the test checks only T's transcript. In `a_paired_phone_shows_update_needed_both_ways_and_recovers_by_itself`, right after `assert!(view.stale);`, add:

  ```rust
  assert_eq!(view.projects.len(), 1);
  assert_eq!(view.projects[0].id, "p");
  assert_eq!(view.projects[0].threads.len(), 1);
  assert_eq!(view.projects[0].threads[0].id, "t");
  assert_eq!(view.projects[0].threads[0].title, "T");
  ```

  Proof: in a scratch copy outside the worktree, make the view return an empty project list while the state is incompatible (the reviewer's mutation). The test must fail there and pass on the real code. Verify with `node scripts/check-cargo-test.mjs pi-remote-core versions a_paired_phone_shows_update_needed_both_ways_and_recovers_by_itself`.

- [x] R1.2 (Rule 3, `crates/pi-remote-core/tests/reconnect.rs`) The scenario says the core connects again after 500 ms and asks for an assertion with its saved key. The test jumps straight to 500 ms and does not check the key. In `after_a_relay_redeploy_the_phone_reconnects_and_asserts`:
  - Replace `shell.advance(500);` and the assertion right after it with:
    ```rust
    shell.advance(499);
    assert_eq!(shell.log.connects.len(), connects, "no connect before 500 ms");
    shell.advance(1);
    assert_eq!(shell.log.connects.len(), connects + 1);
    ```
  - Replace the `matches!` check of `shell.log.attests[1]` with:
    ```rust
    let AttestOperation::Assert { key, .. } = &shell.log.attests[1] else {
        panic!("the core asked for no assertion");
    };
    assert_eq!(key, &vec![7u8; 32], "the assertion uses the saved key");
    ```
    `vec![7; 32]` is the key from `attested()`, which the core saved as its relay key at pairing.
    Proof: in a scratch copy, fire the retry 1 ms early and change the key bytes passed to `AttestOperation::Assert`. Each mutation must fail the test. Verify with `node scripts/check-cargo-test.mjs pi-remote-core reconnect after_a_relay_redeploy_the_phone_reconnects_and_asserts`.

- [x] R1.3 (Rule 3, `crates/pi-remote-protocol/tests/readme.rs`) The scenario asks for a link target in the "Threat model" section. The check searches the raw text, so a fenced code example passes. Add this function and use it in `check_policy` in place of the raw `find` block (from `let start = readme.find("## Threat model")` to the `no threat model link` error):

  ```rust
  /// Whether a rendered Markdown link under the level-2 "Threat model" heading points at the threat model document.
  fn links_threat_model(readme: &str) -> bool {
      let mut heading: Option<(HeadingLevel, String)> = None;
      let mut h2 = String::new();
      for event in Parser::new(readme) {
          match event {
              Event::Start(Tag::Heading { level, .. }) => heading = Some((level, String::new())),
              Event::End(TagEnd::Heading(_)) => {
                  if let Some((HeadingLevel::H2, title)) = heading.take() {
                      h2 = title;
                  }
              }
              Event::Text(text) | Event::Code(text) => {
                  if let Some((_, title)) = heading.as_mut() {
                      title.push_str(&text);
                  }
              }
              Event::Start(Tag::Link { dest_url, .. }) => {
                  if h2 == "Threat model" && dest_url.as_ref() == "../../docs/remote-threat-model.md" {
                      return true;
                  }
              }
              _ => {}
          }
      }
      false
  }
  ```

  When it returns false, `check_policy` returns `Err("no threat model link".into())`. In `readme_states_the_compatibility_policy_and_the_supported_range`, add one more copy that must be `Err`: the README with its link line fenced. Build it with `const LINK_LINE: &str = "The full threat model, with the test behind each mitigation, is in [docs/remote-threat-model.md](../../docs/remote-threat-model.md).";` and `readme.replace(LINK_LINE, &format!("```markdown\n{LINK_LINE}\n```"))`. First assert that `readme.contains(LINK_LINE)`, so the copy really changes something. The fenced copy fails before this fix: the raw search finds the target inside the fence. Verify with `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_states_the_compatibility_policy_and_the_supported_range`.

- [x] R1.4 (Rule 3, `crates/pi-remote-protocol/tests/threat_model.rs`) Two gaps. (a) A `fn name(` text in a comment counts as a test. (b) References outside "Mitigations" are not checked, but the scenario says every reference in the document is checked. Changes:
  - Split `test_exists` into reading the file and a pure function `fn defines_test(text: &str, path: &str, name: &str) -> Result<(), String>`. `test_exists` keeps the "not a readable file" error and calls `defines_test`.
  - In `defines_test`, for `.rs`: split `text` into lines. A test exists when some line `i` has `line.trim_start().starts_with(&format!("fn {name}("))`, and the lines above it, walked upwards from `i - 1` and stopping at the first line that starts with `}` (the end of the item before) or at the start of the file, include one whose `trim()` is exactly `#[test]`. This accepts attributes in any order, multi-line `#[allow(...)]` and doc comments. It rejects comments and helper functions.
  - For `.mjs`: an occurrence of `"<name>"` counts only when the text before it, with trailing whitespace trimmed, ends with `test(` and that `test(` starts its line (the text before it is empty or ends with `\n`). Other extensions stay an error.
  - In `check`, collect references from every line outside a fence: call `refs.extend(references(line))` for each non-fenced line, before the heading and list branches. The Mitigations branch keeps its rule that an item needs at least one reference, but no longer extends `refs` itself.
  - Add to the test: `defines_test` is `Err` for `"// fn gone() {}\nfn other() {}\n"` with name `gone`; `Ok` for `"#[test]\nfn here() {}\n"`; `Ok` for `"#[test]\n#[allow(\n    clippy::too_many_lines,\n    reason = \"r\"\n)]\nfn here() {}\n"`; `Err` for `"fn helper() {}\n"` with name `helper`; `Err` for `"// test(\"gone\", () => {});\n"` with path `x.mjs`; `Ok` for `"test(\n  \"here\",\n  async () => {},\n);\n"` with path `x.mjs`. Use path `x.rs` for the Rust cases. And `check` is `Err` for the document with the line ``- A residual risk. Test: `crates/no-such-file.rs` `no_such_test` `` inserted right after the first `### Residual risks` line and a blank line.
  - Before the fix, the comment case and the residual-risk copy both pass the check, which is what the reviewer showed. Verify with `node scripts/check-cargo-test.mjs pi-remote-protocol threat_model the_threat_model_links_every_mitigation_to_an_existing_test`.

- [x] R1.5 (Rule 3, `apps/relay/test/readme.test.mjs`) The scenario asks for the command `node apps/relay/test/load.test.mjs` in a code block. The check accepts any block that contains the text, for example `echo node apps/relay/test/load.test.mjs`. Move the body of "the readme records a load test run of 100 rooms" into `function loadRecordProblem(readme)`. It returns an error text, or `null` when the record is fine. Find the command block with `blocks.findIndex((block) => block.split("\n").some((line) => line.trim() === "node apps/relay/test/load.test.mjs"))`. The test asserts `loadRecordProblem(read("README.md")) === null`, and that it is not `null` for `readme.replace("\nnode apps/relay/test/load.test.mjs\n", "\necho node apps/relay/test/load.test.mjs\n")`. Assert first that this copy differs from the README. Before the fix the `echo` copy is accepted. Verify with `node plugins/lifecycle/bin/check.mjs apps/relay/test/readme.test.mjs "the readme records a load test run of 100 rooms"`.

- [x] R1.6 (Rule 2, `apps/relay/test/load.test.mjs`) When one pairing rejects, `Promise.all` rejects at once and `finally` stops the pings. Pairings still in flight can then call `startPings`, and the interval keeps the process alive, so a failed run hangs CI. Fix:
  - Add `const clients = [];` next to `stops`.
  - Pair with `const pairings = await Promise.allSettled(Array.from({ length: ROOMS }, async (_, n) => { ... }));`. Inside, right after `connectDesktop` resolves, run `clients.push(desktop); stops.push(startPings(desktop));`. Right after `connectPhone` resolves, run `clients.push(phone); stops.push(startPings(phone));`. After the `await`, add `const failed = pairings.find((p) => p.status === "rejected"); if (failed) throw failed.reason;`.
  - In `finally`, replace the loop over `rooms` with `for (const client of clients) client.close();`. Keep `for (const stop of stops) stop();` before it and `await relay.stop();` after it.
  - Why this works: `allSettled` waits until every pairing callback has ended. So every `startPings` call has happened before `finally` runs, and `finally` stops all of them. Every await in a pairing has a timeout (`nextJson` 5 s by default, `ready` ends on open or error), so `allSettled` always ends.
  - Proof, not committed: copy the test to `apps/relay/test/load-fail.scratch.mjs` and add `if (n === 50) throw new Error("injected");` right after the desktop's `startPings` line. Run `perl -e 'alarm 120; exec @ARGV' node apps/relay/test/load-fail.scratch.mjs; echo "exit $?"`. It must end with a test failure (`exit 1`), not `exit 142` (killed by the alarm). Make the same copy from the version before this fix, run it the same way, and report its exit code. Delete both scratch files. Then verify with `node plugins/lifecycle/bin/check.mjs apps/relay/test/load.test.mjs "100 rooms in parallel keep their frames apart and the frame size and rate limits hold"`.

- [x] R1.7 (Rule 4, `docs/remote-threat-model.md`) Two claims are false since sealed notices were added. A sealed push also carries `sealed`, and the phone's notification extension (`apps/ios/PiNotifications/NoticeOpener.swift`) replaces the generic text with the opened title and body, so a locked phone can show thread content. A threat model that says otherwise misleads about exposure. Changes:
  - Relay operator, Mitigations: replace the item "A push carries fixed text and the thread id only, ..." with two items:
    - `- A push that the relay sends to APNs has fixed visible text, the thread id and, when the desktop sealed one, a notice sealed to the phone's key. The relay stores and logs no token, thread or notice. Test: `apps/relay/test/push.test.mjs` `a desktop push reaches apns as a signed request with generic text and nothing is stored or logged`.`
    - `- The relay sees a notice only sealed: the desktop seals the title and body to the phone's key, the push text holds neither in plain text, and the phone's key opens it. Test: `crates/pi-remote-node/tests/bridge.rs` `a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it`.`
  - Stolen phone, Mitigations: remove the item "A locked phone shows no thread content in a notification. ...".
  - Stolen phone, Residual risks: add `- A notification can show a thread's title and question on the lock screen. The notification extension opens the sealed notice with the stored pairing and replaces the generic text. What a locked phone shows follows the iOS notification preview setting. When the notice does not open, the notification shows only the generic text. No automated test checks what the lock screen shows.`
  - Verify with `node scripts/check-cargo-test.mjs pi-remote-protocol threat_model the_threat_model_links_every_mitigation_to_an_existing_test`.

Not in this round: the review NOTE about literal ranges in the specs (1 to 4, 5 to 5). The lead files it as a backlog task.

## Review fix round 2

Both findings are accepted. No scenario text and no `Verified by` command changes. Both fixes replace text matching with a real parser or the real list of registered tests, so the same kind of mutation cannot pass again. Commit and push after each task.

- [x] R2.1 (Rule 3, `crates/pi-remote-protocol/tests/readme.rs`) `links_threat_model` sets `h2` only at the end of a level-2 heading. So a link inside a new level-2 heading, or in the text right after it, still counts for the previous section "Threat model". Rewrite the function's loop:
  - On `Event::Start(Tag::Heading { level, .. })`: when `matches!(level, HeadingLevel::H1 | HeadingLevel::H2)`, call `h2.clear()` at once. Then set `heading = Some((level, String::new()))` as today. So a level-1 or level-2 heading ends the "Threat model" section where it starts.
  - On `Event::End(TagEnd::Heading(_))`: unchanged. A finished level-2 heading sets `h2` to its title.
  - On `Event::Start(Tag::Link { dest_url, .. })`: count the link only when `heading.is_none()` (the link is not inside any heading), `h2 == "Threat model"` and `dest_url.as_ref() == "../../docs/remote-threat-model.md"`.
  - In `readme_states_the_compatibility_policy_and_the_supported_range`, add two more copies that must be `Err`, each built from `LINK_LINE`: `readme.replace(LINK_LINE, &format!("## {LINK_LINE}"))` (the reviewer's mutation: the link becomes a level-2 heading), and `readme.replace(LINK_LINE, &format!("# Other\n\n{LINK_LINE}"))` (the link moves under a level-1 heading). Both pass the current code, so the test fails before the fix.
  - Verify with `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_states_the_compatibility_policy_and_the_supported_range`.

- [ ] R2.2 (Rule 3, `crates/pi-remote-protocol/tests/threat_model.rs`) The Rust matcher reads lines, so a `#[test]` declaration inside `/* ... */` counts. The `.mjs` matcher has the same weakness with a block comment, a string or a template literal. Replace both matchers with sources that cannot be fooled by comments:
  - **Rust: parse with `syn`.** Add `syn = { version = "2", default-features = false, features = ["parsing", "full"] }` to `[dev-dependencies]` in `crates/pi-remote-protocol/Cargo.toml`. Run `cargo test -p pi-remote-protocol --test threat_model` once without `--locked`, so `Cargo.lock` adds the line `"syn 2.0.119",` to the `pi-remote-protocol` entry and changes nothing else. Check that with `git diff Cargo.lock`, and commit it. Add:
    ```rust
    /// Whether `items`, or an inline module among them, has a function `name` with a `#[test]` attribute.
    fn has_rust_test(items: &[syn::Item], name: &str) -> bool {
        items.iter().any(|item| match item {
            syn::Item::Fn(f) => f.sig.ident == name && f.attrs.iter().any(|a| a.path().is_ident("test")),
            syn::Item::Mod(m) => m.content.as_ref().is_some_and(|(_, items)| has_rust_test(items, name)),
            _ => false,
        })
    }
    ```
    For a `.rs` path, `defines_test` returns `Err` when `syn::parse_file(text)` fails, else `Ok` exactly when `has_rust_test(&file.items, name)` holds. Comments are not items, so a commented-out test never counts.
  - **`.mjs`: list the tests the file registers.** Add `scripts/list-node-tests.mjs`. It imports one test file with `node:test` replaced by a recorder, and prints the registered test names as a JSON array. It runs no test:
    ```js
    // Prints, as JSON, the names of the node:test tests that a test file registers, without running them.
    import { register } from "node:module";
    import path from "node:path";
    import { pathToFileURL } from "node:url";

    const recorder = `const names = (globalThis.__registeredTests ??= []);
    export default function test(name) { if (typeof name === "string") names.push(name); }`;
    const hooks = `export async function resolve(specifier, context, next) {
      if (specifier === "node:test") return { url: "data:text/javascript," + encodeURIComponent(${JSON.stringify(recorder)}), shortCircuit: true };
      return next(specifier, context);
    }`;
    register("data:text/javascript," + encodeURIComponent(hooks));
    await import(pathToFileURL(path.resolve(process.argv[2])).href);
    process.stdout.write(JSON.stringify(globalThis.__registeredTests ?? []) + "\n");
    process.exit(0);
    ```
    A spike ran this on all six files in `apps/relay/test/`. It listed every test, including the multi-line `test(\n  "name"` form. It ran no test and took 0.1 to 0.8 s per file. A file that uses anything else from `node:test`, such as `test.skip`, makes the import throw, so the check fails closed. Today all six files use only `import test from "node:test"`.
  - Split `defines_test` into `fn rust_defines_test(text: &str, name: &str) -> Result<bool, String>` (the `syn` part above) and `fn node_tests(root: &Path, file: &Path) -> Result<Vec<String>, String>`. `node_tests` runs `std::process::Command::new("node")` with the arguments `root.join("scripts/list-node-tests.mjs")` and `file`. It returns `Err` with the stderr when the exit status is not success, and otherwise parses stdout with `serde_json::from_str::<Vec<String>>`. `test_exists` reads `.rs` files and calls `rust_defines_test`. For `.mjs` it calls `node_tests` and checks that the list contains `name`. Keep a `HashMap<String, Vec<String>>` in `check`, so each `.mjs` file is listed once. Any other extension stays an error.
  - Replace the self-test table at the end of the test:
    - `rust_defines_test` is `Ok(false)` for `"/* #[test]\nfn gone() {} */\nfn other() {}\n"` with name `gone`. This is the reviewer's mutation, and it fails before the fix.
    - `Ok(false)` for `"// #[test]\n// fn gone() {}\nfn other() {}\n"` with name `gone`.
    - `Ok(false)` for `"fn helper() {}\n"` with name `helper`.
    - `Ok(true)` for `"#[test]\nfn here() {}\n"`, for `"#[test]\n#[allow(\n    clippy::too_many_lines,\n    reason = \"r\"\n)]\nfn here() {}\n"`, and for `"mod inner {\n    #[test]\n    fn here() {}\n}\n"`, each with name `here`.
    - For `.mjs`: write `std::env::temp_dir().join(format!("pi-threat-model-{}.test.mjs", std::process::id()))` with `"import test from \"node:test\";\n/* test(\"gone\", () => {}); */\nconst text = 'test(\"also gone\", () => {})';\ntest(\n  \"here\",\n  async () => {},\n);\n"`. `node_tests` on it must be exactly `vec!["here"]`. Remove the file afterwards.
    - Keep the existing `check` copies: the renamed test, the moved path, the mitigation without a reference, the missing section, and the dangling residual-risk reference.
  - Run `cargo clippy --workspace --all-targets --all-features --locked -- -D warnings` and `cargo machete crates/pi-remote-protocol`. Verify with `node scripts/check-cargo-test.mjs pi-remote-protocol threat_model the_threat_model_links_every_mitigation_to_an_existing_test`. This test now needs `node` on `PATH` and the workspace's `node_modules`, because the relay test files import helpers from them. `pnpm check:rust`, `scripts/check-cargo-test.mjs` and CI (which runs `pnpm install` first) all have both.

- [ ] R2.3 Run `pnpm check:rust` and every `Verified by` command of `specs/remote-protocol/spec.md` and `specs/remote-threat-model/spec.md`, and report each result.
