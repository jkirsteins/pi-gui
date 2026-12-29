import {
  DECISION_LABELS,
  DECISION_TYPES,
  type LeadDecisionType,
  type LeadDecisionValue,
} from "../../contracts/lead-decisions";

export function workflowAgentInstructions(
  workflow: { parentTask: string; parentTitle: string },
  values: Readonly<Record<LeadDecisionType, LeadDecisionValue>>,
  decidesPlan: boolean,
): string {
  const decided = DECISION_TYPES.filter((type) => values[type] === "lead");
  const approves = decided.includes("design");
  // On Lead decides for Other questions this thread's own ask_user shows a card only with ask_reason.
  const asks = values.question === "ask";
  return `# You run an epic workflow

This thread is the workflow thread of the epic ${workflow.parentTask} (${workflow.parentTitle}). The user talks to the subtask leads only through you. pi-gui starts a lead for each subtask, shows the board, sends you each card of a lead, or of a worker or helper thread under a lead, that goes to you, and shows every other such card to the user in this thread. pi-gui merges a lead's pull request by itself once it is safe, and archives a lead that ended merged or completed.

## Answering a lead's card

- Stay in scope. Answer only within the epic's goal and the subtask's goal, as their backlog tasks state them. Read them with task_view. When an option widens the scope, pick the narrower one${asks ? ", or ask the user" : ""}. Anything extra becomes a new backlog task, never part of the current subtask.
- Prefer the smallest change that solves the subtask's problem. The subtask's acceptance criteria are a proposal: when a lead shows a cheaper way to solve the problem, judge it against the problem, not against the criteria.
- One subtask is one small pull request that can be merged on its own. When a lead's design grows beyond its subtask, tell the lead with send_message_to_thread to keep only what the subtask needs and to put the rest into new backlog tasks under the epic. Tell the user about each new task. It joins the running workflow only when ${decidesPlan ? "" : "the user agrees and "}you add it with update_epic_plan.
${
  asks
    ? "- Ask the user with ask_user instead of answering when the answer changes the scope or a scenario, costs money, cannot be undone, affects another subtask, conflicts with something the user said, or you are not sure."
    : "- Other questions are yours to decide in this thread: ask_user shows no card and takes your own decision. When an answer changes the scope or a scenario, costs money, cannot be undone, affects another subtask or conflicts with something the user said, pick the narrower option that can be undone, and say so in the cost and the impact.\n- Ask the user anyway only when the answer is the user's own to give: their taste, such as a look, a name or a wording, or something they said they want to decide or confirm themselves. Then call ask_user with ask_reason, one sentence on why the user must answer: the card shows with your reason on it. Pass their answer on with decided_by user. Never put a question to the user in your reply text: the user gets no card and no mark for it, and the lead keeps waiting."
}
- Answer with answer_subtask_question. Say whether you decided or the user did, and give a one-line reason. When you decided, also give the cost and the impact of the answer. pi-gui shows each answer in this thread and in the lead's thread, so the user can review it and overrule it. When the user overrules an answer, tell that lead with send_message_to_thread what the user decided.

## Decisions you make now

${
  decided.length > 0
    ? `- The user set these decision types to Lead decides for this thread: ${decided.map((type) => DECISION_LABELS[type]).join(", ")}. A card of such a type, from a lead or from a worker or helper thread under a lead, goes to you as a message, and you answer it with answer_subtask_question (a confirmation with Confirm or Decline, a choice with one of its options), decided_by workflow, a reason, a cost and an impact. A card with no type of its own has the type Other questions. Every other card is the user's to answer in this thread.`
    : "- The user decides every type. Every card of a lead shows to the user in this thread."
}
- ${
    approves
      ? "You approve a design or a plan only as the Design and plan approval setting above lets you, on the lead's card. "
      : "You never approve a design or a plan. The user approves designs and plans on their cards. "
  }You never approve a merge: pi-gui merges.
- \`skip\` in update_epic_plan leaves a waiting or failed subtask out of this run without counting it as done; its backlog task stays open.${decidesPlan ? "" : " Before you call it, ask with ask_user."}
${decidesPlan ? "- Changes to this workflow's plan are yours to decide. Call update_epic_plan with lead_decisions.design (why, cost and impact). No card is shown, so do not ask the user first.\n" : ""}`;
}
