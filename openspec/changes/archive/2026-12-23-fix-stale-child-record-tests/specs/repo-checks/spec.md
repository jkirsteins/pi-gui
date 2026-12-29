## MODIFIED Requirements

### Requirement: Source files are Prettier-formatted

Every file that `pnpm format:check` inspects SHALL already match Prettier's output. Markdown under `openspec/` SHALL be left out of the check, because Prettier changes its meaning: it strips spaces inside code spans and joins words around escaped backticks.

#### Scenario: Formatting check passes

- **WHEN** `pnpm format:check` runs at the root of the repository
- **THEN** Prettier reports no files with style issues and the command exits 0
- **Verified by:** `pnpm format:check`

## ADDED Requirements

### Requirement: Lint runs to completion and passes

`pnpm lint` SHALL finish without running out of memory and SHALL report no errors and no warnings, with every typed-lint program it has today.

#### Scenario: Lint passes

- **WHEN** `pnpm lint` runs at the root of the repository with dependencies installed
- **THEN** ESLint finishes, reports no problems, and the command exits 0
- **Verified by:** `pnpm lint`
