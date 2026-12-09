import { writeFile } from "node:fs/promises";
import { renderLagReport } from "../../electron/diagnostics/lag-report";
import { defaultRecordingDir, loadRuns, newestRecording } from "./load-runs";

const USAGE =
  "Usage: lag-report <recording or workload folder>... [--out <file>] | --latest [--dir <folder>] [--out <file>]";

interface Options {
  readonly inputs: string[];
  readonly out?: string;
  readonly latest: boolean;
  readonly dir?: string;
}

function parseArguments(argv: readonly string[]): Options {
  const inputs: string[] = [];
  let out: string | undefined;
  let dir: string | undefined;
  let latest = false;
  const args = argv.filter((argument) => argument !== "--");
  for (let index = 0; index < args.length; index++) {
    const argument = args[index] ?? "";
    if (argument === "--latest") latest = true;
    else if (argument === "--out" || argument === "--dir") {
      const value = args[++index];
      if (!value) throw new Error(`${argument} needs a value. ${USAGE}`);
      if (argument === "--out") out = value;
      else dir = value;
    } else if (argument.startsWith("--")) throw new Error(`Unknown option ${argument}. ${USAGE}`);
    else inputs.push(argument);
  }
  if (!latest && inputs.length === 0) throw new Error(USAGE);
  return { inputs, latest, ...(out ? { out } : {}), ...(dir ? { dir } : {}) };
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2));
  const inputs = options.latest
    ? [await newestRecording(options.dir ?? defaultRecordingDir())]
    : options.inputs;
  const report = renderLagReport(await loadRuns(inputs));
  if (options.out) await writeFile(options.out, report);
  else process.stdout.write(report);
}

main().catch((error: unknown) => {
  process.stderr.write(`lag-report: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
