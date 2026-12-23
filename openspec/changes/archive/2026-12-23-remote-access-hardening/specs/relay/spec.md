## ADDED Requirements

### Requirement: The relay limits hold with 100 rooms in parallel

With 100 rooms busy at the same time in one relay, each room SHALL still forward only its own frames, unchanged and in order, and the frame size and rate limits SHALL still close each client that breaks them, without affecting the other rooms. The relay README SHALL record the result of the last load test run.

#### Scenario: 100 rooms in parallel keep their frames apart and the limits hold

- **WHEN** one development relay runs in the local Workers runtime, and the test pairs 100 rooms in parallel, each with a desktop that has its own relay key and a phone with the development proof, numbered 0 to 99, and every desktop and phone sends `ping` every 5 seconds, as the real clients do
- **THEN** in every room, 40 frames of 1000 bytes from the phone and 40 from the desktop, sent at once and each carrying its room number and sequence number in its first 8 bytes, all arrive at the other side of the same room, unchanged and in order, and no other binary frame arrives there
- **AND** in every room whose number modulo 3 is 0, the phone then sends one 65536-byte frame: the relay closes that phone with code 4413 and reason `frame too large`, and its desktop gets `phone-left` and no binary frame
- **AND** in every room whose number modulo 3 is 1, after a wait of 2 seconds, the phone sends 200 one-byte frames at once: the relay closes that phone with code 4429 and reason `rate limited`, and its desktop gets at least 90 and fewer than 200 of those frames before `phone-left`
- **AND** after those closes, every room whose number modulo 3 is 2 exchanges 40 more frames each way, which all arrive as above, and none of its sockets is closed
- **AND** the test prints one line that starts with `RELAY_LOAD_OK rooms=100 ` and gives the milliseconds of the pairing, forwarding and limit steps
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/load.test.mjs "100 rooms in parallel keep their frames apart and the frame size and rate limits hold"`

#### Scenario: The relay README records the load test result

- **WHEN** the readme test reads `apps/relay/README.md`
- **THEN** it has a level-2 section "Load test" that contains a date in the form `YYYY-MM-DD` and the command `node apps/relay/test/load.test.mjs` in a code block
- **AND** the code block right after that command block has a line that starts with `RELAY_LOAD_OK rooms=100 `
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/readme.test.mjs "the readme records a load test run of 100 rooms"`
