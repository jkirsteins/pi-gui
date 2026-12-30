# worktree-removal Specification

## Purpose

Lets the user remove a worktree that pi-gui created from the app, so its folder is deleted from disk and it leaves the sidebar, including when the project it was made from is no longer in the app.

In these requirements, an "orphan worktree" is a worktree pi-gui created from a project that the user has since removed from the app (with "Remove", which deletes no files). The sidebar shows such a worktree as its own folder row, and that row's menu offers "Remove worktree".

## Requirements

### Requirement: An orphan worktree can be removed

Choosing "Remove worktree" on an orphan worktree's folder row and confirming SHALL remove the git worktree from disk and remove its folder row and workspace from the app, without an error. It SHALL leave the project's folder and git repository on disk in place, and afterwards the app SHALL NOT have the removed worktree or the removed project selected.

#### Scenario: Removing a worktree from an orphan worktree row removes it from disk and the app

- **WHEN** a git project is added, a thread is started in the Worktree environment of the project, the project is removed with "Remove", and the user chooses "Remove worktree" on the worktree's own folder row and confirms
- **THEN** no alert is shown under that row and the app state's `lastError` is empty
- **AND** the worktree's folder no longer exists on disk and `git worktree list` in the project no longer lists it
- **AND** the worktree's folder row is gone and the app state has no workspace for the worktree's path
- **AND** the project's folder still exists on disk and is still a git repository
- **AND** the app state's selected workspace is neither the removed worktree's nor the removed project's

### Requirement: One function removes every worktree

pi-gui SHALL run `git worktree remove` in exactly one place: the function `removeAppWorktree` in `apps/desktop/electron/platform/worktrees/worktree-manager.ts`. Thread archive, the startup sweep, the manual "Remove worktree" action and the rollback of a failed worktree thread start SHALL all remove their worktree by calling it.

#### Scenario: Only removeAppWorktree runs git worktree remove

- **WHEN** the guard test scans every non-test `.ts`, `.tsx`, `.js`, `.mjs` and `.cjs` file under `apps/desktop/electron`, `packages` and `plugins` for a `git worktree remove` call, written either as the argument pair `"worktree", "remove"` (also across lines) or as the text `worktree remove` outside a comment
- **THEN** it finds exactly one call
- **AND** that call is inside the body of `removeAppWorktree` in `worktree-manager.ts`
- **AND** the same scan over a temporary copy of `worktree-manager.ts` with a second `runGit(["-C", repo, "worktree", "remove", path])` added outside `removeAppWorktree` fails

### Requirement: A removed worktree's threads stay under its project

When `removeAppWorktree` has removed a worktree folder, it SHALL record on the folder's saved workspace entry, if there is one, the path of the project the worktree was made from. The entry and its threads SHALL stay in the catalog. The sidebar SHALL list the entry's threads under that project, read-only, and SHALL NOT show the entry as a top-level folder row. This SHALL hold after a restart and without the worktree tracking file.

#### Scenario: Removing a worktree under its project keeps its threads under the project, also after a restart

- **WHEN** a git project is added, a thread is started in its Worktree environment, the grouping is "workspace", and the app's `removeWorktree` call (`window.piApp.removeWorktree`) runs for the worktree with the project's workspace id
- **AND** the call is made directly because the sidebar has no "Remove worktree" action for a worktree whose project is in the app: the action exists only on an orphan worktree's own folder row, and it makes this same call
- **THEN** the worktree's folder no longer exists on disk and its `pi/*` branch no longer exists in the project
- **AND** the app state still has the workspace for the worktree's path, with kind `worktree`, `rootWorkspaceId` equal to the project's workspace id and `worktreeRemoved` true, and it still has the thread
- **AND** the sidebar has no top-level folder row for the worktree
- **AND** after the app is closed and launched again with the same user data, the same three checks hold

#### Scenario: An archived owner's removed worktree stays under its project without the tracking file

- **WHEN** a git project is added, a thread is started in its Worktree environment, the thread is archived, and the worktree folder is gone
- **AND** a second git project whose folder has the same name (so the same slug) is added, so the startup pass for old leftovers cannot tie the entry
- **AND** the app is closed, `tracked-worktrees.json` and its backup `tracked-worktrees.json.bak` are deleted from the user data folder, and the app is launched again
- **THEN** the app state has the workspace for the worktree's path, with kind `worktree`, `rootWorkspaceId` equal to the project's workspace id and `worktreeRemoved` true
- **AND** the archived thread is listed among the project's archived threads
- **AND** the sidebar has no top-level folder row for the worktree

### Requirement: Old leftover entries move under their project at startup

At startup, pi-gui SHALL tie each saved workspace entry to its project when all of these hold: the entry has no project recorded yet, its path is `<worktree root>/<repo folder>/<folder>`, that folder does not exist, and exactly one saved workspace outside the worktree root has a path whose last part, turned into a slug as at worktree creation, equals `<repo folder>`. It SHALL leave every other entry unchanged. It SHALL delete no entry and no thread.

