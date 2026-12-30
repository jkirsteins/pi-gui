## ADDED Requirements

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
