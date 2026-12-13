import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export interface Scenario {
  requirement: string;
  name: string;
  /** The command that proves the scenario, taken from its "Verified by" line. */
  verifiedBy?: string;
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

export function specFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return specFiles(path);
    return entry.name === "spec.md" ? [path] : [];
  });
}

/** The text under `## Review bar` in the change's design.md, or undefined when there is none. */
export function reviewBar(changeDir: string): string | undefined {
  const path = join(changeDir, "design.md");
  if (!existsSync(path)) return undefined;
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim().toLowerCase() === "## review bar");
  if (start < 0) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

/** Reads every requirement and scenario of an OpenSpec change's delta specs. */
export function parseChange(changeDir: string): { requirements: Requirement[] } {
  const requirements: Requirement[] = [];
  for (const path of specFiles(join(changeDir, "specs")).sort()) {
    const file = relative(changeDir, path);
    let section = "";
    let requirement: Requirement | undefined;
    let scenario: Scenario | undefined;
    readFileSync(path, "utf8")
      .split("\n")
      .forEach((text, index) => {
        const line = index + 1;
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
        } else if (scenario) {
          const match = VERIFIED_BY.exec(text);
          if (match) scenario.verifiedBy = (match[1] ?? "").trim();
        }
      });
  }
  return { requirements };
}
