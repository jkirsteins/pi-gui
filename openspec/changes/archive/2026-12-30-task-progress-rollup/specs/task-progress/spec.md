## ADDED Requirements

### Requirement: Short progress forms come from the same facts as the progress line

`progressShort(state, facts, now, withStage)` SHALL join with ` - `, leaving out unknown parts: the time in stage (after the stage label when `withStage`); in a Spec task in build or later, `<passing>/<total> pass` or `not checked yet`; `commit <age> ago`; and `quiet <age>`. It SHALL leave out gate tries and the loop text. `loopText(facts)` SHALL return the full line's repeat-failure part, or nothing. The full line SHALL not change.

#### Scenario: The short forms and the loop text agree with the full line

- **WHEN** the facts give the full line `Stage: Build 2h 05m | Scenarios 2/4 pass, 1 not checked (12m ago) | Last commit 40m ago | Gate tries 2 | Quiet 12m`
- **THEN** the short form without the stage is exactly `2h 05m - 2/4 pass - commit 40m ago - quiet 12m`, and with the stage exactly `Build 2h 05m - 2/4 pass - commit 40m ago - quiet 12m`, and `loopText` gives nothing
- **AND** with no counting run, the scenarios part of the short form is `not checked yet`
- **AND** for the same task in design entered 3 minutes ago, the short form with the stage is exactly `Design 3m - commit 40m ago - quiet 3m`
- **AND** without `stageEnteredAt`, the short form with the stage starts with `Build - ` and the one without starts with `2/4 pass - `
- **AND** with two checks that each failed on 3 code versions, `loopText` is exactly the full line's last part, which starts with `Failed on 3 code versions, no pass since: ` and ends with ` (+1 more)`, and neither short form contains `Failed`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/progress.test.ts "the short forms and the loop text agree with the full line"`
