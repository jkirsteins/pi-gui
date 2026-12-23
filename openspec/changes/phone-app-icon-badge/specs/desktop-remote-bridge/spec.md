## MODIFIED Requirements

### Requirement: The bridge keeps the phone's push token, sends pushes for it, and forgets it on revoke

The bridge SHALL save the token of a valid `push_registration` in the sending phone's record as `push_token`, and SHALL NOT pass the message to main. On the input `push` (thread id, title, body, badge), when the confirmed phone has a token, it SHALL send the relay a `push` with the token, the thread id, `sealed`, the title and body sealed for that phone and thread, and `badge`. The `push` SHALL hold no readable title or body. Revoke SHALL delete the record and its token.

#### Scenario: A confirmed phone's token is saved and pushed, and revoke forgets it

- **WHEN** a phone with key B pairs and, while it waits for confirmation, sends `push_registration` with token T1, and main sends `push` for thread `w1:s1` with the title "Fix login", the body "Approve the design?" and the badge 2
- **THEN** the bridge sends no `push` text to the relay, and the saved phones hold T1 as the awaiting record's `push_token`
- **WHEN** the user confirms the phone and main sends the same `push` again
- **THEN** the bridge sends the relay exactly one `push` text, whose keys are exactly `type` (`push`), `token` (T1), `thread` (`w1:s1`), `sealed` and `badge` (2)
- **AND** `sealed` opens with key B for the thread `w1:s1` to the title "Fix login" and the body "Approve the design?", and the text contains neither "Fix login" nor "Approve the design?"
- **WHEN** the phone sends `push_registration` with the token `not-hex`, then with token T2, and main sends `push` for thread `w2:s2` with the title "Fix login", the body "Approve the design?" and the badge 2
- **THEN** the bridge sends one `push` text with `token` T2 and `thread` `w2:s2` whose `sealed` opens with key B for the thread `w2:s2`, and no output of the bridge is a `received` message holding `push_registration`
- **WHEN** the user revokes the phone and main sends `push` for thread `w2:s2`
- **THEN** the last saved phones hold no phone record and neither T1 nor T2, and the bridge sends no `push` text after the revoke
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it`

## ADDED Requirements

### Requirement: The bridge sends one silent update whenever the phone is out of date

The bridge SHALL keep the latest count from the inputs `badge` and `push`, the unsent `done` ids of `badge` inputs, and the token and badge of the last relay `push` or `badge` text. After each input, when the relay connection is authenticated and the confirmed phone has a token, and the count differs from the last sent badge for that token or unsent `done` ids exist, it SHALL send one `badge` text with the count and at most 20 sorted `done` ids. Otherwise it SHALL send none.

#### Scenario: A badge text goes out only when the phone is out of date

- **WHEN** a confirmed phone with token T1 is paired, the relay connection is authenticated, and main sends, in order: `badge` 2 done `[]`; `badge` 2 done `[]`; `push` for thread `w1:s1` with the badge 3; `badge` 3 done `[]`; `badge` 2 done `["w1:s1"]`; `badge` 2 done `["w1:s2"]`
- **THEN** the bridge sends exactly these badge-carrying texts in order: `{"type":"badge","token":T1,"badge":2}`; a `push` with `badge` 3; `{"type":"badge","token":T1,"badge":2,"done":["w1:s1"]}`; `{"type":"badge","token":T1,"badge":2,"done":["w1:s2"]}`
- **WHEN** the relay connection drops, main sends `badge` 1 done `["w1:s3"]` and then `badge` 1 done `["w1:s4"]`, and the bridge connects again and gets `ready`
- **THEN** the bridge sends no `badge` text before `ready` and exactly one `{"type":"badge","token":T1,"badge":1,"done":["w1:s3","w1:s4"]}` after it
- **WHEN** main sends `badge` 0 with 25 done ids `w9:00` to `w9:24`, and then the bridge handles one heartbeat timer
- **THEN** the first text carries `badge` 0 and the ids `w9:00` to `w9:19`, and the text after the heartbeat carries `badge` 0 and the ids `w9:20` to `w9:24`
- **WHEN** the phone sends `push_registration` with token T2
- **THEN** the bridge sends exactly one `{"type":"badge","token":T2,"badge":0}`
- **WHEN** the user revokes the phone and main sends `badge` 4 done `["w1:s5"]`
- **THEN** the bridge sends no `badge` text
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_badge_text_goes_out_only_when_the_phone_is_out_of_date`
