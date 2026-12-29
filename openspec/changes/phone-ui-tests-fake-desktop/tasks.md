# Tasks

## 1. The program

- [x] 1.1 Write `crates/pi-remote-node/examples/fake_desktop.rs` as design Decisions 1 to 3 say. No new dependency. A connection that closes early must not print a panic.

## 2. The test command

- [x] 2.1 `ios.mjs test` builds and starts the program as Decisions 3 and 4 say, and passes the pairing. The run fails when the program ends early.
- [x] 2.2 Write `apps/ios/scripts/fake-desktop.test.mjs` with the two checks of the spec. Add it to `test:guards` in `package.json`, with the life check skipped where `/usr/bin/lockf` is missing. Check that CI's guard job has Cargo; if not, skip the dependency part there with a message.
- [x] 2.3 See the life check fail when the program ignores the end of stdin, and undo it.

## 3. The UI tests

- [x] 3.1 Move the "forget the pairing" teardown of `launchUnreachable` into a shared helper in `Support.swift` (Decision 5).
- [x] 3.2 Write `apps/ios/PiUITests/FakeDesktopTests.swift` with the three tests of the spec.
- [x] 3.3 See each test fail, and undo it: a wrong subtitle in `ThreadScreen.swift`; `.inline` in place of `.large` in `RootView.swift`; the program does not add the sent message.

## 4. Finish

- [x] 4.1 Update the `test` row and the debug switches part of `apps/ios/README.md`.
- [x] 4.2 Run every `Verified by` command, a full `ios.mjs test`, `pnpm check`, `pnpm check:ios` and `pnpm check:rust`.

## Review fix round 1

All five findings are accepted. No scenario text and no `Verified by` command changes. Every code block below was run in a clone at `5719f9bf9`, and every break was seen to fail there. Make each break, see the check fail, and undo it.

- [ ] R1.1 (BLOCKING, rule 1) The runner ignores Cargo's output folder. In `apps/ios/scripts/ios.mjs`, function `startFakeDesktop`, replace the lines from `const args` to `const child` with the two lines below. Keep the rest. `cargo run` builds the program, finds it, and then becomes it in the same process, so stdin still ends it.

  ```js
  const args = ["run", "--locked", "-p", "pi-remote-node", "--example", "fake_desktop"];
  const child = spawn("cargo", args, { cwd: repoRoot, env, stdio: ["pipe", "pipe", "inherit"] });
  ```

  Test: "the fake desktop lives as long as the test run" in `apps/ios/scripts/fake-desktop.test.mjs`. Before the loop, add:

  ```js
  const cargoTarget = path.resolve(root, process.env.CARGO_TARGET_DIR || "target");
  fs.mkdirSync(cargoTarget, { recursive: true });
  const startLimit = Date.now() + 600_000;
  ```

  Before `const run = spawn(...)`, add the lines below, and add `CARGO_TARGET_DIR: linked,` to the `env` of that spawn.

  ```js
  // Another path to the same folder: Cargo builds nothing twice, and the program must come from this path.
  const linked = path.join(dir, "target");
  fs.symlinkSync(cargoTarget, linked);
  ```

  After the "listens during the run" check, add:

  ```js
  const program = childrenOf(run.pid).find(({ command }) => command.endsWith("fake_desktop"));
  assert.equal(program?.command, path.join(linked, "debug", "examples", "fake_desktop"));
  ```

  Add this function next to `connects`:

  ```js
  function childrenOf(pid) {
    const list = spawnSync("ps", ["-A", "-ww", "-o", "pid=,ppid=,command="], { encoding: "utf8" });
    return list.stdout
      .split("\n")
      .map((line) => line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/))
      .filter((match) => match && Number(match[2]) === pid)
      .map((match) => ({ pid: Number(match[1]), command: match[3] }));
  }
  ```

  Break: put the old three lines of `startFakeDesktop` back. The test fails because the program comes from `<repository>/target`.

