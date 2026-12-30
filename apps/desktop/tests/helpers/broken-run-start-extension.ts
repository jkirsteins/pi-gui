import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** A project extension that makes pi fail to start a run while `flagFile` exists. */
export async function installBrokenRunStartExtension(
  workspacePath: string,
  flagFile: string,
): Promise<void> {
  const extension = join(workspacePath, ".pi", "extensions", "broken-run-start");
  await mkdir(extension, { recursive: true });
  await writeFile(
    join(extension, "index.ts"),
    `import { existsSync } from "node:fs";
export default function (pi) {
  pi.on("before_agent_start", (event) => {
    // Pi throws on this while it starts the run.
    if (existsSync(${JSON.stringify(flagFile)})) event.systemPromptOptions.selectedTools = undefined;
  });
}
`,
  );
}
