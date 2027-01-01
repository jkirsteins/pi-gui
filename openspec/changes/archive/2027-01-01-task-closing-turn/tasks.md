## 1. The closing turn

- [x] 1.1 The message and the turn with its time limit (`closing-turn.ts`)
- [x] 1.2 One closing step in every archive path
- [x] 1.3 One closing turn per thread, and the epic workflow's loop does not wait for it

## 2. Proof

- [x] 2.1 Unit tests of the turn and of the loop's later pass
- [x] 2.2 Electron tests, seen failing first: one turn while the folders exist, the time limit, no turn without task folders
- [x] 2.3 The existing archive tests: three epic workflow tests changed for the later pass; the other failures in those files also fail on `jk` without this change
- [x] 2.4 Live check in the repository (`closing-cleanup.live.mjs`), and the replay of the real thread
