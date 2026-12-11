# renderer-ipc Specification

## Purpose

TBD - created by archiving change remove-renderer-sync-clipboard-read. Update Purpose after archive.

## Requirements

### Requirement: The renderer and preload make no synchronous IPC calls

Code in the renderer (`apps/desktop/src`) and in the preload (`apps/desktop/electron/preload*.ts`) SHALL NOT call `sendSync`. A synchronous IPC call blocks the renderer until main answers, so the UI freezes while main is busy. An automated guard SHALL fail when such a call is added.

#### Scenario: Guard finds no sendSync in renderer or preload code

- **WHEN** the guard test "renderer and preload make no synchronous IPC calls" scans every source file under `apps/desktop/src` and every `apps/desktop/electron/preload*.ts` file
- **THEN** no file contains the word `sendSync`, and the test passes
- **AND** the test fails and names the file when any of those files contains `sendSync`
- **Verified by:** `node --test --test-name-pattern="renderer and preload make no synchronous IPC calls" scripts/renderer-sync-ipc.test.mjs`
