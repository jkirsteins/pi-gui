export type GateKind = "design" | "scope" | "plan" | "plan-scope";
export interface GateFile {
  path: string;
  content: string;
}
export interface Verdict {
  pass: boolean;
  failures: { item: string; file?: string; line?: number; reason: string }[];
}

const SUBJECTS: Record<GateKind, string> = {
  design: "design of one change",
  scope: "scope of one change",
  plan: "plan of one task",
  "plan-scope": "scope of one task's plan",
};

const CHECKLISTS: Record<GateKind, string[]> = {
  design: [
    'Every scenario\'s "Verified by" command could actually fail if the behaviour were wrong. A command such as `true`, or one that only builds or lints, does not prove a behaviour scenario.',
    'Every "Verified by" command can run without a human: nothing to look at, click or confirm by hand.',
    "Every scenario states an outcome that can be observed, not an intention.",
    "Everything the proposal says will change is covered by at least one scenario.",
    'The proposal and design state no assumption as untested ("to verify", "TBD", "need to check") that an agent could have tested before design.',
  ],
  scope: [
    "Every changed file serves something the proposal says will change. Unrelated edits fail this item.",
    "Nothing the proposal promised is missing from the diff.",
  ],
  plan: [
    'Every "Verified by" command in the plan\'s Checks could actually fail if the goal were not reached. A command such as `true`, or one that only builds or lints, does not prove a goal about what the work does.',
    'Every "Verified by" command can run without a human: nothing to look at, click or confirm by hand.',
    "The plan states its goal, its steps and what is out of scope.",
    "Every part of the goal is covered by at least one check.",
    'The plan states no assumption as untested ("to verify", "TBD", "need to check") that an agent could have tested before design.',
  ],
  "plan-scope": [
    "Every changed file serves something the plan's goal or steps name. Unrelated edits fail this item.",
    "Nothing the plan promised is missing from the diff.",
  ],
};

/** A fixed checklist, so the gate cannot grow new requirements from one run to the next. */
export function buildGatePrompt(kind: GateKind, files: GateFile[]): string {
  const items = CHECKLISTS[kind].map((text, i) => `${i + 1}. ${text}`).join("\n");
  const body = files.map((f) => `=== ${f.path} ===\n${f.content}`).join("\n\n");
  return [
    `You are a gate check for the ${SUBJECTS[kind]}. Answer only the checklist below, each item yes or no.`,
    "Do not add requirements, preferences or suggestions. An item fails only if you can point to the place that fails it.",
    "",
    "Checklist:",
    items,
    "",
    "Reply with one JSON object and nothing else:",
    '{"pass": true|false, "failures": [{"item": "<number>", "file": "<path>", "line": <number>, "reason": "<one sentence>"}]}',
    '"pass" is true only when every item is yes and "failures" is empty.',
    "",
    "Files:",
    body,
  ].join("\n");
}

const unreadable = (reason: string): Verdict => ({
  pass: false,
  failures: [{ item: "gate", reason }],
});

/** Anything that is not a clear verdict fails the gate. */
export function parseVerdict(reply: string): Verdict {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start < 0 || end <= start) return unreadable("The gate check did not return a verdict.");
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    return unreadable("The gate check's verdict could not be read.");
  }
  const verdict = raw as { pass?: unknown; failures?: unknown };
  if (typeof verdict.pass !== "boolean" || !Array.isArray(verdict.failures)) {
    return unreadable("The gate check's verdict was incomplete.");
  }
  const failures = (verdict.failures as Record<string, unknown>[]).map((f) => ({
    item: String(f.item ?? "?"),
    ...(typeof f.file === "string" ? { file: f.file } : {}),
    ...(typeof f.line === "number" ? { line: f.line } : {}),
    reason: String(f.reason ?? "no reason given"),
  }));
  return { pass: verdict.pass && failures.length === 0, failures };
}

export async function runGateCheck(
  kind: GateKind,
  files: GateFile[],
  complete: (prompt: string) => Promise<string>,
): Promise<Verdict> {
  try {
    return parseVerdict(await complete(buildGatePrompt(kind, files)));
  } catch (error) {
    return unreadable(
      `The gate check could not run: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
