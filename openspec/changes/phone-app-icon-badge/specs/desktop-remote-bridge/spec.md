## MODIFIED Requirements

### Requirement: The bridge keeps the phone's push token, sends pushes for it, and forgets it on revoke

The bridge SHALL save a valid `push_registration` token in the sending phone's record as `push_token`, and SHALL NOT pass the message to main. On the input `push` (thread, title, body), when the confirmed phone has a token, it SHALL send the relay a `push` with the token, the thread, `sealed` (title and body sealed for that phone and thread) and the latest `badge` count, if any. The `push` SHALL hold no readable title or body. Revoke SHALL delete the record and its token.

#### Scenario: A confirmed phone's token is saved and pushed, and revoke forgets it

- **WHEN** a phone with key B pairs and, while it waits for confirmation, sends `push_registration` with token T1, main sends `badge` with count 2, and main sends `push` for thread `w1:s1` with the title "Fix login" and the body "Approve the design?"
- **THEN** the bridge sends no `push` text to the relay, and the saved phones hold T1 as the awaiting record's `push_token`
- **WHEN** the user confirms the phone and main sends the same `push` again
- **THEN** the bridge sends the relay exactly one `push` text, whose keys are exactly `type` (`push`), `token` (T1), `thread` (`w1:s1`), `sealed` and `badge` (2)
- **AND** `sealed` opens with key B for the thread `w1:s1` to the title "Fix login" and the body "Approve the design?", and the text contains neither "Fix login" nor "Approve the design?"
- **WHEN** the phone sends `push_registration` with the token `not-hex`, then with token T2, and main sends `push` for thread `w2:s2` with the title "Fix login" and the body "Approve the design?"
- **THEN** the bridge sends one `push` text with `token` T2 and `thread` `w2:s2` whose `sealed` opens with key B for the thread `w2:s2`, and no output of the bridge is a `received` message holding `push_registration`
- **WHEN** the user revokes the phone and main sends `push` for thread `w2:s2`
- **THEN** the last saved phones hold no phone record and neither T1 nor T2, and the bridge sends no `push` text after the revoke
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it`

## ADDED Requirements

### Requirement: The bridge sends one silent update, shortly after the phone gets out of date

The bridge SHALL keep the latest `badge` count, its unsent `done` ids, and the token and badge of the last relay `push` or `badge` text; `ready` SHALL forget the last. A `push` for a thread SHALL drop that thread from the unsent ids. With a token while authenticated, when the count differs from the last sent or unsent ids exist, the bridge SHALL start a 1000 ms timer, and when it fires and this still holds, send one `badge` text with the count and at most 20 sorted ids.

#### Scenario: A badge text goes out only when the phone is still out of date after a short delay

- **WHEN** a confirmed phone with token T1 is paired, the relay connection is authenticated, and main sends `badge` 2 done `[]`
- **THEN** the bridge sends no `badge` text and starts a timer of 1000 ms, and when that timer fires it sends `{"type":"badge","token":T1,"badge":2}`
- **WHEN** main sends `badge` 2 done `[]`
- **THEN** the bridge starts no timer and sends no `badge` text
- **WHEN** main sends `badge` 3 done `[]` and, before the timer fires, `push` for thread `w1:s1`
- **THEN** the `push` text carries `badge` 3, and when the timer fires the bridge sends no `badge` text
- **WHEN** main sends `badge` 2 done `["w1:s1"]` and, before the timer fires, `push` for thread `w1:s2`
- **THEN** the `push` text carries `badge` 2, and when the timer fires the bridge sends `{"type":"badge","token":T1,"badge":2,"done":["w1:s1"]}`
- **WHEN** main sends `badge` 1 done `["w1:s2"]`, then `badge` 2 done `[]`, and, before the timer fires, `push` for thread `w1:s2`
- **THEN** the `push` text carries `badge` 2, and when the timer fires the bridge sends no `badge` text
- **WHEN** the relay connection drops, main sends `badge` 2 done `["w1:s3"]` and then `badge` 2 done `["w1:s4"]`, the bridge connects again and gets `ready`, and the badge timer fires
- **THEN** the bridge starts no badge timer and sends no `badge` text before `ready`, and sends exactly one `{"type":"badge","token":T1,"badge":2,"done":["w1:s3","w1:s4"]}` after it
- **WHEN** the relay connection drops and comes back with `ready` while main sends nothing, and the badge timer fires
- **THEN** the bridge sends exactly one `{"type":"badge","token":T1,"badge":2}`
- **WHEN** main sends `badge` 0 with 25 done ids `w9:00` to `w9:24`, and two badge timers fire one after the other
- **THEN** the first text carries `badge` 0 and the ids `w9:00` to `w9:19`, and the second carries `badge` 0 and the ids `w9:20` to `w9:24`
- **WHEN** the phone sends `push_registration` with token T2 and the badge timer fires
- **THEN** the bridge sends exactly one `{"type":"badge","token":T2,"badge":0}`
- **WHEN** the user revokes the phone and main sends `badge` 4 done `["w1:s5"]`
- **THEN** the bridge starts no badge timer and sends no `badge` text
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_badge_text_goes_out_only_when_the_phone_is_still_out_of_date_after_a_short_delay`