- [ ] R1.2 (BLOCKING, rule 3) The check misses that the whole UI test target is skipped. In the same test, replace the `assert.doesNotMatch(given, ...)` line. Now every skip must name a class, and no `FakeDesktop` class:

  ```js
  assert.doesNotMatch(given, /-only-testing/);
  for (const skip of given.match(/-skip-testing\S*/g) ?? []) {
    assert.match(skip, /^-skip-testing:PiUITests\/(?!FakeDesktop)\w/);
  }
  ```

  Break: in `ios.mjs`, change `-skip-testing:PiUITests/DesktopE2ETests` to `-skip-testing:PiUITests`.

- [ ] R1.3 (BLOCKING, rule 3) The check sees the port close, not the program end. Keep the port check, because the scenario names it. Before it, add the line below. Change the port check's message to "the program's port closes with the run".

  ```js
  await until(() => !alive(program.pid), 5_000, "the program's process ends with the run");
  ```

  Add next to `childrenOf`:

  ```js
  function alive(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  }
  ```

  Break: in `fake_desktop.rs`, add this line at the end of `main`. It closes the port and keeps the process for 30 seconds: `std::os::unix::process::CommandExt::exec(std::process::Command::new("sleep").arg("30"));`

- [ ] R1.4 (NOTE, the user chose to fix it) The life check can wait 10 minutes after the run already failed, and forever when the run hangs. In the same test, replace `const ended = new Promise(...)` with:

  ```js
  const ended = () => run.exitCode !== null || run.signalCode !== null;
  ```

  Replace the first `until` call, which waits for `xcodebuild`, with:

  ```js
  await until(
    () => {
      assert.ok(!ended(), "the run ended before xcodebuild started");
      return fs.existsSync(args) && fs.readFileSync(args, "utf8").endsWith("\n");
    },
    startLimit - Date.now(),
    "xcodebuild starts",
  );
  ```

  Replace `assert.equal(await ended, ...)` with:

  ```js
  await until(ended, 60_000, "the run ends");
  assert.equal(run.exitCode, killed ? null : Number(exit));
  ```

  The three starts share 10 minutes, and each case then has at most 70 seconds. So the whole check ends within 14 minutes in the worst case. Do not use the `timeout` option of `node:test`: it does not stop the test's function, so the cleanup in `finally` would not run and the test process would stay.

  Break 1: change `"fake_desktop"` in the `cargo run` arguments to `"no_such"`. The check fails in seconds with "the run ended before xcodebuild started". Break 2: add `await new Promise((r) => setTimeout(r, 300_000));` before the `process.exit(process.exitCode);` of `test()`. The check fails after 60 seconds with "the run ends".

- [ ] R1.5 (NOTE, the user chose to fix it) The test checks that the sent text is gone, not that the composer is empty. In `testASentMessageShowsInTheThread` of `apps/ios/PiUITests/FakeDesktopTests.swift`, replace the last line, `XCTAssertNotEqual(...)`, with:

  ```swift
  let left = try XCTUnwrap(field.value as? String, "the composer's text is readable")
  XCTAssertTrue(left.isEmpty || left == field.placeholderValue, "the composer is empty, not \"\(left)\"")
  ```

  XCUITest gives the placeholder as the `value` of an empty field. `placeholderValue` tells the two apart. Measured: an empty field has the same text in `value` and `placeholderValue`; a field with text has that text in `value` and `""` in `placeholderValue`. So even typed text that equals the placeholder fails the check.

  Break: in `submit` of `apps/ios/Pi/Views/ComposerBar.swift`, change `text = ""` to `text = "left over"`. The new check fails with `the composer is empty, not "left over"`. The old line passes, because "left over" is not "from my phone".

- [ ] R1.6 Run both `Verified by` commands of `fake-desktop.test.mjs`, the three of `FakeDesktopTests`, `node --test apps/ios/scripts/ios.test.mjs`, `pnpm check` and `pnpm check:ios`. Commit and push.
