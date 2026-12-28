## ADDED Requirements

### Requirement: A message uses the model picked before it

Model and thinking picks of one thread SHALL apply in the order the desktop got them, from any window and from the phone. A message SHALL wait for the picks of its thread that came before it. When such a pick fails, the message SHALL still go out, with the model the thread then has.

#### Scenario: Picks apply in order and a message waits for the picks before it

- **GIVEN** a real session with the scripted models "slow" and "fast", where reading the credentials of "slow" takes 300 ms
- **WHEN** the test picks "slow" and then "fast" without waiting
- **THEN** after both settle the session's model is "fast"
- **WHEN** the test picks "slow" and sends a message without waiting
- **THEN** the message goes to "slow"
- **WHEN** the test picks a model whose credentials fail and sends a message without waiting
- **THEN** the pick rejects, and the message goes to "slow"
- **Verified by:** `pnpm build:shared && node --test packages/pi-sdk-driver/test/thread-pick-order.test.mts`
