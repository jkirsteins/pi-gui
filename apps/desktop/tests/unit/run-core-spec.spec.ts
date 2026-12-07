import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

test("run-core-spec passes a grep with an apostrophe and spaces as one argument", async () => {
  const grep = "a worker's finished run sends nothing";
  const script = pathToFileURL(join(__dirname, "..", "..", "scripts", "run-core-spec.mjs")).href;
  const { playwrightInvocation } = (await import(script)) as {
    playwrightInvocation: (
      argv: string[],
      env: Record<string, string>,
    ) => { command: string; args: string[]; options: { shell?: unknown } };
  };
  const { command, args, options } = playwrightInvocation(["some.spec.ts", "--grep", grep], {});
  expect(options.shell).toBeUndefined();
  expect(args.slice(-3)).toEqual(["some.spec.ts", "--grep", grep]);
  // Run the real argument array through a child process the same way the script does.
  const echoed = spawnSync(
    command,
    ["-e", "process.stdout.write(JSON.stringify(process.argv.slice(1)))", "--", ...args.slice(-2)],
    { encoding: "utf8" },
  );
  expect(JSON.parse(echoed.stdout)).toEqual(["--grep", grep]);
});
