## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree (it has no `node_modules`). Cargo needs `~/.cargo/bin` on `PATH`; the `node scripts/check-cargo-test.mjs` checks add it themselves.

## 1. Bridge: cancel a code and drop leftovers (Decisions 2, 3 and 4)

- [x] 1.1 In `crates/pi-remote-node/tests/bridge.rs`, write `a_cancelled_pairing_code_is_refused_and_its_admit_ends` and `a_new_bridge_drops_pending_pairing_secrets` from their scenarios in `specs/desktop-remote-bridge/spec.md`. Parse each `SendText` as JSON. See them fail.
- [x] 1.2 Add `cancel_pairing` and `clear_pairings` to `DeviceRegistry`. Add `BridgeInput::CancelPairing` and `BridgeOutput::Pairing::phone_id`, and implement Decision 4 in `bridge.rs`. Regenerate `generated/pi-remote-node.ts` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-node --test generated`. Add `..` to the `BridgeOutput::Pairing` pattern in `pairing_with_ttl` in `tests/bridge.rs`, so it compiles with the new field.
- [x] 1.3 Run both 1.1 checks, all of `cargo test -p pi-remote-node`, all of `cargo test -p pi-remote-protocol`, `node scripts/check-cargo-test.mjs pi-remote-node generated generated_types_match_the_rust_io` and `pnpm check:rust`. Commit and push.

## 2. Validated call (Decisions 6 and 7)

- [x] 2.1 Extend `phone access calls accept only valid values` in `apps/desktop/tests/unit/ipc-request-validation.spec.ts` with the `cancelPhonePairing` values of its scenario. Expect the error text `id must be a pairing code id`. See it fail.
- [x] 2.2 Add `expectPairingId`, the `cancelPhonePairing` channel, the `PiDesktopApi` method, the preload entry, `PhonePairingCode.id`, `RemoteBridgeOwner.createPairing`'s `phoneId` and `RemoteBridgeOwner.cancelPairing`, and the main handlers with the per-window code sets of Decision 6.
- [x] 2.3 Run the scenario's `Verified by` command and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 3. Settings cancels its code, end to end (Decisions 6, 7 and 8)

- [x] 3.1 Add `pairingSecretOf`, `pendingPairingSecrets` and `openSecondWindow` to `apps/desktop/tests/helpers/remote-bridge.ts`. Write `a pairing code works only while its panel is on screen` in `apps/desktop/tests/core/phone-pairing.spec.ts` from its scenario in `specs/desktop-phone-pairing/spec.md`, with `test.setTimeout(300_000)`. Use `startInteractivePhone` for Phone A and `startTestPhone` with `newTestPhoneIdentity({ derived: true })` and `timeoutMs: 8_000` for each phone that tries a code. Before each tried code, poll `pendingPairingSecrets` until that code's secret is gone. See it fail.
- [x] 3.2 Add `onCancelPhonePairing` in `src/app/secondary-surfaces.tsx` and the `PhoneBlock` changes of Decision 7 in `src/features/settings/settings-phone-section.tsx`.
- [x] 3.3 Run the scenario's `Verified by` command. Run the other tests of `apps/desktop/tests/core/phone-pairing.spec.ts` and `apps/desktop/tests/core/remote-bridge.spec.ts` with the same runner, and `pnpm --dir apps/desktop run typecheck`. Commit and push.

## 4. Close

- [x] 4.1 Run every `Verified by` command of this change once more. Review the diff for dead code and duplicate paths. Commit and push.

## Review fix round 1

Commit the edits under `openspec/changes/pairing-secret-follows-panel/` (both `specs/*/spec.md`, `design.md` and this file) with the first fix of this round. Never rebase. Commit and push after each task below. The four tasks are independent.

- [x] R1.1 (finding 1, rule 1: demonstrated defect) A reload while a code is being made leaves the code live. In `apps/desktop/electron/ipc/register-desktop-ipc.ts`, main must start watching the window before it awaits the bridge, and count the window's navigations.
  - Test first. Add this test to `apps/desktop/tests/core/phone-pairing.spec.ts`, after `a pairing code works only while its panel is on screen`. Import `pairingSecretOf`, `pendingPairingSecrets` and `remoteBridge` from `../helpers/remote-bridge` if the file does not import them yet. Use the file's `profileWithRelay`, `launch` and `openConnected`.

    ```ts
    test("a window that reloads while a code is being made cancels that code", async () => {
      test.setTimeout(120_000);
      const { userDataDir } = await profileWithRelay();
      const { harness, window } = await launch(userDataDir);
      let paused: number | undefined;
      try {
        await openConnected(window);
        const { pid } = await remoteBridge(harness);
        if (pid === undefined) throw new Error("The bridge does not run");
        process.kill(pid, "SIGSTOP");
        paused = pid;
        const pair = window.getByRole("button", { name: "Pair a phone" });
        await pair.click();
        await expect(pair).toBeDisabled();
        await window.reload({ waitUntil: "domcontentloaded" });
        process.kill(pid, "SIGCONT");
        paused = undefined;
        const code = await createRemotePairing(harness);
        await openPhoneAccessRow(window);
        await expect(window.getByRole("img", { name: "Pairing code" })).toHaveCount(0);
        await expect
          .poll(() => pendingPairingSecrets(userDataDir), { timeout: 10_000 })
          .toEqual([pairingSecretOf(code)]);
      } finally {
        if (paused !== undefined) process.kill(paused, "SIGCONT");
        await harness.close();
      }
    });
    ```

    Why the hook's code is a safe barrier: the bridge handles its inputs in order, and `RemoteBridgeOwner` resolves pairing requests first in, first out. So the first `pairing` output resolves the window's request, and main's handler runs (and, after the fix, posts `cancel_pairing`) before the second output resolves the hook. Run it with this round's runner command (below) and see it fail on the current code. The file keeps both secrets, so the poll times out.

  - Fix. Replace `pairingCodes`, `cancelWindowCodes` and the `createPhonePairing` handler with this code, and change one line in the `cancelPhonePairing` handler:

    ```ts
    const pairingWindows = new Map<Electron.WebContents, { ids: Set<string>; epoch: number }>();
    const cancelWindowCodes = (sender: Electron.WebContents) => {
      const entry = pairingWindows.get(sender);
      if (!entry) return;
      entry.epoch += 1;
      for (const id of entry.ids) owners.phonePairing.cancelPairing(id);
      entry.ids.clear();
    };
    const pairingWindow = (sender: Electron.WebContents) => {
      let entry = pairingWindows.get(sender);
      if (!entry) {
        entry = { ids: new Set(), epoch: 0 };
        pairingWindows.set(sender, entry);
        sender.on("did-start-navigation", (_event, _url, isInPlace, isMainFrame) => {
          if (isMainFrame && !isInPlace) cancelWindowCodes(sender);
        });
        sender.once("destroyed", () => {
          cancelWindowCodes(sender);
          pairingWindows.delete(sender);
        });
      }
      return entry;
    };
    ipcMain.handle(desktopIpc.createPhonePairing, async (event): Promise<PhonePairingCode> => {
      windows.windowForSender(event.sender);
      const sender = event.sender;
      const entry = pairingWindow(sender);
      const epoch = entry.epoch;
      const { payload, expiresInMs, phoneId } = await owners.phonePairing.createPairing();
      if (entry.epoch !== epoch || sender.isDestroyed()) {
        owners.phonePairing.cancelPairing(phoneId);
        throw new Error("The window closed or reloaded");
      }
      entry.ids.add(phoneId);
      return { payload, expiresAt: Date.now() + expiresInMs, id: phoneId };
    });
    ```

    In the `cancelPhonePairing` handler, replace `pairingCodes.get(event.sender)?.delete(id);` with `pairingWindows.get(event.sender)?.ids.delete(id);`. Spike 4 in `design.md` shows that a reload emits `did-start-navigation` with `isMainFrame` true and `isInPlace` false while the web contents lives.

  - Run the new test with the runner command below, `pnpm --dir apps/desktop run typecheck`, and the `Verified by` command of `a pairing code works only while its panel is on screen`. Commit and push.

- [x] R1.2 (finding 2, rule 3: the check missed main's handler skipping the validator) Add this test to `apps/desktop/tests/core/phone-pairing.spec.ts`, after the R1.1 test. Import `type PiDesktopApi` from `../../contracts/ipc` and `makeUserDataDir` if the file does not import them yet.

  ```ts
  test("main refuses an invalid pairing code id", async () => {
    const { harness, window } = await launch(await makeUserDataDir());
    try {
      const cancel = (id: unknown) =>
        window.evaluate(
          (value) =>
            (window as unknown as { piApp: PiDesktopApi }).piApp.cancelPhonePairing(
              value as string,
            ),
          id,
        );
      for (const id of ["bad", "A".repeat(21), "A".repeat(23), "A".repeat(21) + "+", 22]) {
        await expect(cancel(id)).rejects.toThrow("id must be a pairing code id");
      }
      await expect(cancel("A".repeat(22))).resolves.toBeUndefined();
    } finally {
      await harness.close();
    }
  });
  ```

  The product code does not change. Prove that the test catches the reviewer's failure: replace `const id = expectPairingId(rawId);` with `const id = rawId as string;` in the `cancelPhonePairing` handler, run the test and see it fail, then restore the line exactly and see it pass. Do not commit the mutation. Run the test with this round's runner command and its scenario's `Verified by` command. Commit and push.

- [x] R1.3 (finding 3, rule 3: the cancel check missed a cancel on a new connection before `ready`) In `crates/pi-remote-node/tests/bridge.rs`, in `a_cancelled_pairing_code_is_refused_and_its_admit_ends`, replace the part from `let (retry, _) = timer_of(&rig.closed(1));` up to and including the line that feeds the `ready` text on `conn` with:

  ```rust
      let (retry, _) = timer_of(&rig.closed(1));
      let out = cancel(&mut rig, &z_id);
      assert!(!out.iter().any(|o| matches!(o, BridgeOutput::SendText { .. })));
      rig.queue_random(&[8; 16]);
      let (_, z2_id) = pairing_with_id(&rig.feed(BridgeInput::CreatePairing));
      let out = rig.timer(retry);
      let (conn, _) = connect_of(&out);
      rig.feed(BridgeInput::Opened { conn });
      rig.text(conn, r#"{"type":"challenge","nonce":"n2"}"#);
      let out = cancel(&mut rig, &z2_id);
      assert!(!out.iter().any(|o| matches!(o, BridgeOutput::SendText { .. })));
      let out = rig.text(conn, r#"{"type":"ready","phone":false,"version":2}"#);
  ```

  Keep the `assert!(control_texts(&out).is_empty());` that follows it. The product code does not change. Spike 5 ran exactly this test: it passes on the current code, and fails when the cancel branch checks only `self.live` or only `self.authed`. Run `node scripts/check-cargo-test.mjs pi-remote-node bridge a_cancelled_pairing_code_is_refused_and_its_admit_ends` and `cargo test -p pi-remote-node`. Commit and push.

- [x] R1.4 (finding 4, rule 3: the restart check saved only one pending secret) In `crates/pi-remote-node/tests/bridge.rs`, in `a_new_bridge_drops_pending_pairing_secrets`:
  - Replace the creation of X and its `pending_secrets` assertion with:

    ```rust
        rig.queue_random(&[5; 16]);
        let (x, _) = pairing_with_id(&rig.feed(BridgeInput::CreatePairing));
        rig.queue_random(&[6; 16]);
        let out = rig.feed(BridgeInput::CreatePairing);
        let (y, _) = pairing_with_id(&out);
        let saved = saved_phones(&out);
        assert_eq!(
            pending_secrets(&saved),
            vec![secret_json(&x.secret), secret_json(&y.secret)]
        );
    ```

  - Replace the single refused handshake with X (from `let x_phone = ...` up to the `assert!(initiator.finish(&reply_of(&out)).is_err());` before `open_phone_session`) with:

    ```rust
        let desktop = StaticKeypair::from_private(NOISE_KEY).public;
        for (payload, key, seed) in [(&x, [20u8; 32], 50u8), (&y, [21; 32], 52)] {
            let phone = StaticKeypair::from_private(key);
            let (initiator, first) = initiate(
                &phone,
                &desktop,
                SUPPORTED_VERSIONS,
                Some(&payload.secret),
                [seed; 32],
            )
            .unwrap();
            let out = rig.binary(1, &first);
            assert!(initiator.finish(&reply_of(&out)).is_err());
        }
    ```

    Keep `open_phone_session(&mut rig, &w, None, 51);`. The product code does not change. Spike 5 ran exactly this test: it passes on the current code, and fails when `clear_pairings` removes only the last or only the first secret. Run `node scripts/check-cargo-test.mjs pi-remote-node bridge a_new_bridge_drops_pending_pairing_secrets` and `cargo test -p pi-remote-node`. Commit and push.

Runner command for the two new end-to-end tests: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "<test name>"`.

No finding is refuted.
