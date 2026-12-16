import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";
import { createValidateMermaidTool } from "../../electron/orchestration/orchestration-runtime";
import { checkCardMarkdown } from "../../electron/runtime/mermaid-check";

const repo = join(__dirname, "..", "..", "..", "..");
const jiti = createJiti(__filename);
let harness: typeof import("../../../../plugins/lifecycle/test/support/harness.ts").harness;
let goodPlan: typeof import("../../../../plugins/lifecycle/test/support/harness.ts").goodPlan;
let saveApprovedPlan: typeof import("../../../../plugins/lifecycle/src/amend.ts").saveApprovedPlan;
let planPath: typeof import("../../../../plugins/lifecycle/src/state.ts").planPath;
test.beforeAll(async () => {
  ({ harness, goodPlan } = await jiti.import<
    typeof import("../../../../plugins/lifecycle/test/support/harness.ts")
  >(join(repo, "plugins/lifecycle/test/support/harness.ts")));
  ({ saveApprovedPlan } = await jiti.import<
    typeof import("../../../../plugins/lifecycle/src/amend.ts")
  >(join(repo, "plugins/lifecycle/src/amend.ts")));
  ({ planPath } = await jiti.import<typeof import("../../../../plugins/lifecycle/src/state.ts")>(
    join(repo, "plugins/lifecycle/src/state.ts"),
  ));
});

const broken = [
  "sequenceDiagram",
  "  participant P as Phone",
  "  participant R as Relay",
  "  participant D as Desktop",
  "  P->>R: pair request",
  "  R->>D: forward",
  "  D-->>R: approve",
  "  alt first connection",
  "    R->>R: verify chain, app id, counter; remember key",
  "  else later connection",
  "    R->>R: check key",
  "  end",
].join("\n");
const fixed = broken.replace("counter; remember key", "counter, remember key");

function markdown(sequence: string, withOpen = true): string {
  return [
    "Two diagrams",
    "",
    "```mermaid",
    "flowchart TD",
    "  A[Start] --> B[Done]",
    "```",
    "",
    "```mermaid",
    sequence,
    "```",
    ...(withOpen ? ["", "```mermaid", "flowchart TD", "  A-->"] : []),
  ].join("\n");
}

async function run(text: string): Promise<string> {
  const tool = createValidateMermaidTool();
  const result = await tool.execute(
    "call-1",
    { markdown: text },
    undefined,
    undefined,
    undefined as never,
  );
  const first = result.content[0];
  return first && first.type === "text" ? first.text : "";
}

test("validate_mermaid reports the broken block and passes the fixed one", async () => {
  test.setTimeout(60_000);
  const report = await run(markdown(broken));
  expect(report).toContain("Mermaid block 2 (its fence starts on line 8)");
  expect(report).toContain(
    [
      "Parse error on line 9:",
      "...ounter; remember key  else later connec",
      "-----------------------^",
    ].join("\n"),
  );
  expect(report).not.toContain("Expecting");
  expect(report).not.toContain("Mermaid block 1");
  expect(report).not.toContain("Mermaid block 3");

  expect(await run(markdown(fixed))).toBe("Mermaid blocks checked: 2. All parse.");

  expect(await run("```mermaid\nflowchart TD\n  A-->")).toMatch(
    /^No closed mermaid block was found\./,
  );
});

test("card fields are checked as the card shows them and a field that leaves a block open is refused", async () => {
  test.setTimeout(120_000);
  const stateFile = ".pi-gui/bundled-plugins/lifecycle/state.json";
  const indented = "    ```mermaid\nflowchart TD\nA-->\n```";
  const openReason = "The flow changes:\n\n```mermaid\nflowchart TD\nA-->";
  const runs: {
    tool: string;
    state: Record<string, unknown>;
    params: Record<string, unknown>;
    plan?: boolean;
    contains: string[];
    excludes?: string[];
  }[] = [
    {
      tool: "ask_user",
      state: { stage: "build", taskName: "T" },
      params: { question: "Is this the flow?", options: ["Yes", "No"], context: indented },
      contains: ["In context:", "Mermaid block 1 (its fence starts on line 1) does not parse:"],
    },
    {
      tool: "set_stage",
      state: { stage: "discuss", taskName: "T", backlogOffer: "declined" },
      params: { stage: "design", task_name: "T", understanding: `\n${indented}` },
      contains: [
        "In understanding:",
        "Mermaid block 1 (its fence starts on line 2) does not parse:",
      ],
    },
    {
      tool: "amend_contract",
      state: { stage: "review", kind: "plan", taskName: "T" },
      params: { reason: openReason },
      plan: true,
      contains: ["In reason:", "The code fence that starts on line 3 is not closed."],
    },
    {
      tool: "set_stage",
      state: { stage: "build", taskName: "T" },
      params: { stage: "done", outcome: "closed", reason: openReason, summary: "```" },
      contains: [
        "In summary:",
        "The code fence that starts on line 1 is not closed.",
        "In reason:",
        "The code fence that starts on line 3 is not closed.",
      ],
    },
    {
      tool: "set_stage",
      state: { stage: "build", taskName: "T" },
      params: {
        stage: "done",
        outcome: "closed",
        reason: "Dropped.\n\n<!-- draft notes",
        summary: "```\n-->\n```mermaid\nflowchart TD\nA-->\n```",
      },
      contains: ["In reason:\nThe block that starts on line 3 is not closed"],
      excludes: ["In summary:"],
    },
  ];
  for (const run of runs) {
    const h = harness({
      state: run.state as never,
      checkMermaid: checkCardMarkdown,
      ...(run.plan ? { plan: goodPlan() } : {}),
    });
    if (run.plan) {
      saveApprovedPlan(h.root, goodPlan());
      writeFileSync(planPath(h.root), goodPlan().replace("Run the unit suite.", "Run it twice."));
    }
    const before = readFileSync(join(h.root, stateFile), "utf8");
    const reply = await h.call(run.tool, run.params);
    expect(reply.startsWith(`${run.tool} was refused`), reply).toBe(true);
    for (const text of run.contains) expect(reply).toContain(text);
    for (const text of run.excludes ?? []) expect(reply).not.toContain(text);
    expect(h.asked).toHaveLength(0);
    expect(h.selected).toHaveLength(0);
    expect(readFileSync(join(h.root, stateFile), "utf8")).toBe(before);
  }
  const quoted = harness({
    state: { stage: "build", taskName: "T" } as never,
    checkMermaid: checkCardMarkdown,
  });
  const quotedReply = await quoted.call("ask_user", {
    question: "Merge?",
    options: ["Yes", "No"],
    context: "> ```\n> npm test\n\nThen merge.",
  });
  expect(quoted.selected).toHaveLength(1);
  expect(quotedReply).not.toContain("was refused");
});
