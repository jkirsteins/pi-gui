import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { planPath } from "./state.ts";

export interface PlanCheck {
  command: string;
  line: number;
}
export interface PlanFile {
  text: string;
  hasChecksSection: boolean;
  checks: PlanCheck[];
  /** Lines in the Checks section that are not check lines. */
  strays: { line: number; text: string }[];
}

const CHECK_LINE = /^- \*\*Verified by:\*\* `(.+)`$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * The Checks section is strict: every non-blank line must be a check line starting in column 0,
 * so no Markdown construct (fence, indented block, nested list, prose) can hide or fake a check.
 * Fences are tracked only before the section, so a quoted `## Checks` does not open it.
 */
export function readPlan(root: string): PlanFile | undefined {
  const path = planPath(root);
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, "utf8");
  const checks: PlanCheck[] = [];
  const strays: PlanFile["strays"] = [];
  let hasChecksSection = false;
  let inChecks = false;
  let fence: { char: string; length: number } | undefined;
  text.split("\n").forEach((rawLine, index) => {
    const raw = rawLine.trimEnd();
    if (!inChecks) {
      const mark = FENCE.exec(raw);
      if (mark) {
        const run = mark[1] ?? "";
        if (fence === undefined) fence = { char: run[0] ?? "", length: run.length };
        else if (run[0] === fence.char && run.length >= fence.length && !(mark[2] ?? "").trim())
          fence = undefined;
        return;
      }
      if (fence !== undefined) return;
    }
    if (raw.startsWith("## ")) {
      inChecks = raw.trim().toLowerCase() === "## checks";
      hasChecksSection ||= inChecks;
      return;
    }
    if (!inChecks || raw.trim() === "") return;
    const command = (CHECK_LINE.exec(raw)?.[1] ?? "").trim();
    if (command) checks.push({ command, line: index + 1 });
    else strays.push({ line: index + 1, text: raw.trim() });
  });
  return { text, hasChecksSection, checks, strays };
}

/**
 * Identifies the plan text, so a later edit to an approved plan is noticed. Only cosmetic
 * whitespace is ignored (trailing spaces, extra and trailing blank lines); leading
 * whitespace and spaces inside a line, such as in a quoted command, count.
 */
export function planFingerprint(root: string): string | undefined {
  const plan = readPlan(root);
  if (!plan) return undefined;
  const cosmetic = plan.text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .replace(/^\n+|\n+$/g, "");
  return createHash("sha256").update(cosmetic).digest("hex");
}
