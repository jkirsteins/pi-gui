## 0. Base

- [ ] 0.1 Merge `origin/jk` into the branch (no rebase). Read `max` of `SUPPORTED_VERSIONS` in `crates/pi-remote-protocol/src/lib.rs`. It should be 10. If it is 11 or more, use the next free number for every "11" of this change (specs, design, tests) and tell the lead.

## 1. Protocol: version 11 and the New project messages (design decision 1)

- [ ] 1.1 Write `crates/pi-remote-protocol/tests/new_project.rs` with `new_project_messages_have_the_documented_json`, using the four JSON strings of decision 1. Run it and see it fail to compile.
- [ ] 1.2 In `crates/pi-remote-protocol/tests/versions.rs`, `overlapping_ranges_agree_on_the_highest_common_version`: expect `SUPPORTED_VERSIONS` 1 to 11, the second pair at version 11, and `NEW_PROJECT_SINCE_VERSION` 11.
- [ ] 1.3 Add `BaseFolder`, the three `Message` variants and `NEW_PROJECT_SINCE_VERSION` with `SUPPORTED_VERSIONS` max 11, with the doc comments of decision 1. Export `BaseFolder` and the constant. Regenerate the TypeScript and Swift types. Update `README.md`.
- [ ] 1.4 Move the version numbers in `crates/pi-remote-core/tests/pairing.rs` (`ending_answers_stop_retrying`) and `crates/pi-remote-core/tests/screen.rs` up by one.
- [ ] 1.5 Run `node scripts/check-cargo-test.mjs pi-remote-protocol new_project new_project_messages_have_the_documented_json`, `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version` and `cargo test -p pi-remote-protocol --test readme --test generated --test versions`. All pass. Commit with this change's `openspec/changes/phone-new-project/` and push. Open a draft pull request with `--base jk`.

## 2. Desktop: suggested folders and the create command (design decisions 2 and 3)

