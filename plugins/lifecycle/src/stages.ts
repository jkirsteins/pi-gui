export const STAGES = ["discuss", "design", "build", "pr", "review", "monitor", "done"] as const;
export type Stage = (typeof STAGES)[number];

const LABELS: Record<Stage, string> = {
  discuss: "Discuss",
  design: "Design",
  build: "Build",
  pr: "PR",
  review: "Review",
  monitor: "Monitor",
  done: "Done",
};

export function stageLabel(stage: Stage): string {
  return LABELS[stage];
}

export function isStage(value: unknown): value is Stage {
  return typeof value === "string" && (STAGES as readonly string[]).includes(value);
}

/** Going back is always allowed. Going forward is one stage at a time, so no gate is skipped. */
export function transitionError(from: Stage, to: Stage): string | undefined {
  const a = STAGES.indexOf(from);
  const b = STAGES.indexOf(to);
  if (b <= a + 1) return undefined;
  return `Cannot go from ${from} to ${to}: the next stage is ${STAGES[a + 1]}.`;
}
