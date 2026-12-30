## 1. Head rule

- [x] 1.1 Unit tests: a red task behind its base is updated when no green task waits; a green task goes first
- [x] 1.2 `runLane` picks the first waiting task that does not hold the base tip when none is green

## 2. Checks in the row

- [x] 2.1 `checksOf` counts all and ended checks
- [x] 2.2 The entry record holds the last seen checks; the store decodes them
- [x] 2.3 Step text and status line name the failed checks or show progress