- [ ] 2.1 Write `apps/desktop/tests/unit/phone-new-project.spec.ts` with the four tests of the desktop-remote-api scenarios, as decision 2 and 3 describe. Run them and see them fail.
- [ ] 2.2 Add `newProjectOptionsMessage` and its `PhoneView` case (decision 2).
- [ ] 2.3 Add `expectPhoneCreateProject` (`request-validation.ts`), `PhoneCreateHost` and `handlePhoneCreateProject` (`phone-start.ts`), `PhoneViewHost.create` and the `create_project` case (`phone-view.ts`), `createPhoneCreateHost`, `AppStore.phoneCreateHost`, and the `main.ts` wiring (decision 3). Add a `create` stub to the existing unit test hosts.
- [ ] 2.4 Run the four scenario commands, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts apps/desktop/tests/unit/phone-view.spec.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts apps/desktop/tests/unit/new-project-defaults.spec.ts`, and `pnpm --dir apps/desktop run typecheck`. All pass. Commit and push.

## 3. Core: the New project part (design decision 4)

- [x] 3.1 Write `crates/pi-remote-core/tests/new_project.rs` with `the_new_project_part_shows_the_desktops_folders_with_the_default_first`, `a_create_sends_the_form_and_opens_the_new_thread`, `a_refused_create_shows_the_error_and_opens_nothing` and `a_pending_create_is_sent_again_and_given_up_on_an_older_desktop`, following the scenario texts. Run them and see them fail.
- [x] 3.2 Add the model fields, the events, `NewProjectView` and `BaseFolderView`, `can_create_project`, the hint, the `OpenNewProject` and `CreateProject` handling, `NewProjectOptions` handling, the id fill-in in `on_start_id`, `fail_start`, and the reconnect rule in `connection.rs`, as decision 4 says.
- [x] 3.3 Run the four scenario commands, `cargo test -p pi-remote-core --test new_thread --test pairing --test screen --test reconnect` and `pnpm check:rust`. All pass. Commit and push.

## 4. iOS: the row and the form (design decision 5)

- [ ] 4.1 Write `apps/ios/scripts/new-project-sheet.test.mjs` as decision 5 says. Run it and see it fail.
- [ ] 4.2 Add `Theme.Icon.newProject`, the row and the mode in `NewThreadSheet.swift`, and `NewProjectForm.swift`, as decision 5 says.
- [ ] 4.3 Run `node apps/ios/scripts/ios.mjs build && node --test --test-name-pattern "new project sheet" apps/ios/scripts/new-project-sheet.test.mjs`, `node apps/ios/scripts/ios.mjs guardrails` and `pnpm check:ios`. All pass. Commit and push.

## 5. Close

- [ ] 5.1 Run every `Verified by` command of this change once more. All pass. Push.

## Review fix round 1

- [x] R1.1 Finding 1 (rule 2, accepted): a create must not upload the New thread drafts. In `crates/pi-remote-core/src/app.rs`, `on_start_id`, change the upload condition from `if self.uploads.has_new_thread_drafts() {` to `if matches!(message, Message::StartThread { .. }) && self.uploads.has_new_thread_drafts() {`. A `CreateProject` then always goes to `self.send_start()`. Test first: in `crates/pi-remote-core/tests/new_project.rs`, add `a_create_leaves_the_new_thread_attachments_alone`. Pair online on version 11 with `first_snapshot()`. Send `Event::AttachToNewThread { kind: AttachKind::File, name: "n.txt".into(), bytes: vec![7; 3] }`. Send `create_event("/a", "my-app", "Hi")`. Assert that the desktop reads exactly one `create_project` and no `upload_start` (`desktop.read(&shell)`), that `view().new_thread.attachments` still lists "n.txt", and that `view().new_project.pending` is true. It fails before the fix, because the core sends an `upload_start` for "n.txt" and no `create_project`.
- [x] R1.2 Finding 2 (rule 2, accepted): the phone's base folder must reach the create unchanged, as the desktop form's `expectNonEmptyPath` keeps it. In `apps/desktop/electron/ipc/request-validation.ts`, `expectPhoneCreateProject`, replace `expectNonEmptyString(record.base_folder, "base_folder")` with `expectNonEmptyPath(record.base_folder, "base_folder")`. The `isAbsolute` check stays, so "   " is still refused with "Pick a suggested location.". Test first: in `apps/desktop/tests/unit/phone-new-project.spec.ts`, add `test("a base folder with a trailing space reaches the create unchanged", ...)`. Call `handlePhoneCreateProject({ id: "c1", base_folder: "/a/b ", name: "x", text: "" }, host)` with a host whose `createProject` records its input and returns `{ workspaceId: "P9", sessionId: "s1" }`. Assert the recorded `baseFolder` is `"/a/b "` and the answer is `ok` true. It fails before the fix, because the recorded folder is `"/a/b"`.
- [x] R1.3 Finding 5 (rule 2, accepted): a reopened form must preselect the current default, not a folder from an old answer. The simplest fix is in the core: the shell never sees a stale list. In `crates/pi-remote-core/src/app.rs`, `open_new_project`, set `self.new_project_folders.clear();` after the `can_create_project()` check and before the transmit. The form's `baseFolder` is nil on a new appear, the list is empty until the answer, and the existing `onChange(of: newProject.folders)` then picks the new default. No Swift change. Test first: in `crates/pi-remote-core/tests/new_project.rs`, add `opening_new_project_again_drops_the_old_folders`. Pair online on version 11, send `Event::OpenNewProject`, deliver `Message::NewProjectOptions { folders: vec![base("/a", &[], 0), base("/b", &[], 0)] }`, then send `Event::OpenNewProject` again. Assert that `view().new_project.folders` is empty and that the desktop read a second `new_project_options_request`. Deliver `folders: vec![base("/b", &[], 0), base("/a", &[], 0)]`, and assert that the folders are `/b` (default) then `/a`. It fails before the fix, because the folders are still `/a`, `/b` after the second `OpenNewProject`.
- [x] R1.4 Finding 6 (rule 3, accepted): the iOS source check must prove that the row is inside the `newProject.available` guard. In `apps/ios/scripts/new-project-sheet.test.mjs`, add `function blockAfter(source, head)`. It finds `head` (a regular expression), takes the first `{` after the match, and walks forward counting `{` and `}` until the count returns to zero. It returns `{ start, end, body }`: the index of the match, the index after the closing `}`, and the text between the braces. It throws when `head` is not found or the braces do not close. In `check`, replace the `guarded` regex with `blockAfter(afterList, /if\s+core\.view\.newProject\.available\s*/)` and run the four row assertions on its `body`. In the test, add a mutation: take the guard block of `sources.sheet` (from the same helper on the text after the `ForEach`), and build a sheet where the guard holds only `EmptyView()` and the old body follows right after the closing `}`. Assert that the mutation changed the source, and that `check` throws on it ("a row outside the guard passes"). Before the fix, the check passes on this mutation; the reviewer ran it and it exited 0.
- [x] R1.5 Run the four new tests, every `Verified by` command of the change, `cargo test -p pi-remote-core --test new_thread`, `pnpm --dir apps/desktop run typecheck` and `pnpm check:rust`. All pass. Commit and push.
- [x] R1.6 Finding 3 (contract reworded by the user's decision): the contract no longer promises `ok` false for a frame that does not decode. Commit the spec edits in `openspec/changes/phone-new-project/specs/` with this fix. Then:
  - In `crates/pi-remote-protocol/tests/new_project.rs`, `new_project_messages_have_the_documented_json`, add two assertions: `serde_json::from_str::<Message>(r#"{"type":"create_project","content":{"id":"s-x","base_folder":"/a","text":"t"}}"#).is_err()`, and the same for `r#"{"type":"create_project","content":{"id":"s-x","base_folder":"/a","name":"n","text":7}}"#`. They pass today. They pin the fact behind the reworded contract: `Session::decrypt` (`session.rs:80-93`) refuses every frame whose JSON does not parse as a `Message`.
  - In `apps/desktop/tests/unit/phone-new-project.spec.ts`, rename the test "a non-empty folder, a bad name and a bad message are refused and nothing is created" to "a non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind". Keep its no-`name` and `text: 7` cases as a second line of defence for `expectPhoneCreateProject`. Add the too-long-name case of R1.7 to it.
- [x] R1.7 Finding 4 (fixed in this pull request, by the user's decision): a refused create removes the empty parent folders that the same call made, and only those. This fixes the desktop form too.
  - Change only `createNewProject` in `apps/desktop/electron/workspace/new-project.ts`. `ensureEmptyFolder` keeps its signature and code. Right after `const path = join(input.baseFolder, name);`, add `const madeParent = await mkdir(dirname(path), { recursive: true });`. Node returns the first folder this call created, or `undefined` when every parent already existed (spike S9). Wrap every later step, from `await ensureEmptyFolder(path)` to the `return`, in `try { ... } catch (error) { if (madeParent) await removeMadeParents(dirname(path), madeParent); throw error; }`.
  - Add `async function removeMadeParents(deepest: string, top: string): Promise<void>` in the same file: `for (let dir = deepest; ; dir = dirname(dir)) { const removed = await rmdir(dir).then(() => true, () => false); if (!removed || dir === top) return; }`. `rmdir` removes only empty folders, so a parent that holds anything (the target folder, or another file) stops the walk and stays. Import `rmdir` from `node:fs/promises`.
  - Test first: the too-long-name case in the renamed test of R1.6. Send base folder `path.join(tmp, "fresh", "Projects")` and name `"x".repeat(300)`. Assert `ok` false with a non-empty error, `fs.stat(path.join(tmp, "fresh"))` rejects, and `fs.readdir(tmp)` is `["taken"]`. It fails before the fix, because `<tmp>/fresh/Projects` is left: the `mkdir` of the target fails with `ENAMETOOLONG` after the parents were made.
- [x] R1.8 Run the changed tests of R1.6 and R1.7, every `Verified by` command of the change, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/new-project-defaults.spec.ts`, `pnpm --dir apps/desktop run typecheck` and `pnpm check:rust`. All pass. Commit and push.

Refuted:

- Finding 3: refuted at first. The reviewer kept it open, and the user chose to reword the contract. See R1.6.
- Finding 4: refuted at first. The reviewer kept it open, and the user chose to fix it in this pull request. See R1.7.

## Review fix round 2

- [x] R2.1 Finding 1 (rules 1 and 2, accepted): a recursive `mkdir` that fails part way leaves the folders it already made. I reproduced it in `/tmp/spike-np-mkdir2.mjs` (spike S10): `mkdir(<root>/partial/<300 x>/Projects, { recursive: true })` throws `ENAMETOOLONG` after it made `<root>/partial`. The `try` in `createNewProject` starts only after that `mkdir`, so nothing removes `partial`. Fix in `apps/desktop/electron/workspace/new-project.ts`. List the missing parents before any `mkdir`, and remove them on any failure, the failing `mkdir` included.
  - Replace `removeMadeParents` with two functions:

    ```ts
    /** The parent folders of `path` that do not exist yet, outermost first. */
    async function missingParents(path: string): Promise<string[]> {
      const missing: string[] = [];
      for (let dir = dirname(path); ; dir = dirname(dir)) {
        if (await stat(dir).then(() => true, () => false)) return missing;
        missing.unshift(dir);
        if (dirname(dir) === dir) return missing;
      }
    }

    /** Removes the given folders, deepest first. `rmdir` removes only empty folders, so one that holds anything stays. */
    async function removeEmptyFolders(folders: readonly string[]): Promise<void> {
      for (const dir of [...folders].reverse()) await rmdir(dir).catch(() => undefined);
    }
    ```

  - In `createNewProject`, replace `const madeParent = await mkdir(dirname(path), { recursive: true });` with `const made = await missingParents(path);`. Move `await mkdir(dirname(path), { recursive: true });` inside the `try`, as its first line, before `await ensureEmptyFolder(path)`. In the `catch`, replace the `removeMadeParents` call with `await removeEmptyFolders(made);`. A folder that does not exist (it was never made) makes `rmdir` fail, and the loop goes on to its parent. A folder that holds anything also makes `rmdir` fail, so it stays.
  - Test first: in `apps/desktop/tests/unit/phone-new-project.spec.ts`, in the test "a non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind", add a case after the too-long-name case. Send base folder `path.join(tmp, "partial", "x".repeat(300), "Projects")` and name "my-app". Assert `ok` false with a non-empty error, `fs.stat(path.join(tmp, "partial"))` rejects, and `fs.readdir(tmp)` is `["taken"]`. It fails before the fix, because `<tmp>/partial` is left (the reviewer's run and spike S10 both show it).
  - Spike S10 is already recorded in `design.md` under Spikes. Commit that edit with this fix.
- [x] R2.2 Run the scenario command `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "a non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind"`, the whole `phone-new-project.spec.ts` and `new-project-defaults.spec.ts`, and `pnpm --dir apps/desktop run typecheck`. All pass. Commit and push.
