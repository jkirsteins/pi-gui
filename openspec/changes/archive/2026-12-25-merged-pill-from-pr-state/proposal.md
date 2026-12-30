## Why

A lead thread's stage pill comes only from its title prefix, such as `[Merge] ...`. The title becomes `[Merged] ...` only when the lead moves the task to Done. A lead that merged its pull request and then does follow-up work still shows "Merge" in the desktop sidebar and on the phone. The pill should tell the truth about the pull request without waiting for the lead.

## What Changes

- A new shared function derives the stage pill a lead shows from its title stage and its folder's pull request list.
- When the title stage is not finished (not Done, Merged or Closed) and at least one pull request in the list is merged, the pill is "Merged".
- In every other case the pill is the title stage, as today.
- The desktop sidebar badge and the phone thread list `stage` field both use this function.
- The title and the lifecycle stage do not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-stage-badge`: a lead whose pull request is merged shows the purple Merged badge.
- `desktop-remote-api`: the phone thread summary sends stage "merged" for such a lead.

## Impact

- `apps/desktop/contracts/stage-title.ts`: new `shownStage` function.
- `apps/desktop/src/features/threads/sidebar.tsx`: the badge uses `shownStage`.
- `apps/desktop/electron/remote/phone-projection.ts`: the `stage` field uses `shownStage`.
- No change to pull request lookups, lifecycle stages, titles or the iOS app. The iOS app already draws "merged" as the purple pill.
