import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import type { Assignment } from "./assign.ts";
import { checkCost, formatDuration } from "./check-cost.ts";
import {
  noSpecsReason,
  parseChange,
  reviewBar,
  scenarioChecks,
  skipsSpecs,
  specFiles,
} from "./spec.ts";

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
export function questionTitle(
  question: string,
  context: string,
  answerToReply?: string,
  /** Set when the card shows although the type's setting is Lead decides. */
  asked?: { readonly label: string; readonly reason: string },
): string {
  const answer = answerToReply?.trim();
  const body = asked
    ? `**Why you are asked:** ${asked.reason} (${asked.label} is set to Lead decides.)\n\n${context.trim()}`
    : context.trim();
  if (!answer) return `${oneLine(question)}\n\n${body}`;
  return `${oneLine(question)}\n\n### Answer to your reply\n\n${answer}\n\n---\n\n${body}`;
}

export const ANSWER_FIRST_RULE =
  "Answer what they said first, in plain text or in answer_to_reply, before you put the next decision to them.";

export function answerReplyFirst(
  question: string,
  option: string | undefined,
  typed: boolean,
): string {
  const q = oneLine(question);
  const later = "it reaches you when you end your turn.";
  const reply =
    option === undefined
      ? `Your question "${q}" got a reply: the user's message. That message is the whole reply. Nothing is missing. If it is not in the thread yet, ${later}`
      : typed
        ? `On your question "${q}" the user picked "${option}" and also typed a message. The pick and that message are the whole reply. Nothing is missing. If the message is not in the thread yet, ${later}`
        : `On your question "${q}" the user picked "${option}". That pick is the whole reply. Nothing is missing.`;
  return `${reply} Answer it before you ask again: put your answer in answer_to_reply, or answer in plain text in your reply and end your turn.`;
}

export function oneLine(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

export function answerText(
  question: string,
  answer: string | undefined,
  from: "user" | "workflow" = "user",
): string {
  if (from === "workflow") {
    if (answer !== undefined)
      return `The workflow thread answered "${question}" with: ${answer}. For this task this counts as the user's answer.`;
    return [
      `The workflow thread closed the question "${question}" without an answer.`,
      "If a message from it follows, act on it.",
      "If none follows, end your turn and wait.",
      "Do not ask the same question again unless it asks you to.",
    ].join(" ");
  }
  if (answer !== undefined)
    return `The user answered "${question}" with: ${answer}. ${ANSWER_FIRST_RULE}`;
  return [
    `The user closed the question "${question}" without picking an option.`,
    "If a reply from them follows as a message, act on that reply.",
    ANSWER_FIRST_RULE,
    "If none follows, end your turn and wait for them.",
    "Do not ask the same question again unless they ask you to.",
  ].join(" ");
}

/** Workers and helpers put their questions to their parent; a thread with a broken brief does no work. */
export function mayAskUser(lifecycleActive: boolean, assignment: Assignment): boolean {
  if (assignment.kind === "blocked" || assignment.kind === "helper") return false;
  return !(lifecycleActive && assignment.kind === "role" && assignment.role !== "lead");
}

/** Inline code that stays code when the text itself contains a backtick. */
export function codeSpan(text: string): string {
  return text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``;
}

/** Shortens a long section at a line break, closing a code block the cut would leave open. */
function cut(markdown: string): string {
  const head = markdown.slice(0, PROPOSAL_LIMIT);
  const lineEnd = head.lastIndexOf("\n");
  const kept = (lineEnd > PROPOSAL_LIMIT / 2 ? head.slice(0, lineEnd) : head).trimEnd();
  const openFence = (kept.match(/^```/gm) ?? []).length % 2 === 1;
  return `${kept}${openFence ? "\n```\n\n" : " "}... (more in proposal.md)`;
}

function section(markdown: string, heading: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.trim().toLowerCase() === `## ${heading}`);
  if (start === -1) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
}

export type BadgeTone = "added" | "removed" | "changed";

export interface TextChange {
  note?: string;
  before: string;
  after: string;
}

export interface DesignOutline {
  detailNoun: { one: string; other: string };
  groups: {
    title: string;
    markdown: string;
    change?: TextChange;
    items: {
      title: string;
      badge?: string;
      badgeTone?: BadgeTone;
      markdown: string;
      change?: TextChange;
      details: {
        title: string;
        markdown: string;
        badge?: string;
        badgeTone?: BadgeTone;
        change?: TextChange;
      }[];
    }[];
  }[];
}

export interface DesignTab {
  label: string;
  markdown: string;
  outline?: DesignOutline;
}

/** Each capability's requirements and scenarios as groups, items and details, without the spec boilerplate. */
export function specOutline(changeDir: string): DesignOutline {
  const specsDir = join(changeDir, "specs");
  const checks = scenarioChecks(changeDir);
  const groups = specFiles(specsDir)
    .sort()
    .map((path) => {
      const title = relative(specsDir, dirname(path)).split(sep).join("/");
      const group = { text: [] as string[], items: [] as OutlineDraft[] };
      let open: OutlineDraft | undefined;
      let section = "";
      let fence: string | undefined;
      let titleSeen = false;
      for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
        const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
        if (fence === undefined) {
          if (marker) fence = marker[1];
        } else if (
          marker &&
          marker[1]![0] === fence[0] &&
          marker[1]!.length >= fence.length &&
          !marker[2]!.trim()
        ) {
          fence = undefined;
        }
        if (fence === undefined) {
          if (!titleSeen && /^#[ \t]/.test(line)) {
            titleSeen = true;
            continue;
          }
          if (/^##[ \t]/.test(line)) {
            open = undefined;
            const op = /^##\s+(ADDED|MODIFIED|REMOVED)\s+Requirements(?:[ \t]+#+)?\s*$/i.exec(line);
            section = op?.[1]?.toUpperCase() ?? "";
            if (op || /^##[ \t]+Purpose\s*$/i.test(line)) continue;
            group.text.push(line);
            continue;
          }
          const bullet =
            section === "REMOVED"
              ? /^\s*[-*+]\s*`?###\s*Requirement:\s*(.+?)`?\s*$/i.exec(line)
              : null;
          if (bullet) {
            group.items.push({ title: bullet[1]!.trim(), badge: "Removed", text: [], details: [] });
            open = undefined;
            continue;
          }
          const requirement = /^###\s*Requirement:\s*(.*?)\s*$/i.exec(line);
          if (requirement) {
            const badge = { MODIFIED: "Modified", REMOVED: "Removed" }[section];
            open = { title: requirement[1]!, badge, text: [], details: [] };
            group.items.push(open);
            continue;
          }
          const scenario = /^#### Scenario:\s*(.*?)\s*$/.exec(line);
          if (scenario && open) {
            open.details.push({ title: scenario[1]!, text: [] });
            continue;
          }
        }
        const detail = open?.details[open.details.length - 1];
        (detail?.text ?? open?.text ?? group.text).push(line);
      }
      const join = (text: string[]) => text.join("\n").trim();
      return {
        title,
        markdown: join(group.text),
        items: group.items.map((item) => ({
          title: item.title,
          ...(item.badge ? { badge: item.badge } : {}),
          markdown: join(item.text),
          details: item.details.map((d) => {
            const check = checks.find(
              (c) =>
                c.capability === title && c.requirement === item.title && c.scenario === d.title,
            );
            const text = join(d.text);
            if (!check) return { title: d.title, markdown: text };
            const line = `- **Check:** ${codeSpan(check.command)}`;
            return { title: d.title, markdown: text ? `${text}\n${line}` : line };
          }),
        })),
      };
    });
  return { detailNoun: { one: "scenario", other: "scenarios" }, groups };
}

interface OutlineDraft {
  title: string;
  badge: string | undefined;
  text: string[];
  details: { title: string; text: string[] }[];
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
      outline: specOutline(changeDir),
    });
  }

  const design = readNonBlank(join(changeDir, "design.md"));
  if (design) tabs.push({ label: "Design", markdown: design });
  return tabs;
}

