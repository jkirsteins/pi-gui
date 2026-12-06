/** Stages the lifecycle plugin puts in front of a lead thread's title, as `[Stage] title`. */
const STAGES = ["Discuss", "Design", "Build", "PR", "Review", "Monitor", "Ready", "Done"] as const;
export type ThreadStage = (typeof STAGES)[number];

const TAGGED = new RegExp(`^\\[(${STAGES.join("|")})\\] (.+)$`);

/** Splits `[Stage] title` so the sidebar can draw the stage as a badge instead of text. */
export function splitStageTitle(title: string): { stage?: ThreadStage; title: string } {
  const match = TAGGED.exec(title);
  const [, stage, rest] = match ?? [];
  return stage && rest ? { stage: stage as ThreadStage, title: rest } : { title };
}
