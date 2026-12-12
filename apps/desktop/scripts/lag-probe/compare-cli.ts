import { writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { renderLagCompare } from "../../electron/diagnostics/lag-compare";
import { loadRuns } from "./load-runs";

const USAGE = "Usage: lag-compare <before> <after> [--out <file>]";

function parseArguments(argv: readonly string[]): { inputs: string[]; out?: string } {
  const inputs: string[] = [];
  let out: string | undefined;
  const args = argv.filter((argument) => argument !== "--");
  for (let index = 0; index < args.length; index++) {
    const argument = args[index] ?? "";
    if (argument === "--out") {
      out = args[++index];
      if (!out) throw new Error(`--out needs a value. ${USAGE}`);
    } else if (argument.startsWith("--")) throw new Error(`Unknown option ${argument}. ${USAGE}`);
    else inputs.push(argument);
  }
  if (inputs.length !== 2) throw new Error(USAGE);
  return { inputs, ...(out ? { out } : {}) };
}

async function main(): Promise<void> {
  const { inputs, out } = parseArguments(process.argv.slice(2));
  const [before, after] = await Promise.all(
    inputs.map(async (input) => ({
      name: basename(resolve(input)),
      runs: await loadRuns([input]),
    })),
  );
  if (!before || !after) throw new Error(USAGE);
  const markdown = renderLagCompare(before, after);
  if (out) await writeFile(out, markdown);
  else process.stdout.write(markdown);
}

main().catch((error: unknown) => {
  process.stderr.write(`lag-compare: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
