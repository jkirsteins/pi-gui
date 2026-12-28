## ADDED Requirements

### Requirement: The envelope carries MCP waits and their actions from version 17

`SUPPORTED_VERSIONS` SHALL be 1 to 17, and `MCP_WAITS_SINCE_VERSION` SHALL be 17. From this version `StateSnapshot` and `StateChange` SHALL carry the thread's MCP waits in `mcp_waits`, each with its server, its state, and an optional error and sign-in link. `ThreadAction` SHALL have `mcp`, which names the wait and one of five actions: `sign_in`, `cancel_sign_in`, `finish_sign_in`, `check_again` and `skip`. The README SHALL describe this.

#### Scenario: MCP waits and their actions have the documented JSON

- **WHEN** the test serializes a wait with id "m1", server "github", state `sign_in_open` and the link `{ url: "https://a.test/authorize?state=s1", redirect: "http://127.0.0.1:5000/callback" }`, a wait with id "m2", server "down", state `failed` and the error "refused", the action `mcp` for "m1" with `sign_in`, and the same with `finish_sign_in` and the redirect "http://127.0.0.1:5000/callback?code=c0de&state=s1"
- **THEN** they are `{"id":"m1","server":"github","state":"sign_in_open","sign_in":{"url":"https://a.test/authorize?state=s1","redirect":"http://127.0.0.1:5000/callback"}}`, `{"id":"m2","server":"down","state":"failed","error":"refused"}`, `{"type":"mcp","content":{"wait":"m1","action":{"type":"sign_in"}}}` and `{"type":"mcp","content":{"wait":"m1","action":{"type":"finish_sign_in","content":{"redirect":"http://127.0.0.1:5000/callback?code=c0de&state=s1"}}}}`
- **AND** a snapshot with no wait has no `mcp_waits` key, a change with an empty list has `"mcp_waits":[]`, and each JSON parses back to an equal value
- **AND** `SUPPORTED_VERSIONS` is 1 to 17 and `MCP_WAITS_SINCE_VERSION` is 17
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol mcp_waits mcp_waits_and_their_actions_have_the_documented_json`

### Requirement: A message never shows a sign-in redirect in its debug text

The debug text of a message SHALL NOT show the `redirect` of `finish_sign_in`.

#### Scenario: The debug text of a message hides the redirect

- **WHEN** a command message with `finish_sign_in` and the redirect "http://127.0.0.1:5000/callback?code=c0de&state=s1" is printed with `{:?}` and `{:#?}`
- **THEN** neither text contains "c0de" or "callback", and both contain "RedirectUrl"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol mcp_waits the_debug_text_of_a_message_hides_the_redirect`

## MODIFIED Requirements

### Requirement: The envelope carries message ids from version 16

`SUPPORTED_VERSIONS` SHALL include 16, and `MESSAGE_ID_SINCE_VERSION` SHALL be 16. From this version the command id of `send`, `steer` and `queue` SHALL be the message id, and a desktop SHALL answer a repeated id like the first one without a second send. `TranscriptEntry` SHALL have an optional `message_id`. The README SHALL describe this.

#### Scenario: Message ids have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes a user `TranscriptEntry` with index 0, the text "hi" and the `message_id` "m-0123456789abcdef0123456789abcdef", and the same entry without a `message_id`
- **THEN** the first is `{"index":0,"kind":"user","text":"hi","streaming":false,"message_id":"m-0123456789abcdef0123456789abcdef"}`, and the second has no `message_id` key
- **AND** both parse back to equal values
- **AND** `SUPPORTED_VERSIONS` includes 16 and `MESSAGE_ID_SINCE_VERSION` is 16
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol message_ids message_ids_have_the_documented_json`