/** The expensive checks, when there are some, and the total of checks and time. */
export function costSection(
  changeDir: string,
  projectList: string[],
): { markdown: string; expensive: number } {
  if (skipsSpecs(changeDir))
    return { markdown: "**Checks:** none. This change has no specs.", expensive: 0 };
  const { requirements } = parseChange(changeDir);
  const cost = checkCost(
    requirements.flatMap((requirement) => requirement.scenarios),
    projectList,
  );
  const parts: string[] = [];
  if (cost.expensive.length > 0) {
    const items = cost.expensive.map(
      (check) =>
        `- ${check.scenario}: ${formatDuration(check.seconds)}. ${check.why}  \n  ${codeSpan(check.command)}`,
    );
    parts.push(
      [
        "**Expensive checks**",
        "",
        ...items,
        "",
        "Confirming also approves these expensive checks. To reject only them, type what should change instead of confirming.",
      ].join("\n"),
    );
  }
  parts.push(
    `**Checks:** ${cost.count} ${cost.count === 1 ? "check" : "checks"}, ${formatDuration(cost.totalSeconds)} for one pass${cost.expensive.length > 0 ? `, ${cost.expensive.length} of them expensive` : ""}.`,
  );
  return { markdown: parts.join("\n\n"), expensive: cost.expensive.length };
}

export function checksTab(changeDir: string, projectList: string[]): DesignTab {
  const { markdown, expensive } = costSection(changeDir, projectList);
  return { label: expensive > 0 ? `Checks (${expensive} expensive)` : "Checks", markdown };
}

/**
 * What the user is shown when asked to approve a design: what changes, and every scenario with
 * the command that tasks.md maps to it. Markdown.
 */
export function designSummary(
  changeDir: string,
  change: string,
  projectList: string[] = [],
): string {
  const proposalPath = join(changeDir, "proposal.md");
  let changes = existsSync(proposalPath)
    ? section(readFileSync(proposalPath, "utf8"), "what changes")
    : "";
  if (changes.length > PROPOSAL_LIMIT) changes = cut(changes);

  const { requirements } = parseChange(changeDir);
  const count = requirements.reduce((sum, requirement) => sum + requirement.scenarios.length, 0);
  const parts: string[] = [costSection(changeDir, projectList).markdown];
  const noSpecs = skipsSpecs(changeDir);
  if (noSpecs) parts.push(`**No specs**\n\n${noSpecsReason(changeDir) ?? "no reason given"}`);
  if (changes) parts.push(`**What changes**\n\n${changes}`);
  const bar = reviewBar(changeDir);
  if (bar) parts.push(`**Review bar**\n\n${bar}`);
  if (!noSpecs)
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
