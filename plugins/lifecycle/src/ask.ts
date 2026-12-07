import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { readPlan } from "./plan.ts";
import { planPath } from "./state.ts";
import type { Assignment } from "./assign.ts";
import { parseChange, specFiles } from "./spec.ts";

const PROPOSAL_LIMIT = 900;

/** Why a question cannot be put to the user, or undefined when it can. */
export function askError(
  question: unknown,
  context: unknown,
  options: unknown,
): string | undefined {
  if (typeof question !== "string" || !question.trim()) return "Give the question as text.";
  if (typeof context !== "string" || !context.trim())
    return "Give the context: what you found, what each option means for the user, and how the options compare. The user has not read your tool calls.";
  if (!Array.isArray(options) || options.length < 2 || options.length > 4)
    return "Give 2 to 4 options. The user can always type their own reply instead.";
  const labels = options.map((option) => (typeof option === "string" ? option.trim() : ""));
  if (labels.some((label) => !label)) return "An option is empty. Every option needs text.";
  if (new Set(labels.map((label) => label.toLowerCase())).size !== labels.length)
    return "Two options are the same. Give different options.";
  return undefined;
}

/** Pi shows a dialog by its title's first line; the app draws the rest as the card's context. */
export function questionTitle(question: string, context: string): string {
  return `${oneLine(question)}\n\n${context.trim()}`;
}

export function oneLine(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

export function answerText(question: string, answer: string | undefined): string {
  if (answer !== undefined) return `The user answered "${question}" with: ${answer}`;
  return [
    `The user closed the question "${question}" without picking an option.`,
    "If a reply from them follows as a message, act on that reply.",
    "If none follows, end your turn and wait for them.",
    "Do not ask the same question again unless they ask you to.",
  ].join(" ");
}

/** Workers put their questions to their lead; a thread with a broken brief does no work. */
export function mayAskUser(lifecycleActive: boolean, assignment: Assignment): boolean {
  if (assignment.kind === "blocked") return false;
  return !(lifecycleActive && assignment.kind === "role" && assignment.role !== "lead");
}

/** Inline code that stays code when the text itself contains a backtick. */
export function codeSpan(text: string): string {
  return text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``;
}

/** Shortens a long section at a line break, closing a code block the cut would leave open. */
function cut(markdown: string, file = "proposal.md"): string {
  const head = markdown.slice(0, PROPOSAL_LIMIT);
  const lineEnd = head.lastIndexOf("\n");
  const kept = (lineEnd > PROPOSAL_LIMIT / 2 ? head.slice(0, lineEnd) : head).trimEnd();
  const openFence = (kept.match(/^```/gm) ?? []).length % 2 === 1;
  return `${kept}${openFence ? "\n```\n\n" : " "}... (more in ${file})`;
}

function section(markdown: string, heading: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.trim().toLowerCase() === `## ${heading}`);
  if (start === -1) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
}

export interface DesignTab {
  label: string;
  markdown: string;
}

function readNonBlank(path: string): string | undefined {
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, "utf8");
  return text.trim() ? text : undefined;
}

/** The change's proposal, specs and design as tabs of the approval card. Missing or blank files get none. */
export function designTabs(changeDir: string): DesignTab[] {
  const tabs: DesignTab[] = [];
  const proposal = readNonBlank(join(changeDir, "proposal.md"));
  if (proposal) tabs.push({ label: "Proposal", markdown: proposal });

  const specsDir = join(changeDir, "specs");
  const specs = specFiles(specsDir)
    .sort()
    .map(
      (path) => `# ${relative(specsDir, dirname(path))}\n\n${readFileSync(path, "utf8").trimEnd()}`,
    );
  if (specs.length) {
    const count = parseChange(changeDir).requirements.reduce(
      (sum, requirement) => sum + requirement.scenarios.length,
      0,
    );
    tabs.push({
      label: `Specs (${count} ${count === 1 ? "scenario" : "scenarios"})`,
      markdown: specs.join("\n\n"),
    });
  }

  const design = readNonBlank(join(changeDir, "design.md"));
  if (design) tabs.push({ label: "Design", markdown: design });
  return tabs;
}

/**
 * What the user is shown when asked to approve a design: what changes, and every scenario with
 * the command that proves it. Markdown.
 */
export function designSummary(changeDir: string, change: string): string {
  const proposalPath = join(changeDir, "proposal.md");
  let changes = existsSync(proposalPath)
    ? section(readFileSync(proposalPath, "utf8"), "what changes")
    : "";
  if (changes.length > PROPOSAL_LIMIT) changes = cut(changes);

  const { requirements } = parseChange(changeDir);
  const count = requirements.reduce((sum, requirement) => sum + requirement.scenarios.length, 0);
  const parts: string[] = [];
  if (changes) parts.push(`**What changes**\n\n${changes}`);
  parts.push(
    `**Acceptance criteria** (${count} ${count === 1 ? "scenario" : "scenarios"}, each with the command that proves it)`,
  );
  for (const requirement of requirements) {
    const scenarios = requirement.scenarios.map(
      (scenario) => `- ${scenario.name}  \n  ${codeSpan(scenario.verifiedBy ?? "no check")}`,
    );
    parts.push([`**${requirement.name}**`, "", ...scenarios].join("\n"));
  }
  parts.push(
    `The full design is in \`openspec/changes/${change}/\`. It passed the script checks and an independent check. Confirm to start building, or type what should change.`,
  );
  return parts.join("\n\n");
}

/** What the user is shown when asked to approve a plan: its goal and every check. Markdown. */
export function planSummary(root: string): string {
  const plan = readPlan(root);
  const name = relative(root, planPath(root));
  let goal = plan ? section(plan.text, "goal") : "";
  if (goal.length > PROPOSAL_LIMIT) goal = cut(goal, name);
  const checks = plan?.checks ?? [];
  const parts: string[] = [];
  if (goal) parts.push(`**Goal**\n\n${goal}`);
  parts.push(
    `**Checks** (${checks.length} ${checks.length === 1 ? "check" : "checks"}, each a command that must pass)`,
    checks.map((check) => `- ${codeSpan(check.command)}`).join("\n"),
  );
  parts.push(
    `The full plan is in \`${name}\`. It passed the script checks and an independent check. Confirm to start building, or type what should change.`,
  );
  return parts.join("\n\n");
}

export function planTabs(root: string): DesignTab[] {
  const text = readNonBlank(planPath(root));
  return text ? [{ label: "Plan", markdown: text }] : [];
}
