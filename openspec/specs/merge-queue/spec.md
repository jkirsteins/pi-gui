# merge-queue Specification

## Purpose

A local merge queue in the desktop app. It merges approved tasks one at a time per repository and base branch, so each task updates its branch, runs CI and fixes conflicts once instead of again after every other merge.

A **lane** is the tasks of one repository and base branch. The **head** is the one task of a lane that is being updated, checked or merged. A **check** is a required check. A task is **green** when every check passed. The **base tip** is the newest commit of the base branch. A **fixing** task is outside the lane's order until its pull request is ready again. To **eject** a task is to make it fixing: it stays approved, its lead gets one message and one eject notice is raised.

## Requirements

### Requirement: A merge approval joins its lane at the back

When a lead's lifecycle plugin reports a merge approval, the queue SHALL add the task at the back of the lane of its pull request's repository and base branch. A task already in the queue SHALL keep its place.

#### Scenario: A new approval

- **WHEN** a task is approved
- **THEN** it joins the back of its own lane

#### Scenario: A second approval of a queued task

- **WHEN** a queued task is approved again
- **THEN** it keeps its place

### Requirement: Lanes work side by side, one head each

Each lane SHALL have at most one head, and lanes SHALL work at the same time. In one pass each head SHALL make at most one step.

#### Scenario: Several lanes have work

- **WHEN** tasks of different repositories or bases are queued
- **THEN** each lane has its own head, and the other tasks of a lane wait

### Requirement: The head is the first task that can go next

The head SHALL be the first green task of a lane in join order, or, when none is green, the first waiting task whose branch lacks the base tip.

#### Scenario: A green task waits behind a red one

- **WHEN** the first task has a failed check and a later one is green, and neither holds the base tip
- **THEN** the green one is the head, and the red one waits without a message

#### Scenario: No task is green

- **WHEN** no task is green and a waiting task with a failed check lacks the base tip
- **THEN** it is the head and is asked to update, and no check is run again

#### Scenario: A conflicting task is behind the head

- **WHEN** a task behind the head conflicts with the base
- **THEN** it keeps its place and is not asked to update until it is the head

### Requirement: A head behind its base is told to update

A head whose branch lacks the base tip, also one that conflicts with it, SHALL go to updating, and its lead alone SHALL get one update message. It SHALL say that the task is at the head of the merge queue, to merge `origin/<base>` into the branch, never to rebase or force-push, and to run no local checks, because CI on the pushed commit is the check.

#### Scenario: A head lacks the base tip

- **WHEN** the head's branch is behind or conflicting
- **THEN** its lead gets that message once

### Requirement: The queue's messages come from pi-gui

A message of the queue SHALL show in the lead's thread as a message from pi-gui.

#### Scenario: A lead is told to update

- **WHEN** the update message arrives
- **THEN** the lead's transcript shows it as from pi-gui

### Requirement: A head is merged only at the tested commit

A head that holds the base tip SHALL go to checks, and to merging when every check passed. Its lead SHALL then get one message to merge with `gh pr merge <pr> --merge --match-head-commit <commit>`.

#### Scenario: Every check passed

- **WHEN** the head holds the base tip and its checks passed
- **THEN** it is at merging and its lead gets the merge message for that commit

### Requirement: The lead confirms the base tip before it merges

The merge message SHALL give the expected base tip, say to read the current one with `git ls-remote origin refs/heads/<base>`, and say not to merge when they differ.

#### Scenario: The base moved after the checks

- **WHEN** the lead reads another base tip than the message gives
- **THEN** the message tells it not to merge

### Requirement: The queue never merges or edits code

The queue SHALL never edit code, and SHALL never run a merge, a push or a git command.

#### Scenario: Two tasks merge one after the other

- **WHEN** a lane works through two tasks
- **THEN** each lead does its own update and merge, and the second updates once

### Requirement: A push or a base move at the head starts its checks again

While the head is at checks or merging, a new head commit that holds the base tip SHALL restart the checks for that commit. A base tip that its branch does not hold SHALL send it back to updating with one update message that says the base moved and not to merge.

#### Scenario: The head gets a new commit

