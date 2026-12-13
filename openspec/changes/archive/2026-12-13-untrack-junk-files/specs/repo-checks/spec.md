# Spec Delta

## ADDED Requirements

### Requirement: The repository tracks no task files or accidental files

This repository SHALL track no lifecycle task files, and none of these files added by accident: the gitignored `plans/` folder, `f1`, `video/public/captures/debug-fresh-app.png`, `video/public/captures/debug-pre-slash.png`, and the screenshots in `docs/pr-63/`.

#### Scenario: None of these files is tracked

- **WHEN** the tracked files under these paths and the lifecycle's old and new task folders are listed
- **THEN** the list is empty
- **Verified by:** `files=$(git ls-files -- .pi/task .pi-gui f1 plans docs/pr-63 video/public/captures/debug-fresh-app.png video/public/captures/debug-pre-slash.png) && test -z "$files"`
