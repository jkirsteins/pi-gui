export type GateKind = "design" | "scope" | "amendment";
export interface GateFile {
  path: string;
  content: string;
}
export interface Verdict {
  pass: boolean;
  failures: { item: string; file?: string; line?: number; reason: string }[];
}

const contractItems = (scenarios: string): string[] => [
  `None of ${scenarios} reads as a test description instead of one behavioural case. A scenario fails this item when it sets up arbitrary fixture values, lists input variants one by one, asserts internal calls or code structure, or uses AND to add an unrelated case. An exact value that is itself a product or protocol rule passes, and so does an important edge case. Name the scenario in the reason.`,
  `None of ${scenarios}, and none of their requirements, describes one-off work instead of lasting product behaviour. It fails this item when it describes something that is done once and is then over, such as publishing a release, deploying, editing documentation or getting a person's confirmation. A rule that the product follows every time passes, also when the product itself handles releases, deployments or documents. Name the scenario in the reason.`,
  `None of ${scenarios} is a regression test added for a bug fix in place of an amended rule. It fails this item when it replays how a bug happened and no requirement text states the corrected rule. Name the scenario in the reason.`,
];

const CHECKLISTS: Record<GateKind, string[]> = {
  design: [
    "Every scenario's check command in the `## Scenario checks` section of tasks.md could actually fail if the behaviour were wrong. A command such as `true`, or one that only builds or lints, does not prove a behaviour scenario.",
    "Every check command can run without a human: nothing to look at, click or confirm by hand.",
    "Every scenario states an outcome that can be observed, not an intention.",
    "Every change to product behaviour that the proposal, design.md or tasks.md describes is covered by at least one scenario. Product behaviour is what a user or another system can observe when the product runs. This holds also when the proposal says that the change has no specs: the stated reason does not excuse a behaviour change. Work that changes no product behaviour, such as a release, a deployment, a documentation edit, a refactor or a one-time confirmation, needs no scenario and passes this item.",
    'The proposal and design state no assumption as untested ("to verify", "TBD", "need to check") that an agent could have tested before design.',
    "No two scenarios prove the same behaviour. A scenario whose WHEN and THEN only repeat another scenario's behaviour with different input fails this item.",
    "Every requirement serves the why the proposal states. A requirement or scenario added for later, for a hypothetical need, or as an extension point fails this item.",
    ...contractItems("the scenarios that new-scenarios.md lists"),
    "Every check that runs a device or appearance matrix, compares pixels or screenshots, or runs a full UI suite says `expensive: <why>` in its cost line in the `## Scenario checks` section of tasks.md.",
  ],
  amendment: [
    'Every scenario marked "Added", and every scenario marked "Changed" (its lines that start with "+" or a space), has a check command on its "Check:" line that could actually fail if the behaviour were wrong. A command such as `true`, or one that only builds or lints, does not prove a behaviour scenario.',
    "Each of those check commands can run without a human: nothing to look at, click or confirm by hand.",
    "Each of those scenarios states an outcome that can be observed, not an intention.",
    "Every added or changed scenario serves something proposal.md says will change. A scenario for behaviour the proposal does not mention fails this item.",
    "No added or changed scenario repeats the behaviour of an approved scenario (the approved specs) with a weaker check.",
    ...contractItems("the added or changed scenarios"),
  ],
  scope: [
    "Every changed file serves something the proposal says will change. Unrelated edits fail this item.",
    "Nothing the proposal promised is missing from the diff.",
  ],
};

/** A fixed checklist, so the gate cannot grow new requirements from one run to the next. */
export function buildGatePrompt(kind: GateKind, files: GateFile[]): string {
  const items = CHECKLISTS[kind].map((text, i) => `${i + 1}. ${text}`).join("\n");
  const body = files.map((f) => `=== ${f.path} ===\n${f.content}`).join("\n\n");
  return [
    `You are a gate check for the ${kind} of one change. Answer only the checklist below, each item yes or no.`,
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

export const GATE_CHECK_TIMEOUT_MS = 10 * 60 * 1000;

export async function runGateCheck(
  kind: GateKind,
  files: GateFile[],
  complete: (prompt: string, signal: AbortSignal) => Promise<string>,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<Verdict> {
  const timeoutMs = options.timeoutMs ?? GATE_CHECK_TIMEOUT_MS;
  const limit = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, limit]) : limit;
  const aborted = new Promise<undefined>((resolve) => {
    if (signal.aborted) resolve(undefined);
    else signal.addEventListener("abort", () => resolve(undefined), { once: true });
  });
  try {
    const reply = await Promise.race([complete(buildGatePrompt(kind, files), signal), aborted]);
    if (options.signal?.aborted) return unreadable("The independent check was stopped.");
    if (limit.aborted)
      return unreadable(
        `The independent check timed out after ${Math.round((timeoutMs / 60000) * 10) / 10} minutes.`,
      );
    return parseVerdict(reply ?? "");
  } catch (error) {
    return unreadable(
      `The gate check could not run: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
