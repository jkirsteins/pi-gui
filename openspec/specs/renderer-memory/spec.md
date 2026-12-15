# renderer-memory Specification

## Purpose

TBD - created by archiving change fix-renderer-memory-growth. Update Purpose after archive.

## Requirements

### Requirement: Repeated actions do not keep old app states alive

The window SHALL free the app states it no longer shows. The number of app states alive in the window SHALL NOT grow with the number of actions the user takes.

#### Scenario: Thirty thread switches keep no more app states alive than five

- **WHEN** a workspace has the threads "Thread 1" to "Thread 5", all shown in the sidebar
- **AND** the user switches threads 30 times by clicking sidebar rows in the order "Thread 2", "Thread 3", "Thread 4", "Thread 5", "Thread 1", and so on, and each time waits until the header shows the clicked thread
- **AND** after switch 5 and after switch 30 the test forces garbage collection twice over CDP (`HeapProfiler.collectGarbage`) and takes a heap snapshot (`HeapProfiler.takeHeapSnapshot`)
- **THEN** the number of objects with a `runtimeByWorkspace` property in the snapshot after switch 30 is at most 2 more than in the snapshot after switch 5
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/renderer-memory.spec.ts -g "thirty thread switches keep no more app states alive than five"`
