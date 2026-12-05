## Why

pi-gui shows one status line per thread and only its first entry. A separate warning status sat behind the stage and was not visible without expanding the line.

## What Changes

- The stage and the extra-usage warning share one status line, with the warning first.

## Capabilities

### New Capabilities

### Modified Capabilities

- `usage-warning`: where the lasting warning appears.

## Impact

- `plugins/lifecycle` only.
