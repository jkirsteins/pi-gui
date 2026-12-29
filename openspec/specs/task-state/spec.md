# task-state Specification

## Purpose

Defines where a task's state is kept and how a task worktree is told apart from the primary checkout, so a task survives restarts and the lifecycle only applies where a task is being worked on.

## Requirements

### Requirement: Task worktrees are recognised

The system SHALL treat a linked git worktree as a task worktree and the repository's primary checkout as not one, and SHALL know a worktree's primary checkout.

#### Scenario: Primary checkout

- **WHEN** the folder is the repository's primary checkout
- **THEN** it is not a task worktree
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the primary checkout is not a task worktree"`

#### Scenario: Linked worktree

- **WHEN** the folder was created with `git worktree add`
- **THEN** it is a task worktree and its primary checkout is the original repository folder
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a git worktree is a task worktree and knows its primary checkout"`

#### Scenario: Not a repository

- **WHEN** the folder is not inside a git repository
- **THEN** there is no checkout and the lifecycle stays inactive
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a folder that is not in a git repository has no checkout"`

### Requirement: Task state is local and survives restarts

The lifecycle SHALL keep a task's state (its stage, name and change) and its other per-task files in one folder that it owns, outside pi's project `.pi/` folder. It SHALL keep that folder out of git in any repository, including a new repository and a linked worktree, without changing the project's `.gitignore`. It SHALL treat unreadable state as absent.

#### Scenario: State round-trips

- **WHEN** state is written and read back
- **THEN** stage, task name and change are the same
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state round-trips and is absent before it is written"`

#### Scenario: State is not committed

- **WHEN** state is written twice in a repository that has no `.gitignore`
- **THEN** the state is in the lifecycle's own folder, nothing is written under pi's `.pi/` folder, `git status` shows nothing, the ignore rule appears once, and the repository still has no `.gitignore`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state is written to .pi-gui/bundled-plugins/lifecycle/state.json and kept out of git without a .gitignore"`

#### Scenario: State in a worktree is not committed

- **WHEN** state is written in a linked worktree
- **THEN** `git status` in that worktree shows nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task state written in a worktree is ignored through the shared git folder"`

#### Scenario: Corrupt state

- **WHEN** the state file is not valid JSON
- **THEN** the state counts as absent
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "unreadable task state counts as absent"`

### Requirement: An approved task is tied to its change

The system SHALL refuse to switch a task to a different OpenSpec change from the build stage onwards, and SHALL keep the fingerprint of the approved spec in the task state.

#### Scenario: Swapping the change after approval

- **WHEN** a task in build or later is given a different change name
- **THEN** the request is refused and says to go back to design
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/assign.test.ts "the change cannot be swapped once the design is approved"`

#### Scenario: Fingerprint in state

- **WHEN** state is written with the approved spec's fingerprint
- **THEN** it is read back
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a state file can carry the fingerprint of the approved spec"`

### Requirement: Pull request base

The system SHALL take the branch pull requests target from `openspec/lifecycle.json` when the repository has one, otherwise from the branch the primary checkout is on, and SHALL give no base when the primary checkout is detached.

#### Scenario: Pinned base

- **WHEN** `openspec/lifecycle.json` names the base "jk" and the primary checkout is on "main"
- **THEN** the base is "jk", and without the file it is "main"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "the pull request base comes from the repository's lifecycle file when it has one"`

#### Scenario: Detached primary checkout

- **WHEN** the primary checkout's branch reads "HEAD" or is empty
- **THEN** there is no base
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "a detached primary checkout gives no base instead of the word HEAD"`

### Requirement: A task started under the old location keeps its state

When a checkout still has lifecycle state in the old location inside pi's `.pi/` folder, the lifecycle SHALL move all of that task's files to its own folder the first time it reads them, and SHALL keep them out of git. A folder in the old location without lifecycle state SHALL be left alone.

#### Scenario: Old task files move on first read and stay out of git

