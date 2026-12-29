# git-force-guard Specification

## Purpose

Keeps agents from forcing git on their own: pi-gui asks the user before a forced `git add` or `git push` runs in any thread, and refuses it when no user can be asked.

## Requirements

### Requirement: Agents need the user's approval to force git

In every thread, pi-gui SHALL ask the user before an agent's shell command runs when any git call in it forces a `git add` or a `git push`, including in chained commands, subshells and after git's own options. The command SHALL run only when the user allows it, and the approval covers that one command. When the user refuses, or no user can be asked, no part of the command SHALL run and the agent SHALL be told why. Other git commands SHALL neither ask nor be refused.

#### Scenario: A forced command asks the user and runs only after Allow once

- **WHEN** an agent in a thread on a git project that is not a lifecycle task runs `git add -f a.md && echo staged-a`
- **THEN** a question card titled "Allow a forced git command?" offers the choices "Allow once" and "Refuse", the thread's question record shows the command and the project folder, and nothing is staged while the card is open
- **AND** after the user picks "Allow once", the command runs and `a.md` is staged
- **AND** when the agent then runs `git add --force b.md`, a new card asks again, the newest question record shows that command, and `b.md` is not staged
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "an agent's forced git command asks the user and runs only after Allow once"`

#### Scenario: A refused forced command does not run

- **WHEN** an agent runs `git add -f notes.md && echo staged` and the user picks "Refuse"
- **THEN** the agent is told that the user refused the command, nothing is staged, and `echo staged` does not run
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a refused forced git command does not run"`

#### Scenario: With no user to ask, a forced command is refused

- **WHEN** a thread that cannot show a card runs `git push --force origin main`
- **THEN** the command is refused without asking, and the reason tells the agent to ask the user to run it in their own terminal
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/git-force-guard.spec.ts --grep "a forced git command is refused when there is no user to ask"`

#### Scenario: Ordinary git commands neither ask nor are refused

- **WHEN** an agent runs `git add -A`, `git add src/file-f.ts`, `git commit -m "drop the -f flag"`, `git push -u origin HEAD`, `git push origin main` and `git fetch --force`
- **THEN** no card is shown and none of them is refused
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/git-force-guard.spec.ts --grep "ordinary git add, commit and push commands neither ask nor are refused"`

#### Scenario: Forced forms are recognised wherever they appear

- **WHEN** an agent runs `git add -f notes.md`, `git push --force origin main`, `cd repo && git -C sub add --force notes.md`, `git status; /usr/bin/git push origin +main`, `git -c core.x=y push --force-with-lease`, `(git push -uf origin topic)` and `git fetch && git push --force-if-includes origin topic`
- **THEN** each one asks the user, and the card names that command
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/git-force-guard.spec.ts --grep "forced git commands in chains, subshells or with -C ask the user"`
