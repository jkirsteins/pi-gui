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
  /** List items in the Checks section that are not check lines. */
  strays: { line: number; text: string }[];
}

const VERIFIED_BY = /^\s*-\s*\*\*Verified by:\*\*\s*`(.+)`\s*$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;
const FENCE = /^\s*(```|~~~)/;

export function readPlan(root: string): PlanFile | undefined {
  const path = planPath(root);
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, "utf8");
  const checks: PlanCheck[] = [];
  const strays: PlanFile["strays"] = [];
  let hasChecksSection = false;
  let inChecks = false;
  let fence: string | undefined;
  text.split("\n").forEach((raw, index) => {
    const mark = FENCE.exec(raw)?.[1];
    if (mark) {
      if (fence === undefined) fence = mark;
      else if (fence === mark) fence = undefined;
      return;
    }
    if (fence !== undefined) return;
    if (raw.startsWith("## ")) {
      inChecks = raw.trim().toLowerCase() === "## checks";
      hasChecksSection ||= inChecks;
      return;
    }
    if (!inChecks) return;
    const match = VERIFIED_BY.exec(raw);
    const command = (match?.[1] ?? "").trim();
    if (command) checks.push({ command, line: index + 1 });
    else if (match || LIST_ITEM.test(raw)) strays.push({ line: index + 1, text: raw.trim() });
  });
  return { text, hasChecksSection, checks, strays };
}

/**
 * Identifies the plan text, so a later edit to an approved plan is noticed. Only cosmetic
 * whitespace is ignored (line ends and blank lines); spaces inside a line, such as in a
 * quoted command, count.
 */
export function planFingerprint(root: string): string | undefined {
  const plan = readPlan(root);
  if (!plan) return undefined;
  const cosmetic = plan.text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return createHash("sha256").update(cosmetic).digest("hex");
}
