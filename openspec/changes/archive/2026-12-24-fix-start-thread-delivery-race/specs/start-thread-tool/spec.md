## ADDED Requirements

### Requirement: A started thread whose events reach the app late is reported as started

When `start_thread` delivers the first prompt and the send returns while the app still shows the new thread as running, the tool SHALL wait for the thread's events before it decides. It SHALL report the thread as started when those events show the prompt and a reply, or the prompt and a running thread. It SHALL NOT report "its prompt was not delivered" for a prompt that started a run.

#### Scenario: The run's events arrive after the send returned

- **GIVEN** the app has applied the new thread's "running" update
- **AND** the send of the first prompt returns before the app has applied the prompt's transcript item and the reply
- **WHEN** those events then arrive
- **THEN** the `start_thread` result has no error
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/start-thread-delivery.spec.ts -g "a run whose events reach main after its prompt call returns is reported as started"`

### Requirement: Real delivery failures are still reported

`start_thread` SHALL still report "its prompt was not delivered" when the prompt never reached the thread or the run failed. A run that fails after the send returned SHALL be reported with the run's own error message.

#### Scenario: A prompt that never reached the thread, or a run that failed, is reported as not delivered

- **GIVEN** the send of the first prompt returns
- **WHEN** the app does not show the thread as running and its transcript has no prompt
- **THEN** the `start_thread` result's error says "its prompt was not delivered"
- **WHEN** instead the thread is running and then its run fails with an error
- **THEN** the `start_thread` result's error says "its prompt was not delivered" and contains the run's error message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/start-thread-delivery.spec.ts -g "is still reported as not delivered"`

### Requirement: The real app reports its start_thread starts as started

In the real app, with the real driver, runtime process and main event queue, every `start_thread` call in `apps/desktop/tests/core/start-thread-tool.spec.ts` whose thread starts a run SHALL be reported as started, across repeated whole-file runs. This holds only if the real event order matches what the delivery check relies on: main applies the thread's "running" update before pi starts the run, and main applies the run's last update after its transcript items.

#### Scenario: Four whole-file runs of the real app report every start_thread start as started

- **GIVEN** the start-thread e2e file runs four times in a row with one worker, on the real app and a scripted model
- **WHEN** the run ends
- **THEN** the run reached its result line
- **AND** no `start_thread` result in it said "its prompt was not delivered"
- **Verified by:** `sh -c 'env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/start-thread-tool.spec.ts --repeat-each=4 --workers=1 > /tmp/start-thread-repeat.log 2>&1; grep -qE "[0-9]+ passed" /tmp/start-thread-repeat.log && ! grep -q "its prompt was not delivered" /tmp/start-thread-repeat.log'`

#### Scenario: The wait for a started thread to appear has the 60 s thread-start bound

- **GIVEN** the test "a user message sent before the start_thread prompt is delivered comes after it" waits for the started thread "Early send 6E" to appear in the app state
- **WHEN** that poll runs
- **THEN** it waits up to 60 s, the same bound as the thread-start poll in the first test of the file, not the default 5 s
- **Verified by:** `node -e 'const s=require("fs").readFileSync("apps/desktop/tests/core/start-thread-tool.spec.ts","utf8"); if(!/"Early send 6E"\) !== undefined,\s*\{\s*timeout: 60_000,?\s*\}/.test(s)){console.error("the Early send 6E poll lacks the 60 s bound");process.exit(1)}'`