- **WHEN** a repository whose ignore rules cover only the old location has a task's state, worker record, review log and an approved spec copy in the old location, and the task state is read
- **THEN** the old state is read back, all four files are in the lifecycle's own folder, the old location is gone, and `git status --untracked-files=all` shows nothing
- **AND** in a repository whose old location holds a file but no task state, reading the state finds none and moves nothing
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "task files in the old .pi/task folder are moved to .pi-gui/bundled-plugins/lifecycle and kept out of git"`

### Requirement: Task state goes as a message and the system prompt stays the same

The lifecycle plugin SHALL NOT put the Task state block in a task thread's system prompt. It SHALL send the block, with unchanged content, as a custom message (`customType` `lifecycle-task-state`, `display` false) from `before_agent_start` with `deliverAs: "nextTurn"`, so it joins the run that starts. The rules every role gets SHALL say that Task state reaches the thread as messages and that the newest one is in force.

#### Scenario: A stage change or a new worker keeps the system prompt and sends the new Task state

- **WHEN** a lead in a task at stage discuss with no workers runs `before_agent_start`; then the stage changes to design and the lead runs again; then a designer worker with session id `designer-session` is recorded and the lead runs a third time
- **THEN** the three system prompts are identical byte for byte, contain no `# Task state` heading, and contain "Task state reaches this thread as messages" and "The newest Task state message is in force"
- **AND** each run sends one `lifecycle-task-state` message with `display` false and `deliverAs: "nextTurn"`: the first contains `- Stage: discuss`, the second contains `- Stage: design`, and the third differs from the second
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-state-message.test.ts "a stage change or a new worker keeps the system prompt and sends the new Task state"`

### Requirement: Task state is sent only when the conversation does not hold the current one

Before a run, the lifecycle plugin SHALL read the conversation from the session (`buildSessionProjection()`), so a restart changes nothing. It SHALL send the Task state message only when the newest `lifecycle-task-state` message there differs from the current block, or when there is none. A model request whose messages hold no Task state message, such as a retry after a compaction, SHALL get the current block right after the compaction summary, without saving it.

#### Scenario: Unchanged Task state sends nothing, and a conversation without it gets it again

- **WHEN** a lead runs at stage discuss, then at stage design, then again at stage design with no change, and its conversation keeps the Task state messages it was sent
- **THEN** the first two runs each send a `lifecycle-task-state` message and the third run sends none
- **AND WHEN** the plugin is loaded again on the same conversation (a restart) and runs, it sends no `lifecycle-task-state` message
- **AND WHEN** the conversation is then replaced by only a compaction summary (the Task state message was compacted away) and the lead runs, it sends a `lifecycle-task-state` message equal to the first one
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-state-message.test.ts "Task state is sent again only when the conversation does not hold the current one"`

#### Scenario: An overflow retry gets the current Task state again

- **WHEN** the `pi` CLI with the lifecycle plugin and a local fake provider runs a lead in a temporary task worktree at stage discuss, then runs it again with no change, and the fake provider answers the second run's first request with a context overflow error, so pi compacts away the first run's Task state message and retries, and a user steer is queued while pi compacts
- **THEN** pi reports the compaction with `willRetry` true, the provider gets exactly 3 requests, and the third (the retry) contains both the queued steer and `# Task state` with `- Stage: discuss`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-task-state-overflow.test.ts "an overflow retry gets the current Task state again"`

### Requirement: A real claude-bridge thread keeps its cache across a stage change

In a real claude-bridge thread that runs the lifecycle plugin, the first turn of the run after a stage change SHALL read at least 80% of its prompt tokens from the cache, and the model SHALL see the new stage.

#### Scenario: The run after a stage change reads the conversation from cache

- **WHEN** the live script starts a lead thread in a temporary task worktree at stage discuss with the `pi` CLI, the claude-bridge and the lifecycle plugin on `claude-bridge/claude-haiku-5-5`, sends the source of `plugins/lifecycle/extensions/lifecycle.ts` and asks for "OK", then sets the stage to design and asks on the same session for the stage in the newest Task state
- **THEN** the second run has exactly one assistant turn, a `lifecycle-task-state` message with `- Stage: design` comes between the second user message and that turn, the turn has no error, its text contains "design", and its `cacheRead / (input + cacheRead + cacheWrite)` is at least 0.8
- **Verified by:** `node plugins/lifecycle/test/live/task-state-cache.live.mjs`

### Requirement: A lead cut off by pi-gui stopping continues after launch

When pi-gui launches, the system SHALL send one thread message from pi-gui to each thread that the catalog lists as running and that is the lead of a task. The message SHALL say that the app stopped during the thread's turn and that a running tool call has no result, and SHALL tell the agent to check the state of the work and continue. A lead with a cut-off question to ask again SHALL get only the message about that question. Any other thread SHALL get no message for its cut-off turn.

#### Scenario: Killed while a lead and a Freeform thread are working

- **WHEN** a project with OpenSpec has a Lifecycle worktree thread and a Local thread, the scripted model's request for each never ends, the catalog lists both as running, and the app's process group is killed with SIGKILL and the app is launched again with the same profile, with no user input
- **THEN** the scripted model receives exactly one request, for the lead, whose last message is a user message that contains "The app stopped while this thread was working" and "set_stage", and the lead's transcript has one `thread-message-row` element whose `message-project-origin` element reads "From the app" and shows the model's reply
- **AND** the Local thread's transcript has no `thread-message-row` element, and after the user sends "say barrier" in it and gets the reply, the model has received exactly one request for the Local thread since the launch, and it holds "say barrier"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/cut-off-lead.spec.ts -g "a lifecycle lead cut off by a kill of the app continues after launch, and a Freeform thread does not"`

#### Scenario: Quit while a lead and a Freeform thread are working

- **WHEN** the same two threads are working as in the scenario above, and the app quits normally and is launched again with the same profile, with no user input
- **THEN** the model's requests and both transcripts are as in the scenario above
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/cut-off-lead.spec.ts -g "a lifecycle lead cut off by a quit of the app continues after launch, and a Freeform thread does not"`

#### Scenario: A question to ask again comes first

- **WHEN** the message for a thread after a launch is chosen for: a lead that was running and has no cut-off question; a lead that was running and has one cut-off question; a thread that was not a running lead and has one cut-off question; and a thread that was not a running lead and has none
- **THEN** the first gets the cut-off turn message, the second and third get the message about the question, and the fourth gets no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/cut-off-questions.spec.ts -g "a cut-off lead is told to continue, and a question to ask again comes first"`
