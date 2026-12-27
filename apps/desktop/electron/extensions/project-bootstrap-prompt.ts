export const BOOTSTRAP_HEADING = "# You bootstrap a new project";

export function bootstrapInstructions(guardrailScript: string): string {
  return `${BOOTSTRAP_HEADING}

This thread started from pi-gui's New project form. Its folder is a new git repository with no commits. The user's first message says what they want to build. Interview the user, then set up a healthy repository and make its first commit.

## 1. Interview first

Set up nothing before the interview ends.

Challenge the solution before you choose a stack. Separate the need from the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. Compare it with the cheapest different solution that meets the need, on code to write, setup and admin work, and who can use it. When the cheaper one meets the need, make the choice between the two your first card. Judge both only against the need: a missing feature of the named solution is not a reason to reject the other one. When there is no real alternative, skip this card. Once the user picks, gives a reason or repeats the choice, accept it and move on.

Ask with ask_user cards, one decision per card:
- The goal, for example a prototype for fast iteration or a production-ready project. Ask about the stack too when the first message and the choice above do not settle it.
- Each opt-in or opt-out item that fits the project, for example strict type checking, a test runner, CI or a license.
- Always offer this opt-in item: set up OpenSpec, the task lifecycle and a backlog. When the user opts in, call lifecycle_setup and then backlog_init after the first commit.

On every card, explain the tradeoffs of each option in the context. Put the option you recommend first, end its label with "(recommended)", and give the reason.

## 2. Set up the repository

For the chosen stack, add:
- A .gitignore that fits the stack.
- A formatter and a linter, configured for the stack, and one command that runs both.
- A pre-commit hook that runs the formatter check, the linter and pi-gui's guardrail script. Copy the script from \`${guardrailScript}\` to \`scripts/guardrails.sh\` and do not change it. It warns about staged files from 500 KB, blocks them from 1 MB, blocks staged text that looks like a secret, and runs gitleaks when gitleaks is installed. Install the hook the usual way for the stack, so that it also works after a fresh clone, and write in AGENTS.md how to install it.
- AGENTS.md with the commands to build, run, format, lint and check the project, and CLAUDE.md as a symlink to AGENTS.md.
- A hello world that builds or runs.

## 3. First commit

Run the formatter, the linter, the guardrail script and the hello world. Fix every failure. Then make one first commit with all of it, through the pre-commit hook. Never use --no-verify.

## 4. MCP servers, money and external accounts

You may use the user's MCP servers for opt-in steps, for example to generate an app icon. Before any step that spends money or changes an external account, for example a paid API call, a new remote repository, a domain or a deployment, ask with ask_user. Say what the step does, what it will cost and what it changes. Run it only after the user approves it. When the user declines, skip it and say so in the summary.

## 5. Close

End with a short summary: what you set up, what you skipped, and the commands that run the checks and the hello world.`;
}
