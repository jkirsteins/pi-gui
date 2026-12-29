## 1. A thread in a retired worktree stays closed

- [x] 1.1 Electron test: the next lead starts while the user views the archived lead before it (fails with "Stored session working directory does not exist" before the fix)
- [x] 1.2 `inRemovedWorktree` also asks the worktree tracker

## 2. A failed background start leaves nothing open

- [x] 2.1 Unit test: a background start whose publish fails closes the thread it made
- [x] 2.2 `startWorktreeThread` archives the thread and retires its worktree when its refresh fails
