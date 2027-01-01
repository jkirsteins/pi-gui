import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

export interface Scenario {
  capability: string;
  requirement: string;
  name: string;
  /** The command that proves the scenario, the change's tasks.md maps to the scenario. */
  verifiedBy?: string;
  /** Seconds the check takes, from its cost line in tasks.md. */
  takesSeconds?: number;
  /** Why the check is expensive, from its cost line in tasks.md. */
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

interface SectionLine {
  text: string;
  line: number;
  code: boolean;
}

/**
 * The lines under the first `## <heading>` of a file up to the next level-2 heading, with their
 * 1-based line numbers. Lines inside code fences or indented code are never headings.
 * Undefined when the file or the heading is missing.
 */
function sectionLines(path: string, heading: string): SectionLine[] | undefined {
  if (!existsSync(path)) return undefined;
  let fence: string | undefined;
  let body: SectionLine[] | undefined;
  readFileSync(path, "utf8")
    .split(/\r?\n/)
    .some((text, index) => {
      const marker = FENCE.exec(text);
      const found = fence === undefined && !marker ? HEADING_2.exec(text) : null;
      const code = fence !== undefined || !!marker;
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
      if (found) {
        if (body) return true;
        if ((found[1] ?? "").trim().toLowerCase() === heading) {
          body = [];
          return false;
        }
      }
      body?.push({ text, line: index + 1, code });
      return false;
    });
  return body;
}

function trimmedText(lines: SectionLine[] | undefined): string | undefined {
  if (!lines) return undefined;
  const texts = lines.map((l) => l.text);
  while (texts.length > 0 && !texts[0]!.trim()) texts.shift();
  while (texts.length > 0 && !texts[texts.length - 1]!.trim()) texts.pop();
  return texts.length > 0 ? texts.join("\n") : undefined;
}

/**
 * The text under design.md's `## Review bar` heading up to the next level-2 heading, without its
 * leading and trailing blank lines. Undefined when the file, the heading or any text is missing.
 */
export function reviewBar(changeDir: string): string | undefined {
  return trimmedText(sectionLines(join(changeDir, "design.md"), "review bar"));
}

/** The text under tasks.md's `## Scenario checks` heading, trimmed like the review bar. */
export function checksSection(changeDir: string): string | undefined {
  return trimmedText(sectionLines(join(changeDir, "tasks.md"), "scenario checks"));
}

/** True when `.openspec.yaml` marks the change with OpenSpec's `skip_specs: true`. */
export function skipsSpecs(changeDir: string): boolean {
  const path = join(changeDir, ".openspec.yaml");
  return (
    existsSync(path) && /^skip_specs:[ \t]+true[ \t]*(#.*)?\r?$/m.test(readFileSync(path, "utf8"))
  );
}

/** The text under proposal.md's `## No specs` heading. Undefined when it has no letter or digit. */
export function noSpecsReason(changeDir: string): string | undefined {
  const text = trimmedText(sectionLines(join(changeDir, "proposal.md"), "no specs"));
  return text && /[\p{L}\p{N}]/u.test(text) ? text : undefined;
}

export interface ScenarioCheck {
  capability: string;
  requirement: string;
  scenario: string;
  command: string;
  line: number;
  takesSeconds?: number;
  expensive?: string;
}

const CHECK_CAPABILITY = /^ {0,3}###[ \t]+(.+?)[ \t]*$/;
const CHECK_REQUIREMENT = /^ {0,3}####[ \t]+(.+?)[ \t]*$/;
const COST_LINE = /^[ \t]+\((.*)\)[ \t]*$/;
const COST_TEXT =
  /^about[ \t]+(\d+(?:\.\d+)?)[ \t]*(s|min|h)(?:,[ \t]*expensive:[ \t]*(.+?))?[ \t]*$/;
const UNIT_SECONDS = { s: 1, min: 60, h: 3600 } as const;
const CHECK_ITEM = /^[-*][ \t]+(.+?):[ \t]+`(.+)`[ \t]*$/;

/** Every mapping in the `## Scenario checks` section of the change's tasks.md, in file order. */
export function scenarioChecks(changeDir: string): ScenarioCheck[] {
  const entries: ScenarioCheck[] = [];
  let capability = "";
  let requirement = "";
  let previous: ScenarioCheck | undefined;
  for (const { text, line, code } of sectionLines(join(changeDir, "tasks.md"), "scenario checks") ??
    []) {
    const above = previous;
    previous = undefined;
    if (code) continue;
    const cost = above ? COST_LINE.exec(text) : null;
    if (above && cost) {
      const parsed = COST_TEXT.exec(cost[1]!.trim());
      if (parsed) {
        above.takesSeconds =
          Number(parsed[1]) * UNIT_SECONDS[parsed[2] as keyof typeof UNIT_SECONDS];
        if (parsed[3]) above.expensive = parsed[3];
      }
      continue;
    }
    const cap = CHECK_CAPABILITY.exec(text);
    if (cap) {
      capability = cap[1]!;
      requirement = "";
      continue;
    }
    const req = CHECK_REQUIREMENT.exec(text);
    if (req) {
      requirement = req[1]!;
      continue;
    }
    const item = CHECK_ITEM.exec(text);
    if (item) {
      previous = {
        capability,
        requirement,
        scenario: item[1]!.trim(),
        command: item[2]!.trim(),
        line,
      };
      entries.push(previous);
    }
  }
  return entries;
}

/** Reads every requirement and scenario of an OpenSpec change's delta specs. */
export function parseChange(changeDir: string): { requirements: Requirement[] } {
  const requirements: Requirement[] = [];
  const checks = scenarioChecks(changeDir);
  for (const path of specFiles(join(changeDir, "specs")).sort()) {
    const file = relative(changeDir, path);
    const capability = relative(join(changeDir, "specs"), dirname(path)).split(sep).join("/");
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
          const name = text.slice(14).trim();
          const check = checks.find(
            (c) =>
              c.capability === capability &&
              c.requirement === requirement!.name &&
              c.scenario === name,
          );
          scenario = {
            capability,
            requirement: requirement.name,
            name,
            verifiedBy: check?.command,
            takesSeconds: check?.takesSeconds,
            expensive: check?.expensive,
            file,
            line,
          };
          requirement.scenarios.push(scenario);
        }
      });
  }
  return { requirements };
}
