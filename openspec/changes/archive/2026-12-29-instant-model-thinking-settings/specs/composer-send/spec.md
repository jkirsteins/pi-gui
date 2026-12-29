## ADDED Requirements

### Requirement: A message uses the model picked before it

Model and thinking picks of one thread SHALL apply in the order the desktop got them, from any window and from the phone. A message SHALL wait for the picks of its thread that came before it. A pick that comes after a message SHALL wait until the desktop is done with that message: its run has ended, or it was queued or refused. When such a pick fails, the message SHALL still go out, with the model the thread then has.

#### Scenario: Picks apply in order and a message waits for the picks before it

- **GIVEN** a real session with the scripted models "slow" and "fast", where reading the credentials of "slow" takes 300 ms
- **WHEN** the test picks "slow" and then "fast" without waiting
- **THEN** after both settle the session's model is "fast"
- **WHEN** the test picks "slow", sends a message and picks "fast", all without waiting
- **THEN** the message goes to "slow", and after all three settle the session's model is "fast"
- **WHEN** the test picks a model whose credentials fail and sends a message without waiting
- **THEN** the pick rejects, and the message goes to "fast"
- **Verified by:** `pnpm build:shared && node --test packages/pi-sdk-driver/test/thread-pick-order.test.mts`
