import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * A project extension whose `input` hook holds "hold me" until `gateFile` exists, and ends pi's
 * process on "crash me", both before pi takes the message.
 */
export async function installSendGateExtension(
  workspacePath: string,
  gateFile: string,
): Promise<void> {
  const extension = join(workspacePath, ".pi", "extensions", "send-gate");
  await mkdir(extension, { recursive: true });
  await writeFile(
    join(extension, "index.ts"),
    `import { existsSync } from "node:fs";
export default function (pi) {
  pi.on("input", async (event) => {
    if (event.text === "crash me") process.kill(process.pid, "SIGKILL");
    if (event.text !== "hold me") return;
    while (!existsSync(${JSON.stringify(gateFile)})) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
}
`,
  );
}
