import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export interface Scenario {
  requirement: string;
  name: string;
  /** The command that proves the scenario, taken from its "Verified by" line. */
  verifiedBy?: string;
  /** Seconds the check takes, from its "Takes" line. */
  takesSeconds?: number;
  /** Why the check is expensive, from its "Expensive" line. */
  expensive?: string;
  /** Path relative to the change folder. */
  file: string;
  line: number;
}
export interface Requirement {
  name: string;
  file: string;
  line: number;
  scenarios: Scenario[];
}

const VERIFIED_BY = /^\s*-\s*\*\*Verified by:\*\*\s*`(.+)`\s*$/;

const TAKES = /^\s*-\s*\*\*Takes:\*\*\s*about\s+(\d+(?:\.\d+)?)\s*(s|min|h)\s*$/;
const EXPENSIVE = /^\s*-\s*\*\*Expensive:\*\*\s*(.+?)\s*$/;
const UNIT_SECONDS = { s: 1, min: 60, h: 3600 } as const;

export function specFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return specFiles(path);
    return entry.name === "spec.md" ? [path] : [];
  });
}

const HEADING_2 = /^ {0,3}##(?:[ \t]+(.*?))?[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** The fence still open after `line`: a fence line opens one, a plain matching one closes it. */
function nextFence(fence: string | undefined, line: string): string | undefined {
  const marker = FENCE.exec(line);
  if (fence === undefined) return marker ? marker[1] : undefined;
  return marker &&
    marker[1]![0] === fence[0] &&
    marker[1]!.length >= fence.length &&
    !marker[2]!.trim()
    ? undefined
    : fence;
}

/**
 * The text under design.md's `## Review bar` heading up to the next level-2 heading, without its
 * leading and trailing blank lines. Lines inside code fences or indented code are never headings.
 * Undefined when the file, the heading or any text under it is missing.
 */
export function reviewBar(changeDir: string): string | undefined {
  const path = join(changeDir, "design.md");
  if (!existsSync(path)) return undefined;
  let fence: string | undefined;
  let body: string[] | undefined;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const marker = FENCE.exec(line);
    const heading = fence === undefined && !marker ? HEADING_2.exec(line) : null;
    fence = nextFence(fence, line);
    if (heading) {
      if (body) break;
      if ((heading[1] ?? "").trim().toLowerCase() === "review bar") {
        body = [];
        continue;
      }
    }
    body?.push(line);
  }
  if (!body) return undefined;
  while (body.length > 0 && !body[0]!.trim()) body.shift();
  while (body.length > 0 && !body[body.length - 1]!.trim()) body.pop();
  return body.length > 0 ? body.join("\n") : undefined;
}

/** Reads every requirement and scenario of an OpenSpec change's delta specs. */
export function parseChange(changeDir: string): { requirements: Requirement[] } {
  const requirements: Requirement[] = [];
  for (const path of specFiles(join(changeDir, "specs")).sort()) {
    const file = relative(changeDir, path);
    let section = "";
    let requirement: Requirement | undefined;
    let scenario: Scenario | undefined;
    let fence: string | undefined;
    readFileSync(path, "utf8")
      .split("\n")
      .forEach((text, index) => {
        const line = index + 1;
        const inFence = fence !== undefined || FENCE.test(text);
        fence = nextFence(fence, text);
        if (text.startsWith("## ")) {
          section = text.slice(3).trim().toUpperCase();
          requirement = undefined;
          scenario = undefined;
          return;
        }
        // Removed and renamed requirements describe no behaviour to verify.
        if (section.startsWith("REMOVED") || section.startsWith("RENAMED")) return;
        if (text.startsWith("### Requirement:")) {
          requirement = { name: text.slice(16).trim(), file, line, scenarios: [] };
          requirements.push(requirement);
          scenario = undefined;
        } else if (text.startsWith("#### Scenario:") && requirement) {
          scenario = { requirement: requirement.name, name: text.slice(14).trim(), file, line };
          requirement.scenarios.push(scenario);
        } else if (scenario && !inFence) {
          const match = VERIFIED_BY.exec(text);
          if (match) scenario.verifiedBy = (match[1] ?? "").trim();
          const takes = TAKES.exec(text);
          if (takes)
            scenario.takesSeconds =
              Number(takes[1]) * UNIT_SECONDS[takes[2] as keyof typeof UNIT_SECONDS];
          const expensive = EXPENSIVE.exec(text);
          if (expensive) scenario.expensive = expensive[1];
        }
      });
  }
  return { requirements };
}
