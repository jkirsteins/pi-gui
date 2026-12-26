## Why

Many findings are not worth a backlog task. Today the out-of-scope card in a project with a backlog offers only "File a backlog task" and "Start a new thread". The only way to skip a finding is to close the card. Review NOTE findings are worse: the lead files each one as a backlog task without asking. The user then cleans up the backlog by hand.

## What Changes

- The out-of-scope card in a project with a backlog gets a third option, "Accept, no backlog task". On that pick the lead does nothing more for the finding. Closing the card still does nothing more.
- The lead no longer files review NOTE findings as backlog tasks on its own. It offers each NOTE to the user on the out-of-scope card, one card per NOTE, and acts on the pick. NOTEs are still never fixed in the pull request.
- The backlog upkeep instructions and the general backlog instructions no longer say that NOTEs or review notes always go to the backlog.
- Not changing: the out-of-scope card in a project without a backlog ("Start a new thread" / "Not now"), the handling of BLOCKING findings, and the merge and Done summaries, which already list only the backlog changes that were made.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the out-of-scope instructions for projects with a backlog offer a third option, and the lead offers each review NOTE on that card instead of filing it.

## Impact

- `plugins/lifecycle/prompts/out-of-scope.md`
- `plugins/lifecycle/prompts/lead.md` (Review section)
- `plugins/lifecycle/prompts/lead-backlog.md`
- `plugins/lifecycle/prompts/backlog.md`
- `plugins/lifecycle/test/prompts.test.ts`
- No code changes. `ask_user` and `lead_decisions` check a choice against the options the caller gives, so the new option needs no code.
