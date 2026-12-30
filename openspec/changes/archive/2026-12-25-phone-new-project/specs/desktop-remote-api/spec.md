## ADDED Requirements

### Requirement: The desktop sends the phone the suggested base folders for New project

On `new_project_options_request` the desktop SHALL answer `new_project_options`. The first folder SHALL be the desktop form's default base folder. The other parent folders of primary projects SHALL follow, in project list order, each once. Each folder SHALL carry up to three names of projects it holds and how many it holds. Details are in design.md, decision 2.

#### Scenario: The options list the default base folder first and then the other parent folders

- **WHEN** the projects are, in order, `/a/one`, `/b/two`, `/a/three`, `/a/four`, `/a/five` and a worktree of `/a/one` at `/w/one-wt`, there is no remembered base folder, and the home folder is `/home/u`
- **THEN** the options' folders are `/a` with the names "one", "three" and "four" and the count 4, then `/b` with the name "two" and the count 1
- **WHEN** the remembered base folder is `/new`
- **THEN** the folders are `/new` with no names and the count 0, then `/a`, then `/b`
- **WHEN** the remembered base folder is `/b`
- **THEN** the folders are `/b`, then `/a`
- **WHEN** there is no project and no remembered base folder
- **THEN** the only folder is `/home/u/Projects` with no names and the count 0
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "the options list the default base folder first and then the other parent folders"`

### Requirement: A phone create runs the desktop New project path

On `create_project` the desktop SHALL run the desktop New project form's create with the phone's base folder, name and text as the description. The new project and its thread SHALL be in the phone's projection. The desktop SHALL answer `command_result` with `ok` true and the bootstrap thread's id. A repeated retry id SHALL get the first answer and SHALL NOT create again, like `start_thread`.

#### Scenario: A phone create calls the desktop create once and answers with the thread id

- **WHEN** the phone view gets `create_project` with id `s-` and 22 characters, base folder `/a`, name "my-app" and text "A todo app", and the same message again before the first create ends
- **THEN** the host's create is called once, with base folder `/a`, name "my-app" and description "A todo app"
- **AND** both get `command_result` with that id, `ok` true and thread "P9:s1", the session ref the create returned
- **WHEN** the same message comes a third time after the answer
- **THEN** it gets the same answer and the create is still called once
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "a phone create calls the desktop create once and answers with the thread id"`

#### Scenario: A phone create makes the repo, adds the project and starts the bootstrap thread

- **WHEN** the phone view's create host is `createPhoneCreateHost(createWorkspaceOwner(host))`, the way `main.ts` wires it, with a minimal fake host whose state starts with no project, and the phone sends `create_project` with base folder `<tmp>`, name "my-app" and text "A todo app"
- **THEN** `<tmp>/my-app` exists and holds a `.git` folder
- **AND** the fake driver synced the path `<tmp>/my-app`, and the state lists a primary project at the real path of `<tmp>/my-app`
- **AND** exactly one thread start was put, with environment `local`, that project as its root and the prompt "A todo app"
- **AND** the remembered base folder was set to `<tmp>`
- **AND** the answer is `command_result` with `ok` true and the thread `<project id>:<session id>` of that thread start
- **AND** `projectThreads` of the state lists a project named "my-app" and a thread with that id
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "a phone create makes the repo, adds the project and starts the bootstrap thread"`

### Requirement: A refused phone create answers with the desktop's error and leaves nothing behind

A `create_project` frame that does not decode SHALL be dropped by the protocol layer, like any other message that does not decode, and gets no answer. A `create_project` that decodes but holds a bad value SHALL be answered `command_result` with `ok` false and the desktop's error text. A base folder that is not an absolute path SHALL be refused before the create runs. A refused create SHALL change nothing on disk: it SHALL remove the empty parent folders that the same create made, and only those.

#### Scenario: A non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind

- **WHEN** the host's create is the desktop's `createNewProject`, `<tmp>/taken` holds the file `keep.txt`, and the phone sends `create_project` with base folder `<tmp>` and name "taken"
- **THEN** the answer is `ok` false with the error "`<tmp>/taken` already exists and is not empty."
- **AND** `<tmp>/taken` still holds only `keep.txt` with the same content, and has no `.git`
- **WHEN** the phone sends the name "a/b", and separately the name "  "
- **THEN** each answer is `ok` false with the error "Enter a folder name, not a path.", and `<tmp>` holds only `taken`
- **WHEN** the phone sends the base folder `<tmp>/fresh/Projects`, which does not exist, and a name of 300 "x" characters
- **THEN** the answer is `ok` false with a non-empty error, `<tmp>/fresh` does not exist, and `<tmp>` holds only `taken`
- **WHEN** the phone sends the base folder "relative/dir"
- **THEN** the answer is `ok` false with the error "Pick a suggested location.", and the create is not called
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-new-project.spec.ts -g "a non-empty folder, a bad name, a too-long name and a relative folder are refused and nothing is left behind"`
