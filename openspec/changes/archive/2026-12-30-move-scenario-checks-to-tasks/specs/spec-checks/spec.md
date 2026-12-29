## REMOVED Requirements

### Requirement: One command runs every check of the main specs

**Reason**: Main specs no longer carry check commands. Each change maps its scenarios to checks in its own `tasks.md`, and the gates run them. The command was never run in CI.

**Migration**: None. The gates run each change's checks at the pr and monitor stages.
