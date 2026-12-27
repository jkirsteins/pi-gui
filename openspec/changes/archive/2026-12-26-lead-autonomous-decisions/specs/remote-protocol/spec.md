## ADDED Requirements

### Requirement: The envelope carries decision entries and decision settings at version 13

`SUPPORTED_VERSIONS` SHALL be 1 to 13, and `DECISIONS_SINCE_VERSION` SHALL be 13. The envelope SHALL have the entry kind `decision` with an optional `decision` field on a transcript entry, the messages `thread_decisions_request`, `thread_decisions`, `project_decisions_request` and `project_decisions`, the thread action `set_decision` and the project action `set_decision_default`, with the JSON given in design.md, decision 7.

#### Scenario: Decision messages have the documented JSON

- **WHEN** the test serializes a transcript entry with index 3, kind `decision`, the text `Picked "Disk" on "Which store?"`, streaming false and a decision for `question` labelled "Questions", decided by `lead`, with the what `Picked "Disk" on "Which store?"`, the why "The spec names disk.", the cost "None." and the impact "Data survives a restart."
- **THEN** it is `{"index":3,"kind":"decision","text":"Picked \"Disk\" on \"Which store?\"","streaming":false,"decision":{"decision_type":"question","label":"Questions","decided_by":"lead","what":"Picked \"Disk\" on \"Which store?\"","why":"The spec names disk.","cost":"None.","impact":"Data survives a restart."}}`
- **WHEN** the test serializes a decision for `design` labelled "Design and plan approval", decided by `workflow_lead`, with the subtask "TASK-1.2 Second", the what "Approved: Approve design: A", the why "It matches the epic.", the cost "None." and the impact "TASK-1.2 starts its build."
- **THEN** it is `{"decision_type":"design","label":"Design and plan approval","decided_by":"workflow_lead","subtask":"TASK-1.2 Second","what":"Approved: Approve design: A","why":"It matches the epic.","cost":"None.","impact":"TASK-1.2 starts its build."}`
- **WHEN** the test serializes a `thread_decisions_request` for thread "w:s", a `thread_decisions` for "w:s" with the rows `question` "Questions" `ask` not pinned and `done` "Done" `lead` pinned, a `project_decisions_request` for project "p", and a `project_decisions` for "p" with the row `question` "Questions" `lead` not pinned
- **THEN** they are `{"type":"thread_decisions_request","content":{"thread":"w:s"}}`, `{"type":"thread_decisions","content":{"thread":"w:s","rows":[{"decision_type":"question","label":"Questions","value":"ask"},{"decision_type":"done","label":"Done","value":"lead","pinned":true}]}}`, `{"type":"project_decisions_request","content":{"project":"p"}}` and `{"type":"project_decisions","content":{"project":"p","rows":[{"decision_type":"question","label":"Questions","value":"lead"}]}}`
- **WHEN** the test serializes a `command` with id "c1", thread "w:s" and the action `set_decision` for `done` with the value `default`, and a `project_command` with id "c2", project "p" and the action `set_decision_default` for `merge` with the value `lead`
- **THEN** they are `{"type":"command","content":{"id":"c1","thread":"w:s","action":{"type":"set_decision","content":{"decision_type":"done","value":"default"}}}}` and `{"type":"project_command","content":{"id":"c2","project":"p","action":{"type":"set_decision_default","content":{"decision_type":"merge","value":"lead"}}}}`
- **AND** every string above parses back equal to the value it came from
- **AND** `SUPPORTED_VERSIONS` is 1 to 13 and `DECISIONS_SINCE_VERSION` is 13
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol decisions decision_messages_have_the_documented_json`
