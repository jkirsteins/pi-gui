## Why

Changes grow past what the user asked for. The designer copies extras from a backlog task's description, adds hooks for later and writes scenarios that prove the same thing twice. The lead then has to ask the user to cut them. The user wants the designer to cut scope by default. Only the user can bring an extra back. This is backlog task TASK-172.

## What Changes

- The designer's instructions define binding scope: the user's explicit words in the brief plus the backlog task's acceptance criteria. A backlog task's description is context only.
- The designer leaves out everything else without asking and lists every cut in its report, one line each with the reason. A binding item that looks non-MVP stays in and is flagged.
- Above a size threshold (one constant, now 12 scenarios), the designer writes a `## Size` section in `design.md`. It either justifies one change or proposes vertical epic slices, each usable on its own. The user decides.
- The lead shows the user the left-out list and any size note with the scenarios before approval. Nothing comes back into scope, and no backlog task is filed for a cut, unless the user says so. For an epic, the lead files the slices as backlog subtasks and asks the user how to go on.
- The backlog instructions say a new backlog task's acceptance criteria hold only the MVP of what the user asked. Extras are offered as separate tasks and filed only on the user's word.
- The design gate's script check fails a change above the threshold when `design.md` has no `## Size` section.
- The design gate's checklist gets two judgement items: no two scenarios prove the same behaviour, and every requirement serves the proposal's why.

## Capabilities

### New Capabilities

### Modified Capabilities

- `role-instructions`: designer scope and cuts, lead approval, backlog task MVP.
- `design-gate`: size note check and two checklist items.

## Impact

- `plugins/lifecycle/prompts/designer.md`, `lead.md`, `backlog.md`
- `plugins/lifecycle/src/gates.ts` (`designToBuild`), `plugins/lifecycle/src/gate-agent.ts` (`CHECKLISTS.design`)
- `plugins/lifecycle/test/prompts.test.ts`, `gates.test.ts`, `gate-agent.test.ts`
