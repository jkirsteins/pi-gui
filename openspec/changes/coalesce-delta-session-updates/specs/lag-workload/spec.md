## ADDED Requirements

### Requirement: Streaming threads stream thinking and tool-call argument deltas

In the `parallel-streaming` phase, each streaming thread's text reply SHALL start with reasoning chunks: 600 per thread at size smoke and 1000 at size full. The tool call of the thread that writes files SHALL stream its arguments one character per chunk.

#### Scenario: A smoke run streams reasoning chunks and tool-call argument chunks

- **WHEN** one workload run of size smoke is executed
- **THEN** the scripted model streamed at least 1200 reasoning chunks and at least 100 tool-call argument chunks
- **Verified by:** `PI_GUI_LAG_WORKLOAD_SIZE=smoke PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/perf/lag-workload.spec.ts`
