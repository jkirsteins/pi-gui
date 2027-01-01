# Proposal

## Why

A finished task whose pull request conflicts with its base waits for a merge approval that pi-gui never asks for. GitHub starts no checks on a conflicting head, so the required checks stay pending. The merge card needs passed checks. Only the merge queue may merge the base in, and the card is the way into the queue. Four pull requests were stuck like this on 2026-12-31. This is backlog task TASK-567.

The user chose to show the card at once and to let the merge queue solve the conflict after the approval.

## What Changes

- The merge card also shows for an open pull request that is not a draft, conflicts with its base, and has a pending required check and no failed one.
- That card says that the pull request conflicts with its base and that its required checks have not passed on this commit.
- A lead of an epic subtask gets this card too. It goes to the workflow thread like its other cards.

Not changing:

- the merge queue
- when a pull request counts as ready or as waiting for CI, and the "[Ready]" and "[CI]" names
- how a lead that decides its own merge joins the queue
- the card's heading and options, and the card of a ready pull request

Left out:

- The babysitter merges the base in before the card. The user did not choose it.
- The stuck-task watch does not notice a stuck merge: TASK-573.
- The card shows again after "Not yet": TASK-568.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-stages`: a conflicting pull request is offered for merging before its checks pass.
- `lead-decisions`: one scenario says that such a pull request gets no card when the user decides. It now gets the card.

## Impact

- `plugins/lifecycle/src/merge-ready.ts`, `plugins/lifecycle/src/card-body.ts` and `plugins/lifecycle/extensions/lifecycle.ts`: a few lines each.
- Tests in `plugins/lifecycle/test/`. Nothing under `apps/` changes.
