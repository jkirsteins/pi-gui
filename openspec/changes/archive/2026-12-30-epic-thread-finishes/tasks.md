## 1. Message

- [x] 1.1 pi-gui tells the workflow thread once when every subtask is merged or skipped
- [x] 1.2 A plan change that brings a subtask back resets it; archived and ended threads are not told

## 2. Instructions

- [x] 2.1 The workflow agent's instructions say how to finish the epic

## 3. Proof

- [x] 3.1 Unit tests for the message and the instructions; a plugin test that an epic's own thread ends from discuss
- [x] 3.2 Electron test: a finished epic ends its own thread on the Done card
- [x] 3.3 Live check and a replay of the real thread
