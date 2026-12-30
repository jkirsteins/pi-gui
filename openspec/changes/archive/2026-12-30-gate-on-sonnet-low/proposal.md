# Proposal

## Why

The gate check runs about 50 times a day on Opus. A cheaper model can do this work at about half the cost. The effort in the role table also never reaches the model, so the gate runs at a default effort.

We replayed 106 past checks. The reference is the set of checks where the recorded verdict and a fresh Opus medium run agree: 27 failed and 54 passed. The bar, set before the run, was 90% on each side.

| Model and effort | Failed the bad checks | Passed the good checks | Mean cost per check, list price |
| --- | --- | --- | --- |
| Sonnet 5.6 low | 25 of 27 | 49 of 54 | $0.042 |
| Haiku 5.5 medium | 26 of 27 | 31 of 54 | about $0.003 |
| Opus 5.6 medium | reference | reference | $0.080 |

Sonnet low meets the bar, but only just. Haiku does not meet it.

## What Changes

- The design, scope and contract-change checks run on `claude-bridge/claude-sonnet-5-6` at low effort.
- The gate call sends its effort in the option that the Claude bridge reads.

The checklist, the prompt, the pass and fail rules and the number of model calls stay the same.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-models`: the gate's model and effort in the role table.
- `gate-runs`: a gate call carries the role table's gate model and effort.

## Impact

- `plugins/lifecycle/roles.json`, entry `gate`.
- `plugins/lifecycle/extensions/lifecycle.ts`, function `gateAgent`.
- The tests `roles.test.ts` and `lifecycle-gate-runs.test.ts`, and the test helper `support/harness.ts`.