- **WHEN** a head at merging gets a new commit that holds the base tip
- **THEN** it is at checks for that commit, and its lead gets no message until the checks passed

#### Scenario: The base moves

- **WHEN** the base tip moves to a commit the head lacks
- **THEN** the head is at updating and its lead gets the "base moved" message

### Requirement: A waiting task whose checks may still pass keeps its place

A waiting task whose checks still run, or whose failed checks ran without the base tip, SHALL keep its place, and a green task behind it SHALL become the head before it.

#### Scenario: A green task is behind a running one

- **WHEN** the head is done and the next task's checks still run
- **THEN** the later green task is the head, and the running one keeps its place without a message

### Requirement: A failed check of the head is re-run once

When a check of the head's tested commit fails, the queue SHALL re-run its GitHub Actions run once with `gh run rerun <run> --failed`, in the repository of that run, and the old failed jobs SHALL count as pending.

#### Scenario: A check fails the first time

- **WHEN** a check of the head fails
- **THEN** its run is re-run once, the head stays and its lead gets no message

#### Scenario: The old failed job is still reported

- **WHEN** GitHub still reports the job that failed before the re-run
- **THEN** nothing happens

### Requirement: A head that still fails is ejected to fixing CI

When a new job fails, a failed check has no run, or the re-run is refused, the queue SHALL eject the head to fixing CI, and the lane SHALL go on in the same pass. The message SHALL name the failed checks and the commit, say that the task stays approved, not to merge, and to fix the cause, or re-run the check when its cause is outside the code.

#### Scenario: The re-run job fails too

- **WHEN** a new job of the re-run fails
- **THEN** the head is ejected and the next task becomes the head

#### Scenario: A check has no run

- **WHEN** a failed commit status has no run to re-run
- **THEN** the head is ejected and no re-run is asked

#### Scenario: The re-run is refused

- **WHEN** GitHub refuses the re-run
- **THEN** the head is ejected and the message says the re-run was refused

### Requirement: Time limits eject a stuck head

The queue SHALL eject a head that stays 30 minutes at updating (to fixing the update with base), 60 minutes at checks (to fixing CI) or 30 minutes at merging (to fixing the merge), counted from the start of the step. The message SHALL give the limit. A re-run or a new tested commit SHALL start the checks step again.

#### Scenario: A step takes too long

- **WHEN** a head passes the limit of its step
- **THEN** it is ejected to the fixing of that step

#### Scenario: The limit is not reached

- **WHEN** the step is shorter than its limit
- **THEN** the head stays

### Requirement: A check time-out names the checks that did not end

When a check did not end within the 60 minutes, the message SHALL name it, also when GitHub never reported it.

#### Scenario: A required check never appears

- **WHEN** a required check is never reported and the head passes 60 minutes
- **THEN** the message names that check

### Requirement: An ejected task rejoins at the back when its pull request is ready again

A fixing task SHALL stay in the queue, approved, without a position. When its pull request is green again, the queue SHALL put it at the back of its lane as waiting, with no message to its lead and no new approval from the user.

#### Scenario: The checks pass again

- **WHEN** a fixing task's checks all pass
- **THEN** it waits at the back of its lane and gets no message

#### Scenario: The checks still fail

- **WHEN** a check still fails
- **THEN** it stays fixing

### Requirement: An update ejection rejoins only without conflicts

A task ejected because its update took too long SHALL count as green again only when its checks passed and GitHub reports its branch mergeable, so it does not go back to the head while it still conflicts.

#### Scenario: Checks pass but the branch conflicts

- **WHEN** such a task's checks passed and its branch conflicts
- **THEN** it stays fixing with no new message or notice

#### Scenario: The branch no longer conflicts

- **WHEN** its checks passed and it is mergeable
- **THEN** it rejoins its lane

### Requirement: An update ejection asks for the update to be finished

The update message SHALL say that a task that takes too long finishes the update outside the lane's order. The eject message SHALL say the task stays approved, to finish the update the queue asked for by merging the base branch in, with no local checks, and that it rejoins when the branch no longer conflicts and its checks pass.

#### Scenario: An update times out

