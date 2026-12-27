## Why

The user often starts with a solution in mind. The lead then treats that solution as the goal and only trims details inside it. In the Songster project the user asked for an iOS app. A web app was cheaper, needed less setup and worked on more phones. The project setup thread asked 8 questions and the epic lead asked 4. None asked about the platform. The lead dropped web because it had "no Glass UI and no TestFlight", which are parts of the solution, not of the need. The user had to raise the web app after the epic was planned.

The "simpler path" rule was already in force and did not help. It lists only smaller versions of the same solution. It also lets the lead settle the choice alone.

## What Changes

- The lead's Discuss instructions replace the "simpler path" rule. The lead now:
  - separates the need from the solution the user named. Platform, technology and look are part of the solution unless the user says why they need them;
  - compares the named solution with the cheapest different one before any detail question;
  - asks the user to choose, as its first question, when the cheaper one meets the need;
  - asks through `ask_user` also when Other questions is set to Lead decides. The answer is then the lead's or the workflow lead's, and the summary tells the user who chose and that they can still pick the other one;
  - judges an alternative only against the need, also when the user raises it later;
  - accepts the user's choice and moves on;
  - asks nothing extra for a small request.
- The understanding summary states the need under "Problem". "Simpler options considered" names the user's solution, the cheapest different one, why the chosen one wins, and who chose when it was not the user.
- The New project setup instructions hold the same challenge in short form, before the stack is chosen.

Not changing: the stages, the cards, the limit of about 5 questions and the user's final say.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `role-instructions`: the Discuss method and the summary shape.
- `project-bootstrap`: the interview starts with the challenge.

## Impact

- `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/test/prompts.test.ts`
- `apps/desktop/electron/extensions/project-bootstrap-prompt.ts` and `apps/desktop/tests/unit/bootstrap-instructions.spec.ts`
- Only instruction text and its tests change.
