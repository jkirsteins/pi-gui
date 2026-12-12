import { resolve } from "node:path";
import {
  buildApp,
  runWorkload,
  runWorkloadSpec,
  sampleMachineLoad,
  type WorkloadSize,
} from "./workload";

const USAGE =
  "Usage: perf:lag-workload [--runs <n>] [--size full|smoke] [--force] [--out <folder>] [--label <text>] [--extension <path>]...";

function parseArguments(argv: readonly string[]) {
  let runs: number | undefined;
  let size: WorkloadSize = "full";
  let force = false;
  let out: string | undefined;
  let label = "";
  const extensions: string[] = [];
  const args = argv.filter((argument) => argument !== "--");
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    const value = () => {
      const next = args[++index];
      if (next === undefined) throw new Error(`${argument} needs a value. ${USAGE}`);
      return next;
    };
    if (argument === "--force") force = true;
    else if (argument === "--runs") runs = Number(value());
    else if (argument === "--size") {
      const requested = value();
      if (requested !== "full" && requested !== "smoke")
        throw new Error(`Unknown size ${requested}. ${USAGE}`);
      size = requested;
    } else if (argument === "--out") out = value();
    else if (argument === "--label") label = value();
    else if (argument === "--extension")
      extensions.push(resolve(process.env.INIT_CWD ?? process.cwd(), value()));
    else throw new Error(`Unknown argument ${argument}. ${USAGE}`);
  }
  if (runs !== undefined && (!Number.isInteger(runs) || runs < 1))
    throw new Error(`--runs must be a positive whole number. ${USAGE}`);
  return {
    size,
    force,
    label,
    ...(extensions.length > 0 ? { extensions } : {}),
    ...(runs === undefined ? {} : { runs }),
    ...(out ? { out } : {}),
  };
}

async function main(): Promise<void> {
  const options = parseArguments(process.argv.slice(2));
  const result = await runWorkload({
    ...options,
    sampleLoad: sampleMachineLoad,
    build: buildApp,
    runOnce: runWorkloadSpec,
  });
  (result.exitCode === 0 ? process.stdout : process.stderr).write(`${result.message}\n`);
  process.exitCode = result.exitCode;
}

main().catch((error: unknown) => {
  process.stderr.write(
    `perf:lag-workload: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