- **WHEN** a head passes 30 minutes at updating
- **THEN** its lead is told to finish the update, not to fix a cause

### Requirement: A lane pauses after 3 ejects in a row

A lane SHALL count the ejects of its head since its last merge. At 3 it SHALL pause: it picks no head and stays listed with the text "Paused after 3 ejects in a row" until the user resumes it or an eject is taken off the count. A merge SHALL set the count to 0.

#### Scenario: Three heads are ejected in a row

- **WHEN** the third eject happens with no merge between
- **THEN** the lane is paused and the waiting tasks get no message

#### Scenario: A merge happens in between

- **WHEN** a head merges after an eject
- **THEN** the count is 0

### Requirement: Resume restarts a paused lane

Resume SHALL clear the pause and the count.

#### Scenario: The user resumes

- **WHEN** the user resumes a paused lane
- **THEN** it picks a head again

### Requirement: A task that rejoins a paused lane waits

A fixing task that is green again SHALL rejoin a paused lane as waiting, not as its head.

#### Scenario: A fixing task turns green during the pause

- **WHEN** it turns green while the lane is paused
- **THEN** it waits

### Requirement: A task leaves the queue when it is removed, finished or archived

A task, waiting, at the head or fixing, SHALL leave the queue when the user removes it, its pull request is merged or closed, its task is not at monitor or records no merge approval for its pull request, or its thread is archived. A merged head SHALL count as a merge even when its task left monitor. A head that leaves SHALL let the next head start in the same pass.

#### Scenario: A task is finished, closed or archived

- **WHEN** a task's pull request is merged or closed, its task left monitor or lost its approval, or its thread is archived
- **THEN** it leaves the queue and its lead gets no command

#### Scenario: The head leaves

- **WHEN** the head leaves
- **THEN** the next head starts in the same pass

### Requirement: Removing a task clears its approval

Only a task the user removes SHALL get the command `/lifecycle-merge-queue-left removed` in its lead, which clears its approval.

#### Scenario: The user removes a task

- **WHEN** the user removes a task
- **THEN** its lead runs the command once and the task is gone from the queue

### Requirement: The queue survives a restart

The queue SHALL save its lanes, tasks and last merges, with their checks and re-runs, to `merge-queue.json` in the app's data folder after each change, and load them at start. Time while the app was closed SHALL NOT count toward a time limit.

#### Scenario: The app restarts later

- **WHEN** the app starts hours later
- **THEN** lanes, order, steps, re-runs and pauses are as saved, and no head is ejected for the time the app was closed

### Requirement: An older queue file loads

A file without the key `merged` or other newer keys SHALL load, with an empty merged list, and the file version SHALL stay 1.

#### Scenario: A file from an older version

- **WHEN** an older file is loaded and saved again
- **THEN** it holds the same lanes and tasks as version 1

### Requirement: A broken queue file turns the queue off

A file that does not decode, such as one with a value of the wrong type or a merged record without a pull request number, SHALL turn the queue off and stay unchanged. Each join SHALL then get the leave command with `off` and a reason that names the file.

#### Scenario: A broken file and an approval

- **WHEN** the file does not decode and a task is approved
- **THEN** the file is unchanged, there is no lane, and the lead is told the queue is off and why

### Requirement: An approved task's row and thread say it is approved for merge and what it does

While a task is in the queue, its lead's row SHALL show the stage pill "Queued" in place of its title's stage, and no ready mark, because the task waits for the queue and not for the user. No other row SHALL show the pill.

#### Scenario: A queued lead

- **WHEN** a lead titled with the stage Ready or Merge is in the queue and its pull request is not merged
- **THEN** it shows "Queued" and is not marked ready

#### Scenario: A lead that is not queued

- **WHEN** a lead titled with the stage Ready is not in the queue, its pull request is not merged, and its row has no mark that goes before the ready mark
- **THEN** it shows "Ready" and is marked ready

#### Scenario: A merged task

- **WHEN** a queued task has a merged title or pull request
- **THEN** it shows "Merged"

#### Scenario: A worker of a queued task

- **WHEN** a queued task has a worker thread
- **THEN** the worker's row has no pill, mark or line

### Requirement: A queued row carries a queue mark

