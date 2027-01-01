## Why

The "Does this capture what you want?" card never states the proposed solution. The user must piece it together from several sections, so it is hard to judge what they approve. The user said: "It lists requirements and then alternative solutions but it never presented the proposed solution in the first place. There is an mvp scope section later but it doesn't explain the solution directly, only hints at the scope."

The lead writes the card from a fixed template in its instructions. The template has no place for the solution, so the template is the cause.

## What Changes

- The template in the lead's instructions gets a new order: Problem, Requirements, Proposed solution, Alternatives considered, Left out and why. Then come Assumptions, Validation and Backlog suggestions.
- Requirements name no solution. Each one must still hold if a different solution were picked.
- Proposed solution says what will be done, in one to three direct sentences.
- Alternatives considered gives each other solution its main pro, its main con and why it lost. It still says when the user did not make the choice.
- Left out and why says why the problem is solved without each dropped piece. It also names what stays unchanged.
- The sections "Simpler options considered", "MVP scope" and "Dropped or deferred" are gone.
- Assumptions, Validation and Backlog suggestions are left out when they have nothing. Today the lead writes "None." under them.
- Each title has a blank line after it. Today a title runs into the first sentence of its section.
- A side remark of the user gets its one line under Proposed solution.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the shape of the understanding summary, and the section that holds a side remark.

## Impact

- `plugins/lifecycle/prompts/lead.md`: the Discuss section.
- `plugins/lifecycle/test/prompts.test.ts`: two existing tests.
- No app code changes. No code reads the section titles. Cards that exist keep their text.
