# Proposal

## Why

The user saw several pi-gui icons in the macOS Dock, each labelled "pi-gui - Running in Background". They come from the Playwright desktop tests. These tests start Electron copies of pi-gui with `PI_APP_TEST_MODE=background`. Their windows stay hidden, but each copy still shows a Dock icon. Dev builds also set the pi logo on that icon (`apps/desktop/electron/main.ts`, the `app.dock?.setIcon(appIcon)` call in `whenReady`). The Dock is slow to remove closed copies, so several icons pile up. They look like copies of the real app.

## What Changes

- On macOS, a pi-gui started with `PI_APP_TEST_MODE=background` hides its Dock icon. It hides it before the app is ready, so no icon appears at all.
- Foreground test mode keeps the Dock icon. Foreground tests need normal app activation for OS input.
- A run without a valid test mode keeps the Dock icon, as today.

Out of scope: foreground test mode, normal dev and packaged runs, and Linux and Windows. A packaged app started by a test in background mode also hides its icon, because it is the same background test mode.

## Capabilities

### New Capabilities

- `test-dock-icon`: which test modes show a Dock icon on macOS.

### Modified Capabilities

None.
