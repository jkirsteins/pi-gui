## Why

The user should decide what happens to each finding. Today the cards force a finding out of the current work: the card in a project with a backlog offers only "File a backlog task" and "Start a new thread", and the card in a project without a backlog offers only "Start a new thread" and "Not now". Review NOTE findings are worse: the lead files each one as a backlog task without asking.

Two kinds of findings fit none of these options:

- Some findings are not worth tracking. The only way to skip one is to close the card, and the user cleans up filed NOTEs in the backlog by hand.
- Some findings are small or closely tied to the work. They are best fixed in the current task instead of being deferred, in projects with or without a backlog. Today no card offers that.

## What Changes

- The out-of-scope card in a project with a backlog gets a third option, "Accept, no backlog task". On that pick the lead does nothing more for the finding. Closing the card still does nothing more.
- The lead no longer files review NOTE findings as backlog tasks on its own. It offers each NOTE to the user on the out-of-scope card, one card per NOTE, and acts on the pick. A NOTE is fixed in the pull request only after "Fix it in current scope".
- The same card gets a fourth option, "Fix it in current scope". The card in a project without a backlog gets it too. The finding then joins the task through the contract: the lead sends it to the designer, and the user approves the changed contract (back to design from build, pr or merge, `amend_contract` in review). The designer accepts such a finding without a blocking rule.
- The backlog upkeep instructions and the general backlog instructions no longer say that NOTEs or review notes always go to the backlog.
- Not changing: the "Start a new thread" and "Not now" options of the out-of-scope card in a project without a backlog (it gets only "Fix it in current scope"), the handling of BLOCKING findings, and the merge and Done summaries, which already list only the backlog changes that were made.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the out-of-scope instructions for projects with a backlog offer a third option, and the lead offers each review NOTE on that card instead of filing it, and a finding picked for the current scope goes through the contract.

## Impact

- `plugins/lifecycle/prompts/out-of-scope.md`
- `plugins/lifecycle/prompts/lead.md` (Review section, new Findings in scope section)
- `plugins/lifecycle/prompts/designer.md` (Review findings section)
- `plugins/lifecycle/prompts/lead-backlog.md`
- `plugins/lifecycle/prompts/backlog.md`
- `plugins/lifecycle/test/prompts.test.ts`
- No code changes. `ask_user` and `lead_decisions` check a choice against the options the caller gives, so the new option needs no code.
