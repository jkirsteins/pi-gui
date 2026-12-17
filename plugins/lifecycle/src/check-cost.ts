import type { Scenario } from "./spec.ts";

export interface ExpensiveCheck {
  scenario: string;
  command: string;
  seconds: number;
  why: string;
}

export interface CheckCost {
  count: number;
  totalSeconds: number;
  expensive: ExpensiveCheck[];
}

/** One entry per distinct "Verified by" command; its duration is the largest Takes of its scenarios. */
export function checkCost(scenarios: Scenario[], projectList: string[]): CheckCost {
  const groups = new Map<string, Scenario[]>();
  for (const scenario of scenarios) {
    if (!scenario.verifiedBy) continue;
    groups.set(scenario.verifiedBy, [...(groups.get(scenario.verifiedBy) ?? []), scenario]);
  }
  let totalSeconds = 0;
  const expensive: ExpensiveCheck[] = [];
  for (const [command, group] of groups) {
    const seconds = Math.max(0, ...group.map((s) => s.takesSeconds ?? 0));
    totalSeconds += seconds;
    const marked = group.find((s) => s.expensive);
    const listed = projectList.find((text) => command.includes(text));
    if (!marked && listed === undefined) continue;
    expensive.push({
      scenario: (marked ?? group[0]!).name,
      command,
      seconds,
      why: marked?.expensive ?? `The project lists checks that contain \`${listed}\` as expensive.`,
    });
  }
  return { count: groups.size, totalSeconds, expensive };
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return "under a minute";
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? "about 1 minute" : `about ${minutes} minutes`;
}
