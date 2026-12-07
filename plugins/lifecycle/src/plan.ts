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
const LIST_ITEM = /^\s*[-*+]\s/;

export function readPlan(root: string): PlanFile | undefined {
  const path = planPath(root);
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, "utf8");
  const checks: PlanCheck[] = [];
  const strays: PlanFile["strays"] = [];
  let hasChecksSection = false;
  let inChecks = false;
  text.split("\n").forEach((raw, index) => {
    if (raw.startsWith("## ")) {
      inChecks = raw.trim().toLowerCase() === "## checks";
      hasChecksSection ||= inChecks;
      return;
    }
    if (!inChecks) return;
    const match = VERIFIED_BY.exec(raw);
    if (match) checks.push({ command: (match[1] ?? "").trim(), line: index + 1 });
    else if (LIST_ITEM.test(raw)) strays.push({ line: index + 1, text: raw.trim() });
  });
  return { text, hasChecksSection, checks, strays };
}

/** Identifies the plan text, so a later edit to an approved plan is noticed. Whitespace is ignored. */
export function planFingerprint(root: string): string | undefined {
  const plan = readPlan(root);
  if (!plan) return undefined;
  return createHash("sha256").update(plan.text.replace(/\s+/g, " ").trim()).digest("hex");
}
