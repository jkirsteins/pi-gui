import { expect, test } from "@playwright/test";
import { createValidateMermaidTool } from "../../electron/orchestration/orchestration-runtime";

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
