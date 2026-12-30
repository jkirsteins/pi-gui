## ADDED Requirements

### Requirement: Large images are asked for with a flag from version 18

`SUPPORTED_VERSIONS` SHALL be 1 to 18, and `LARGE_IMAGES_SINCE_VERSION` SHALL be 18. From this version `image_request` SHALL have an optional `large` flag, and an `image_page` at offset 0 with no data and a `total` above `MAX_IMAGE_BYTES` SHALL mean that the image is only sent when asked for with that flag. The README SHALL describe this and the copies.

#### Scenario: The large flag has the documented JSON and older JSON is unchanged

- **WHEN** the test serializes an `image_request` for thread "t", the file "/tmp/a.gif", offset 0 and attempt 1, once without `large` and once with `large` true
- **THEN** they are `{"type":"image_request","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.gif"}},"offset":0,"attempt":1}}` and the same with `"large":true` at the end of `content`, and each parses back equal
- **AND** `SUPPORTED_VERSIONS` is 1 to 18 and `LARGE_IMAGES_SINCE_VERSION` is 18
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol large_images the_large_flag_has_the_documented_json`

## MODIFIED Requirements

### Requirement: The envelope carries MCP waits and their actions from version 17

`SUPPORTED_VERSIONS` SHALL include 17, and `MCP_WAITS_SINCE_VERSION` SHALL be 17. From this version `StateSnapshot` and `StateChange` SHALL carry the thread's MCP waits in `mcp_waits`, each with its server, its state, and an optional error and sign-in link. `ThreadAction` SHALL have `mcp`, which names the wait and one of five actions: `sign_in`, `cancel_sign_in`, `finish_sign_in`, `check_again` and `skip`. The README SHALL describe this.

#### Scenario: MCP waits and their actions have the documented JSON

- **WHEN** the test serializes a wait with id "m1", server "github", state `sign_in_open` and the link `{ url: "https://a.test/authorize?state=s1", redirect: "http://127.0.0.1:5000/callback" }`, a wait with id "m2", server "down", state `failed` and the error "refused", the action `mcp` for "m1" with `sign_in`, and the same with `finish_sign_in` and the redirect "http://127.0.0.1:5000/callback?code=c0de&state=s1"
- **THEN** they are `{"id":"m1","server":"github","state":"sign_in_open","sign_in":{"url":"https://a.test/authorize?state=s1","redirect":"http://127.0.0.1:5000/callback"}}`, `{"id":"m2","server":"down","state":"failed","error":"refused"}`, `{"type":"mcp","content":{"wait":"m1","action":{"type":"sign_in"}}}` and `{"type":"mcp","content":{"wait":"m1","action":{"type":"finish_sign_in","content":{"redirect":"http://127.0.0.1:5000/callback?code=c0de&state=s1"}}}}`
- **AND** a snapshot with no wait has no `mcp_waits` key, a change with an empty list has `"mcp_waits":[]`, and each JSON parses back to an equal value
- **AND** `SUPPORTED_VERSIONS` includes 17 and `MCP_WAITS_SINCE_VERSION` is 17
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol mcp_waits mcp_waits_and_their_actions_have_the_documented_json`