The pill SHALL hold a queue mark: an icon and the task's place in its lane, "Head" at the head, or "Fixing", marked for attention, while it is fixing. The mark's accessible name and tooltip SHALL be the line "Approved for merge - <what>", which the row SHALL NOT show as text.

#### Scenario: The mark

- **WHEN** tasks are at the head, waiting second and fixing
- **THEN** their marks read "Head", "2" and "Fixing"

### Requirement: The phone shows the stage queued

The phone SHALL get the stage `queued` for a queued lead, with the title without its stage tag.

#### Scenario: The phone lists a queued lead

- **WHEN** the lead is queued
- **THEN** its stage is `queued`

### Requirement: A waiting task says its place

A waiting task that is green SHALL have the step text "Waiting for its turn" and the status line "Approved for merge - `<p> of <n> in queue`", its place. In a paused lane every waiting task's line SHALL be "Approved for merge - `<p> of <n> in queue, lane paused`".

#### Scenario: A green task waits

- **WHEN** a green task waits in a lane that is not paused
- **THEN** its line gives its place and the number of tasks in the lane's order

#### Scenario: The lane is paused

- **WHEN** a task waits in a paused lane
- **THEN** its line gives its place and says that the lane is paused

### Requirement: A waiting task that is not green says its checks

Its texts SHALL be these (`<d> of <t>`: ended of all checks; `<names>`: failed checks). The line follows "Approved for merge - <p> of <n> in queue, ".

| Checks | Step text | Line |
|---|---|---|
| At least one failed | Checks failing: `<names>`, then ` - <d> of <t> done` while some run | failing: `<names>` |
| Running | Checks running - `<d> of <t>` done | checks running, `<d> of <t>` done |
| None known | Waiting for its checks to pass | checks not passing |

#### Scenario: Some checks failed

- **WHEN** every check of the task ended and some failed
- **THEN** its line gives its place and the names of the failed checks

### Requirement: A head says what its step is doing

A head SHALL have these texts:

| State | Step text | Status line |
|---|---|---|
| Updating | Updating the branch | updating with base |
| Checks | Waiting for CI, then ` - <d> of <t> checks done` when known | waiting for CI, then `, <d> of <t> checks done` when known |
| Checks after a re-run | Re-running failed checks | re-running failed checks |
| Merging | Merging | merging |

#### Scenario: A head waits for CI

- **WHEN** some checks of the head ended
- **THEN** its line says it waits for CI and how many of its checks are done

### Requirement: A fixing task says what it is fixing

A fixing task SHALL have these texts:

| State | Step text | Status line |
|---|---|---|
| Fixing CI | Fixing CI | fixing CI |
| Fixing CI, waits to retry | Waiting to retry `<names>` | waiting to retry `<names>` |
| Fixing the update | Fixing the update with base | fixing the update with base |
| Fixing the merge | Fixing the merge | fixing the merge |

#### Scenario: A task is fixing its merge

- **WHEN** the merge step timed out
- **THEN** its line is "Approved for merge - fixing the merge"

### Requirement: The thread shows its place in the queue

A queued task's thread SHALL show a status above its composer: the lane, the "Approved for merge" line, "Head" at the head, the minutes the step has run, and "Leave queue". Other threads SHALL show none.

#### Scenario: A head and a waiting task

- **WHEN** the user opens each thread
- **THEN** both show their lane and line, and only the head shows "Head"

#### Scenario: Leave queue from the thread

- **WHEN** the user clicks "Leave queue"
- **THEN** the task leaves the queue, its approval is cleared and its thread says it was removed

### Requirement: The sidebar has one Merge queue section for all projects

The sidebar SHALL always show one "Merge queue" row above the project folders in every grouping, also when the queue is empty. The row SHALL be collapsed until the user opens it, and the open state is not saved. Open, it SHALL show the lanes and then "Recently merged". Lanes with tasks SHALL be in the order in which the earliest task of each joined.

#### Scenario: Tasks of several projects are queued

- **WHEN** the row is collapsed
- **THEN** there is one section, with its summary and no lane

### Requirement: The Merge queue row shows a summary