#### Scenario: Saved entries of worktrees removed before this change move under their project

- **WHEN** the user data folder holds a saved catalog with: a git project, two entries under `<user data>/worktrees/<project slug>/` whose folders do not exist, each with one archived thread, one entry under `<user data>/worktrees/no-such-repo/` whose folder does not exist, with one archived thread, and a second folder the user added outside the worktree root, whose name gives a different slug
- **AND** the app is launched with that user data
- **THEN** both entries under the project's slug have kind `worktree`, `rootWorkspaceId` equal to the project's workspace id and `worktreeRemoved` true, and their threads are listed among the project's archived threads
- **AND** the sidebar has no top-level folder row for either of them
- **AND** the entry under `no-such-repo` and the user-added folder are unchanged: kind `primary`, with their threads
- **AND** the saved catalog still has all five entries and all three archived threads

### Requirement: A task's scratch folder goes with its worktree

A worktree pi-gui made at `<data>/worktrees/<project>/<name>` SHALL have the scratch folder `<data>/scratch/<project>/<name>`; any other checkout has none. The lifecycle's Task state SHALL name the scratch folder of such a worktree and say that pi-gui deletes it with the worktree. The shared lifecycle rules SHALL tell every role to put spikes, clones, review checkouts and other scratch files there, never under `/tmp` or `/private/tmp`, and, when Task state names no scratch folder, to use a new folder under the system temp folder and delete it when done. `removeAppWorktree` SHALL delete the worktree's scratch folder after the worktree is gone, and no other folder. A scratch folder that cannot be deleted SHALL NOT fail the removal.

#### Scenario: Removing an app worktree deletes its scratch folder and no other

- **WHEN** a worktree is created at `<root>/worktrees/repo/done-1`, the folders `<root>/scratch/repo/done-1/spike` (with a file) and `<root>/scratch/repo/still-open` exist, and the worktree is removed
- **THEN** the worktree folder and `<root>/scratch/repo/done-1` are gone, and `<root>/scratch/repo/still-open` still exists

#### Scenario: Only an app worktree has a scratch folder, and Task state names it

- **WHEN** the scratch folder is worked out for `/Users/me/Library/Application Support/pi/worktrees/pi-gui/fix-it-12ab34`, for `/Users/me/Projects/pi-gui` and for `/Users/me/worktrees/pi-gui`
- **THEN** the first gives `/Users/me/Library/Application Support/pi/scratch/pi-gui/fix-it-12ab34` and the other two give none
- **AND** the Task state line for `/data/pi/worktrees/pi-gui/fix-it` is "- Scratch folder: /data/pi/scratch/pi-gui/fix-it (for spikes, clones and temporary files; pi-gui deletes it with the worktree)", and `/Users/me/Projects/pi-gui` has no such line

#### Scenario: The shared rules send scratch files to the scratch folder

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** its rule 12 says that scratch files "go in the scratch folder named under Task state", that "pi-gui deletes it when the task's worktree is removed", "Never put them under `/tmp` or `/private/tmp`", and what to do "When Task state names no scratch folder", ending with "delete it when you are done"

### Requirement: A worktree folder removed outside pi-gui moves under its project

At every refresh of its state, pi-gui SHALL tie a saved workspace entry to its project, by the rule of the launch step, when the entry's path is under the app's worktree folder, git lists no worktree at that path, and the entry names no project. So a worktree folder that was removed while pi-gui runs SHALL NOT show as a project, in the window or on a phone, and SHALL need no restart. pi-gui SHALL read no file for this while git lists every entry or the entry names its project.

#### Scenario: A worktree folder removed outside the app moves under its project without a restart

- **WHEN** in the desktop app the user starts a Worktree thread in a git project and it replies, the worktree is removed with `git worktree remove --force` outside the app, and the project is added to the app again, which makes the app read git's worktree list
- **THEN** the worktree's entry has kind `worktree`, `rootWorkspaceId` equal to the project's workspace id and `worktreeRemoved` true
- **AND** the project is the only entry of kind `primary`, the sidebar has a folder row for the project and none for the worktree
- **AND** the saved catalog names the project as the entry's `removedWorktreeOf`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "a worktree folder removed outside the app moves under its project without a restart"`

### Requirement: A scratch folder with an Electron app is deleted whole

`removeAppWorktree` SHALL delete a scratch folder with everything in it, also when it holds `.asar` files, which Electron's own file calls treat as folders and cannot delete.

#### Scenario: Archiving the owner deletes a scratch folder that holds an Electron app

- **WHEN** in the desktop app the user starts a Worktree thread and it replies, the thread's scratch folder gets a file `notes.txt` and a copy of Electron's `default_app.asar` at `clone/node_modules/electron/dist/default_app.asar`, and the thread is archived
- **THEN** the worktree folder is gone, and the scratch folder is gone with everything in it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "archiving the owner deletes a scratch folder that holds an Electron app"`
