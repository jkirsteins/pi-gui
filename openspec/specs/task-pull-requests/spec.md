# task-pull-requests Specification

## Purpose

Lets the app know, with high confidence, every pull request of a lifecycle task and the state of each one, say "unknown" whenever it is not sure, and give that data to the renderer for later views. A **tracked folder** is a task worktree that the app watches. A **created pull request** is one whose URL a `gh pr create` command in the folder printed.

## Requirements

### Requirement: Only lifecycle tasks are tracked

The app SHALL track a folder only when it is a linked git worktree (its `.git` is a file) that has lifecycle task state. Every thread in a folder that is not tracked SHALL report its pull requests as unknown, and the app SHALL run no `gh` command for it.

#### Scenario: A folder is a primary checkout or has no task state

- **WHEN** a folder is the primary checkout, or a linked worktree without task state
- **THEN** its threads report unknown and no `gh` command runs for it

### Requirement: A tracked folder is looked up only while it is in use

The app SHALL look up a tracked folder only while it has at least one unarchived thread.

#### Scenario: All threads of a task worktree are archived

- **WHEN** a tracked folder holds only archived threads
- **THEN** it is not looked up

### Requirement: No pull request is reported only when the app is sure

For a tracked folder the app SHALL report its pull request list only after a lookup of the pull requests whose head is the folder's branch has succeeded and the state of every pull request in the list is known. Otherwise it SHALL report unknown.

#### Scenario: No lookup has succeeded yet

- **WHEN** no lookup of the folder's branch has succeeded yet, for example because `gh` is missing
- **THEN** the folder reports unknown, never an empty list

#### Scenario: A lookup finds nothing

- **WHEN** the lookups succeed and find no pull request
- **THEN** the folder reports an empty list

### Requirement: A failed refresh keeps the last known list

A refresh in which every lookup fails SHALL NOT change what the folder reports. While the state of a created pull request was never read, the folder SHALL report unknown.

#### Scenario: gh fails later

- **WHEN** a folder reports a pull request, no other one is recorded for it, and every lookup of the next refresh fails
- **THEN** it still reports that pull request

#### Scenario: A new pull request cannot be looked up

- **WHEN** a folder reports an empty list, a created pull request whose state was never read is recorded, and its lookup fails
- **THEN** the folder reports unknown

### Requirement: Every pull request of a task is listed with its own state

The list of a tracked folder SHALL hold every pull request whose head is the folder's branch and every created pull request, each once, sorted by repository and then by number. Each SHALL carry its URL, its repository as `owner/name`, its number, and one state: `merged` or `closed` when GitHub says so, `draft` when it is open and a draft, and `open` otherwise.

#### Scenario: Branch and created pull requests are mixed

- **WHEN** the branch has pull requests and the folder also created one in another repository
- **THEN** all are listed once, each with its own state

#### Scenario: A closed pull request is a draft

- **WHEN** GitHub says a pull request is closed and a draft
- **THEN** its state is `closed`

### Requirement: Created pull requests are read from gh pr create output

The app SHALL take as created every pull request URL (`https://<host>/<owner>/<name>/pull/<number>`) in the output of a finished `bash` call that runs `gh pr create`, in any thread of a tracked folder.

#### Scenario: A real command

- **WHEN** `gh pr create` runs, also with a repository option or after another command, and also when it says the pull request already exists
- **THEN** the URLs in its output are taken

#### Scenario: Text that only mentions the command

- **WHEN** a command searches for the text "gh pr create", or runs another `gh pr` command
- **THEN** no URL is taken

### Requirement: What the app knows survives a restart

The app SHALL save the created URLs, the last successful lookups and the known states of each tracked folder in its user data folder. After a restart it SHALL report the saved list before any new lookup has run, even when `gh` now fails.

#### Scenario: Saved results at launch

- **WHEN** the app starts again while `gh` fails
- **THEN** the folder reports the saved list before and after the first refresh

### Requirement: Pull requests are refreshed on clear triggers

A looked-up folder SHALL be due for a refresh when the app first sees it after launch, right away when a new created URL is recorded for it, when a thread in it finishes a run, and every 10 minutes.

#### Scenario: A URL is recorded

- **WHEN** a new created URL is recorded for a looked-up folder
- **THEN** the folder is due for a refresh right away

#### Scenario: Nothing happens

- **WHEN** 10 minutes pass without another trigger for a looked-up folder
- **THEN** the folder is due for a refresh

### Requirement: Refreshes by run ends are at most once a minute

A run end SHALL make its looked-up folder due for a refresh right away, unless the folder's last refresh started less than a minute ago. Then all run ends until that minute is over SHALL make the folder due once, when it is over.

#### Scenario: The last refresh is older than a minute

- **WHEN** a run ends in a looked-up folder more than a minute after the folder's last refresh started
- **THEN** the folder is due for a refresh right away

#### Scenario: Several runs end soon after a refresh

- **WHEN** several runs of a looked-up folder end less than a minute after its last refresh started
- **THEN** they make the folder due once, when that minute is over

### Requirement: Lookups are bounded

At most two refreshes SHALL run at the same time. While two run, the refresh of a due folder SHALL wait its turn. A created pull request already known as merged SHALL NOT be looked up again.

#### Scenario: Many folders are due

- **WHEN** more than two folders are due
- **THEN** no more than two `gh` commands run at once and every folder is refreshed

#### Scenario: A merged pull request

- **WHEN** a folder with a created pull request known as merged is refreshed
- **THEN** the branch is looked up and that pull request is not

### Requirement: Every thread's state carries its folder's pull requests

Each thread's record in the renderer's state SHALL carry its folder's list as `pullRequests`, each item with `url`, `repository`, `number` and `state`. The field SHALL be absent when the list is unknown, and empty when the app is sure there is none. Every thread of a tracked folder SHALL carry the same list.

#### Scenario: A worker creates a pull request

- **WHEN** a worker runs `gh pr create` in a task worktree
- **THEN** the records of the worker and the lead both hold that pull request

### Requirement: The app pushes a thread's pull requests to its extensions

At a thread's session start and at the end of every run, the orchestration extension SHALL ask main for the folder's pull requests, waiting at most 2 seconds. When main knows them, it SHALL emit `pi-gui:pull-requests` with the session id and the list on pi's event bus, before the run settles. Otherwise it SHALL emit nothing and SHALL NOT fail the run.

#### Scenario: Main knows the list

- **WHEN** a session starts or a run ends
- **THEN** one event carries the session id and the list

#### Scenario: Main does not know or fails

- **WHEN** main knows nothing or the request fails
- **THEN** no event is sent and the run ends normally

### Requirement: The merge card shows the tracked pull request

The lifecycle merge card in a task worktree SHALL name the pull request the app tracks and link to it, together with the task's summary.

#### Scenario: A task is ready to merge

- **WHEN** the app tracks the task's pull request and the merge card is shown
- **THEN** the card's question names it and its record links to it and holds the summary