The summary text SHALL be "Empty", or "Empty - last merge <ago>" when a merge is recorded, with no lane; else the non-zero parts in this order, joined with ", ": "Lane paused" or "<n> lanes paused", "<n> merging" (tasks at the head), "<n> waiting" and "<n> fixing". A paused lane or a fixing task SHALL mark it for attention. The toggle's accessible name SHALL be "Merge queue, <summary text>".

#### Scenario: A paused lane with work

- **WHEN** a paused lane has waiting and fixing tasks
- **THEN** the text gives the paused lane, then the waiting count, then the fixing count, and is marked for attention

### Requirement: Times since an event read short

A time since an event SHALL read "just now" under a minute, then "<n> min ago", "<n> h ago" and "<n> d ago".

#### Scenario: The last merge was hours ago

- **WHEN** the queue is empty and the last merge was some hours ago
- **THEN** the summary gives the time since it in hours

### Requirement: The summary is drawn as chips

The shared client core SHALL give one chip per count above zero, in the order paused, merging, waiting, fixing, and the row SHALL draw them as they come, each an icon and the number with no word: paused and fixing in the warning color, merging in the accent color, waiting muted. With no chip the row SHALL show the summary text.

#### Scenario: There is work

- **WHEN** tasks are merging and waiting
- **THEN** the row shows one chip for each of the two counts, in different colors

#### Scenario: The queue is empty

- **WHEN** there is no lane
- **THEN** the row shows the text

### Requirement: An open section lists the lanes

Each lane SHALL be a group named "<repository> into <base>" with an activity mark (active with a head, waiting without one, paused), one row per task in lane order and then its fixing tasks. A task row SHALL show the title without its stage tag and backlog id, the backlog id when there is one, the step text and "Leave queue". A row click SHALL open its thread.

#### Scenario: Two lanes

- **WHEN** the user opens the row
- **THEN** each lane lists its own tasks in order

#### Scenario: Leave queue from the row

- **WHEN** the user removes a lane's only task
- **THEN** the lane's group is gone

### Requirement: A paused lane has a Resume button

A paused lane SHALL show its pause text and "Resume".

#### Scenario: The user resumes an empty paused lane

- **WHEN** the user clicks "Resume" on a paused lane with no task
- **THEN** its group is gone

### Requirement: The section lists recent merges

A "Recently merged" row SHALL show the title, the backlog id when there is one, "#<pull request>", the time of the merge and "<time> in queue" as "<n> s", "<n> min" or "<n> h". A click SHALL open its thread only while the sidebar lists that thread, which includes leads in task worktrees and their workers and excludes archived threads.

#### Scenario: The merged thread is gone

- **WHEN** the user clicks its row
- **THEN** the selection does not change

### Requirement: The queue keeps its last 10 merges

Whenever the queue drops a task because its pull request is merged, also one merged by hand while it waited, it SHALL record the merge: the lead thread, the title as its row shows it, the backlog id when there is one, the repository, the base, the pull request, when it joined and when the queue saw it merged. It SHALL keep the newest 10, newest first, and publish them with the lanes.

#### Scenario: A head merges

- **WHEN** the queue sees it merged
- **THEN** it leaves its lane and is the first record, also in the saved file

#### Scenario: A waiting task is merged by hand

- **WHEN** it is merged while it waits
- **THEN** it is recorded

#### Scenario: An eleventh merge

- **WHEN** 11 tasks merged
- **THEN** the oldest is dropped

### Requirement: A merge record always loads again

A record whose thread is gone SHALL get the title "PR #<number>", and the queue file SHALL NOT be written with a record that would not load.

#### Scenario: The merged thread has no title

- **WHEN** the queue records the merge
- **THEN** the title is "PR #<number>" and later changes are saved

#### Scenario: A record would not load

- **WHEN** a record with an empty title is to be written
- **THEN** the write is refused with an error that names the file, and the file is unchanged

### Requirement: A task's row says what its checks are doing

In every pass the queue SHALL record, for each task whose pull request it could read, the checks of the head commit: how many there are, with the ones GitHub has not reported, how many ended (passed or not) and the names of the failed ones. The record SHALL be saved with the queue. A write with counts that are not valid SHALL be refused with an error that names `merge-queue.json`. The texts of a waiting task that is not green, and of a head at checks, SHALL be made from it.

