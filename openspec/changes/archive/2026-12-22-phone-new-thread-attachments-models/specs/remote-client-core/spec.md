## ADDED Requirements

### Requirement: The New thread part holds the chosen project's models and thinking levels

When the shell chooses a project, the core SHALL ask for its New thread options on version 6 or higher and in the demo. The New thread part SHALL list the chosen project's models with the default marked, its thinking levels, its default level, and whether attaching is possible. An answer for another project SHALL be ignored. Below version 6 the core SHALL ask nothing and offer none of these. Details are in design.md, decision 4.

#### Scenario: New thread options follow the chosen project

- **WHEN** the core is paired on a session of version 6, the desktop sends a snapshot with the projects P1 and P2, and the shell chooses P1
- **THEN** the core sends `new_thread_options_request` for P1
- **WHEN** the desktop answers `new_thread_options` for P1 with the models "anthropic" / "claude-x" "Claude X" and "anthropic" / "claude-b" "Claude B", the default model "anthropic" / "claude-x", the thinking levels "low" and "high" and the default thinking level "high"
- **THEN** the New thread part lists those two models in that order, only "claude-x" marked as the default, the thinking levels "low" and "high", the default thinking level "high", and attaching is possible
- **WHEN** the shell chooses P2, and the desktop then answers a second `new_thread_options` for P1
- **THEN** the core sends `new_thread_options_request` for P2, and the New thread part lists no models and no thinking levels
- **WHEN** a core is paired on a session of version 5 and the shell chooses P1
- **THEN** it sends no `new_thread_options_request`, and its New thread part lists no models and no thinking levels and attaching is not possible
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread new_thread_options_follow_the_chosen_project`

### Requirement: A start uploads its attachments and then sends its picks

The New thread part SHALL hold its own attachments. A start SHALL upload them like a composer send, with its id as the command and no thread, then send `start_thread` with the upload ids and, on version 6 or higher, the picks. It SHALL be pending with the upload progress meanwhile. A refused upload or a lost connection SHALL send no `start_thread`, show the error and give the attachments back. Details are in design.md, decision 4.

#### Scenario: A start with attachments uploads them and then starts with the picks

- **WHEN** the core is paired on a session of version 6 with the projects P1, the shell chooses P1, adds the image "a.png" (3 bytes) and the file "n.txt" (60000 bytes) to the New thread part, adds the file "x.txt" and removes it again
- **THEN** the New thread part lists "a.png" and "n.txt" and nothing else, and the open thread's composer has no attachment
- **WHEN** the shell starts a thread in P1 with environment local, the text "", the model "anthropic" / "claude-b" and the thinking level "low"
- **THEN** the core sends `upload_start` "c1-0" with command "c1", no thread, kind image, name "a.png" and size 3, and its chunk, and the New thread part is pending with the upload "1 of 2"
- **WHEN** the desktop answers `upload_result` "c1-0" `ok` true, the core sends "c1-1" in two chunks, and the desktop answers `upload_result` "c1-1" `ok` true
- **THEN** the core sends one `start_thread` with id "c1", project "P1", environment `local`, kind `spec`, text "", model "anthropic" / "claude-b", thinking level "low" and the attachments "c1-0" and "c1-1"
- **WHEN** the desktop answers `command_result` "c1" `ok` true with thread "P1:s9"
- **THEN** the core opens "P1:s9", and the New thread part has no attachment and no upload
- **WHEN** the shell adds the file "big.txt", starts a thread, and the desktop answers its `upload_result` `ok` false with "big.txt: File is larger than 25 MB."
- **THEN** the core sends no `start_thread`, and the New thread part is not pending, shows that error and lists "big.txt"
- **WHEN** the shell starts again and the connection is lost before the upload ends
- **THEN** the core sends no `start_thread`, and the New thread part is not pending, shows "Not sent: the connection was lost." and lists "big.txt"
- **WHEN** a core paired on a session of version 5 starts a thread in P1 with the text "Hi", the model "anthropic" / "claude-b" and the thinking level "low"
- **THEN** it sends `start_thread` with no model, no thinking level and no attachments
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core new_thread a_start_with_attachments_uploads_them_and_then_starts_with_the_picks`
