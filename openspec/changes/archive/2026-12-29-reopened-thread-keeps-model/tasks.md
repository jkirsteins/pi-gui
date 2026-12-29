# Reopened thread keeps its model - tasks

## 1. Reproduce

- [x] 1.1 Driver test first: a thread on a model whose provider an extension registers at `session_start` is closed and reopened by a new driver. It came back as `anthropic/claude-opus-5-5`.

## 2. Fix

- [x] 2.1 `session-supervisor.ts`: after binding a reopened thread, set its saved model when pi chose another one.