#### Scenario: The app restarts

- **WHEN** the app starts with saved checks
- **THEN** the task shows its texts from them

### Requirement: Only required checks block the merge queue

The queue SHALL judge a pull request only by its required checks (see `task-stages`, Merge readiness rule). An optional check SHALL NOT hold back, re-run or eject a task. With no required check, the checks SHALL count as passed at once.

#### Scenario: A failed optional check

- **WHEN** only an optional check failed
- **THEN** the head goes on to merging, with no re-run and no eject

#### Scenario: A failed required check

- **WHEN** a required check failed
- **THEN** the task does not get to merging

### Requirement: Missing or unreadable checks never pass

A required check that GitHub has not reported SHALL count as pending. When the required checks cannot be read, no task SHALL pass them.

#### Scenario: A required check is not reported

- **WHEN** one required check is missing
- **THEN** the task is not at merging

#### Scenario: The checks cannot be read

- **WHEN** the check answer is an error
- **THEN** no task passes

### Requirement: A waiting task that cannot pass by itself is sent to fixing

In each pass, also behind a head and in a paused lane, the queue SHALL eject to fixing CI a waiting task whose branch holds the base tip when a check failed, or when its checks did not all end for 60 minutes on one head commit. The message SHALL say it left the line and stays approved, and name the checks. Time while the app was closed SHALL NOT count.

#### Scenario: Red tasks wait behind a green head

- **WHEN** waiting tasks with failed checks hold the base tip
- **THEN** each is ejected once, and no check is run again

#### Scenario: A check never ends

- **WHEN** 60 minutes pass on one head commit with a check not ended
- **THEN** the task is ejected and the message names the check and the time

#### Scenario: The commit changes before the limit

- **WHEN** the head commit changes
- **THEN** the 60 minutes start again

### Requirement: Ejecting a waiting task does not count toward the pause

Ejecting a waiting task SHALL NOT count as an eject of its lane.

#### Scenario: Several waiting tasks are ejected

- **WHEN** three waiting tasks are ejected
- **THEN** the lane's count and head are unchanged

### Requirement: The queue shows that a failed check waits for a new run

The queue SHALL read `check-retries.json` in the task's lifecycle folder in each pass for a task that is fixing CI. A record SHALL cover the failed check of its name when its `head` is the pull request's head commit, `retryAt` is a time and `tries` is a whole number below 3. While every failed check is covered, the row and the thread SHALL say that the task waits to retry them. A file that does not decode SHALL count as no record. The task stays fixing.

#### Scenario: A valid record covers every failed check

- **WHEN** the queue reads it
- **THEN** the task says it waits to retry them

#### Scenario: A record does not count

- **WHEN** it is for another commit, has 3 tries or the file does not decode
- **THEN** the task says "Fixing CI"

#### Scenario: Another check failed too

- **WHEN** a failed check has no record
- **THEN** the task says "Fixing CI"

### Requirement: A retry record changes only the texts

A record SHALL NOT make a check pass, and it SHALL NOT send the lead a message.

#### Scenario: A record appears

- **WHEN** the queue reads a valid record
- **THEN** the task stays fixing and its lead gets no message

### Requirement: An eject that needs only a later re-run does not count

An eject to fixing CI SHALL NOT count toward the pause while the retry record (see "The queue shows that a failed check waits for a new run") covers every failed check of the task.

#### Scenario: The record is there at the eject

- **WHEN** a task is ejected and its record already covers the failed checks
- **THEN** the count does not grow

### Requirement: A later retry record takes an eject off the count

When the record comes after the eject, while the task is still fixing, the queue SHALL take that eject off the count once, and end the pause when the count is below 3. An eject from before a merge or a Resume SHALL NOT be taken off a later count.

#### Scenario: Records appear for a paused lane

- **WHEN** records for two of the three ejected tasks appear
- **THEN** the lane is not paused, the count is 1 and it picks a head

#### Scenario: The user resumed first

- **WHEN** a record appears after a Resume
- **THEN** the count stays 0
