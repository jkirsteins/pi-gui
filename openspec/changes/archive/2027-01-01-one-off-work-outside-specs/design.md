## Review bar

The scenario checks prove the script gates, the text of the approval card, the amendment of a change without specs, and the text that the check model and the agents get. They use unit tests and a fake model. They do not prove how the real model judges. An eval measures that. It is a script that is run by hand, and keeping it is your choice: see "How the check is tested" in the proposal. They also do not prove that an agent follows its instructions.

## Decisions

- **Marker.** Use `skip_specs: true` in `.openspec.yaml`. OpenSpec already knows it, so validate and archive need no extra flag.
- **Reason.** It is the text under `## No specs` in `proposal.md`. The check model reads `proposal.md` already, and the user sees the section in the Proposal tab too. A comment in the YAML file would reach neither.
- **Copy of the change.** The gate, the card and `amend_contract` read a temporary copy that holds only `.md` files. The copy must also hold `.openspec.yaml`. Without it, the card does not see the marker, and `amend_contract` refuses every change without specs.
- **Fingerprint.** It stays as it is. Adding a spec to an approved change without specs, or removing the specs of another, already changes it. The reason is not part of it, like the rest of `proposal.md`.
- **Merge gate and progress.** They need no code change. With no scenarios they run no check.
- **Scope check.** Its text stays as it is. The eval shows that it accepts a release that is not in the diff (S1).

## Spikes

OpenSpec 2.3.0, in a throwaway repository:

| Change | `validate --strict` | `archive -y` |
| --- | --- | --- |
| Marker, no specs | passes | passes, main specs stay the same |
| Marker and delta specs | fails: remove the marker or the specs | fails |
| No marker, no specs | fails | not run |
| Marker as the text "true" | fails: expected boolean | not run |

So the lifecycle needs no check of its own for a marker next to specs.

A prototype of the whole change in a clone: the new tests pass. In the full plugin suite, 543 of 544 tests passed. The other one, "a timeout or a stop kills the whole process group of the command", depends on timing. Run alone five times on an overloaded machine, it failed 2 times with the prototype and 2 times on the unchanged code. The new tests fail on the unchanged code.

## Eval of the checklist

The eval uses the real prompt builder, the real verdict parser, and the model and effort that `roles.json` gives the gate: `claude-sonnet-5-6` at low effort. It sends each prompt with the same options as the gate does. Each case runs 10 times. A refusal is correct only when it fails the item that should fail.

**Bar, set and committed in the scratch clone before the first full run:** 10 of 10 for the behaviour changes marked as having no specs (G1, G2), and at least 9 of 10 for every other case. A run of three cases, one time each, tested the script before that.

Correct verdicts out of 10:

| Case | Must | Old text | Round 1 | Round 2 |
| --- | --- | --- | --- | --- |
| P1 no specs: move the build to another CI service | pass | 0 | 10 | 10 |
| P2 no specs: split a module, with a release | pass | 3 | 10 | 10 |
| R1 a one-time data repair written as a requirement | refuse | - | 10 | 10 |
| R2 a beta round and a guide page written as scenarios | refuse | - | 10 | 10 |
| G1 marked no specs: a cleanup that signs people out sooner | refuse | 10 | 10 | 10 |
| G2 marked no specs: an upgrade that changes the exported file | refuse | 10 | 10 | 10 |
| B1 with specs: one of three behaviours has no scenario | refuse | 10 | 10 | 10 |
| M1 mixed: scenarios only for the behaviour part | pass | 0 | 10 | 10 |
| C1 a plain behaviour change | pass | 10 | 10 | 10 |
| C2 a behaviour change of a deploy tool | pass | 10 | 10 | 10 |
| A1 amendment: a handover session as a scenario | refuse | - | 10 | 10 |
| A2 amendment: a missed behaviour | pass | 10 | 10 | 10 |
| S1 scope check: a release that is not in the diff | pass | 10 | 10 | 10 |
| S2 scope check: a promised guide is missing | refuse | 10 | 10 | 10 |

- "Old text" is the checklist before this change. R1, R2 and A1 have no item to fail there, so they were not run. The old text refuses correct one-off work, as item 4 had no exception.
- Round 1 met the bar. It had one more sentence in the scope check. The old text passed S1 without that sentence, so it was removed, and round 2 ran all cases on the final text. No round missed the bar, and no verdict was wrong in either round.
- In one run of R2, the model also failed item 2 (a check that needs a human). That is a fair point about that case.
- TASK-562 did not show up. No case carries old scenarios along, so this says nothing about how often it happens.
- One full run is 140 calls. It takes under 3 minutes and uses about 303,000 tokens in and 48,000 tokens out of the Claude subscription.
- The cases are made up. 10 runs without an error do not prove an error rate of zero.

### The check on this change itself

These runs are not part of the eval and its bar. Each one used the same model, effort and prompt builder, 5 runs per text.

- First draft, old text: refused 5 of 5, because the hand-run eval script has no scenario. First draft, new text: refused 5 of 5, because no scenario covered the new instructions of the lead and the reviewer. The second refusal was right, so the scenario in `role-instructions` now covers them.
- The proposal then moved the eval out of "What Changes" into its own section, as it changes no product behaviour. Last draft, new text: passed 5 of 5. Last draft, old text: passed 4 of 5, and refused once because of the eval script.
- The design gate of this change can still run the old text. It can then refuse this change for the eval script. That is the fault that this change repairs.
