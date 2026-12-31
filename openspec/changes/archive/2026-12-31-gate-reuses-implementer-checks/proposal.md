## Why

The implementer runs the scenario checks by hand before it reports. Then the gate into `pr` runs them again on the same code, because runs by hand are not recorded. In the session logs since 10 December, about 46% of the checks in that gate were repeats. These numbers are estimates.

`check_gate` already runs the same checks and records each pass. An eval compared today's implementer text with one new line that uses it. The first eval missed its bar. A second eval, on the text of pull request #334, met the same bar. `design.md` has both.

## What Changes

- The implementer's instructions get one new line: in the build stage, make the final pass over the scenario checks with `check_gate` and `stage: "pr"`, not by hand.
- One test holds that line.

Not changing: the gates, how passes are recorded, and the instructions of the other roles.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the implementer makes its final pass over the scenario checks with `check_gate`.

## Impact

- `plugins/lifecycle/prompts/implementer.md`
- `plugins/lifecycle/test/prompts.test.ts`
