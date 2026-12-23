## ADDED Requirements

### Requirement: A phone-started thread is listened to before its first message is sent

A phone start SHALL subscribe main to the new thread's session before it sends the first message, in Local and Worktree mode, whatever the window shows. The run's text, tool calls and questions SHALL reach the phone and the Mac live. Mac and agent starts SHALL work as before.

#### Scenario: A thread started from the phone shows its work and its question live

- **GIVEN** a paired test phone, a scripted model that runs `bash` with `echo step-one`, then `ask_user` with the question "Which colour?" and the options "Red (recommended)" and "Blue", then replies "All done"
- **AND** the desktop window shows another thread, "Other thread", of the same project
- **WHEN** the phone sends `start_thread` with the text "go", once with environment `local` in a git project and once with environment `worktree` in a git project that uses OpenSpec
- **THEN** while the run waits for the answer, the phone receives the thread's transcript with the `step-one` output, a card with the heading "Which colour?", and the thread marked `needs_you` in the thread list
- **AND** when the user opens the thread in the desktop window, it shows the `step-one` output and the question card
- **WHEN** the phone answers the card with "Red (recommended)"
- **THEN** the phone receives the thread's transcript with the text "All done"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-start-live.spec.ts -g "a thread started from the phone shows its work and its question live"`

#### Scenario: Threads started on the Mac or by an agent still stream as before

- **GIVEN** the same scripted model
- **WHEN** the user starts a Local thread with "go" on the New thread screen
- **THEN** the window shows the `step-one` output and the "Which colour?" card while the run waits, and after the user answers it shows "All done"
- **AND** every existing test of the agent `start_thread` tool still passes
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-start-live.spec.ts -g "a thread started on the New thread screen still shows its work and its question live" && env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/start-thread-tool.spec.ts`
