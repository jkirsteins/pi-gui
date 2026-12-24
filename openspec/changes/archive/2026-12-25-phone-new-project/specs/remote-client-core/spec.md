## ADDED Requirements

### Requirement: The New project part offers the desktop's suggested base folders

The view model SHALL have a New project part: whether New project is possible (online and fresh on version 11 or higher; never in the demo), the suggested folders, pending and the error. `OpenNewProject` SHALL send `new_project_options_request` when New project is possible. Each folder in the answer SHALL become a row with its path, a hint and whether it is the default; the first folder is the default. The hint rules are in design.md, decision 4.

#### Scenario: The New project part shows the desktop's folders with the default first

- **WHEN** the core is paired on a session of version 11 and the desktop sends a snapshot with the project P1
- **THEN** the New project part is possible, not pending, has no error and no folders
- **WHEN** the user sends `OpenNewProject`
- **THEN** the core sends one `new_project_options_request`
- **WHEN** the desktop answers with the folders `/a` (names "one", "two", "three", count 5), `/b` (name "two", count 1), `/c` (names "x" and "y", count 2) and `/d` (no names, count 0)
- **THEN** the folders are, in order: `/a` with the hint "Has one, two, three and 2 more" and the default mark, `/b` with "Has two", `/c` with "Has x and y", and `/d` with no hint, and only `/a` has the default mark
- **WHEN** the desktop goes offline
- **THEN** the New project part is not possible
- **WHEN** separately a core is paired on a session of version 10 and the user sends `OpenNewProject`, and separately a core runs the demo and the user sends `OpenNewProject`
- **THEN** in each the New project part is not possible and the core sends no `new_project_options_request`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project the_new_project_part_shows_the_desktops_folders_with_the_default_first`

### Requirement: A create sends one command and opens the bootstrap thread

`CreateProject` SHALL send one `create_project` with the base folder, the name, the text and the id `s-` plus 16 shell random bytes in base64url. It SHALL send nothing when New project is not possible, when the trimmed name is empty, or when a thread start or a create is pending. A thread answer SHALL open the thread. A refusal SHALL show the desktop's error in the New project part and open nothing. The New thread part's error SHALL stay unchanged.

#### Scenario: A create sends the form and opens the new thread

- **WHEN** the core is paired on a session of version 11 with the project P1, and the user sends `CreateProject` with base folder `/a`, name "my-app" and text "A todo app", and then a second `CreateProject` and a thread start before the answer
- **THEN** the core asks the shell for 16 random bytes once and sends exactly one `create_project` with base folder `/a`, name "my-app", text "A todo app" and the id `s-` followed by those bytes in unpadded base64url, and no `start_thread`
- **AND** the New project part is pending and the New thread part is pending
- **WHEN** the desktop answers `command_result` with that id, `ok` true and thread "P9:s1", and then a change lists the project P9 and the thread "P9:s1"
- **THEN** the core sends `subscribe` with thread "P9:s1", the New project part is not pending, and the open thread view is "P9:s1"
- **WHEN** the user sends `CreateProject` with the name "  "
- **THEN** the core sends nothing
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project a_create_sends_the_form_and_opens_the_new_thread`

#### Scenario: A refused create shows the desktop's error and opens nothing

- **WHEN** the core is paired on a session of version 11, the user sends `CreateProject` with base folder `/a` and name "taken", and the desktop answers `ok` false with the error "/a/taken already exists and is not empty."
- **THEN** the New project part shows that error and is not pending, the New thread part has no error, the core sends no `subscribe`, and no thread is open
- **WHEN** the user sends `CreateProject` again with the name "fresh"
- **THEN** the New project part has no error while the create is pending
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project a_refused_create_shows_the_error_and_opens_nothing`

### Requirement: A pending create survives a connection loss

A session end after the `create_project` went out SHALL keep the create pending with no error. The next session of version 11 or higher SHALL send the same `create_project` again with the same id. When the next session is older than version 11, or the core stops reconnecting, the core SHALL stop pending and show "Not confirmed: the connection was lost." in the New project part, and send no `create_project`.

#### Scenario: A pending create is sent again with the same id, and given up on an older desktop

- **WHEN** the core is paired on a session of version 11, the user sends `CreateProject` with base folder `/a` and name "my-app", the desktop reads the `create_project` with id X, and the desktop goes offline
- **THEN** the New project part is pending and has no error
- **WHEN** the desktop comes online and the handshake gives a new session of version 11
- **THEN** the desktop reads exactly one `create_project` on the new session, equal to the first, with id X
- **WHEN** separately a core is paired on a session of version 11, the user sends `CreateProject`, the desktop goes offline, and the next handshake finds a desktop that supports versions 1 to 10
- **THEN** the New project part is not pending and shows "Not confirmed: the connection was lost.", the New thread part has no error, and the desktop reads no `create_project` on the new session
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_project a_pending_create_is_sent_again_and_given_up_on_an_older_desktop`
