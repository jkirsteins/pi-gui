## REMOVED Requirements

### Requirement: A workspace sync keeps each thread's status

**Reason**: The app no longer syncs a project's threads from disk on window focus, on workspace open or on request. The syncs that remain cover folders given at launch, when no thread runs, and folders newly added to the app, which have no threads in the catalog yet. No sync can meet a running thread any more, so the rule has nothing to protect. Its only scenario created a session file outside the app and waited for the focus sync to list it.

**Migration**: None. The catalog's `replaceWorkspaceSessions` still keeps the stored status of a known thread. The test "a thread waiting on a question stays running when the window regains focus" in `apps/desktop/tests/core/question-card-reply.spec.ts` is deleted.
