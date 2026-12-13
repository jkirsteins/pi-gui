## ADDED Requirements

### Requirement: The lifecycle's backlog server loads no tool up front

The lifecycle SHALL register its backlog server with `deferred` exposure and SHALL NOT set a per-tool exposure for any backlog tool. Every backlog tool is then found and loaded with `tool_search`, like the tools of other deferred servers.

#### Scenario: Every backlog tool is deferred

- **WHEN** the lifecycle starts in a session of a project that has a backlog, once with its offer accepted by a hub address and once with nobody accepting it
- **THEN** in both cases the offered definition and the registered `backlog` server have `deferred` exposure and no tool exposure
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/backlog-mcp.test.ts "the backlog server keeps every backlog tool deferred"`
