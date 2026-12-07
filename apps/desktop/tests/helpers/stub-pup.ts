import { constants } from "node:fs";
import { access, chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

export interface StubPupSkill {
  readonly description: string;
}

export interface StubPup {
  /** `envOverrides` that put the stub pup first on PATH and turn on the app's pup step. */
  readonly env: Readonly<Record<string, string>>;
  /** What the next `pup skills install --dir <dir> --type skill` writes into `<dir>`. */
  setSkills(skills: Readonly<Record<string, StubPupSkill>>): Promise<void>;
  /** Makes the next install print `stderr` and exit with status 1, writing nothing. */
  setFailure(stderr: string): Promise<void>;
}

/**
 * An executable `pup` that stands in for Datadog's CLI, which carries the `dd-*` skills: for
 * `skills install --dir <dir> ...` it copies the skills the test set into `<dir>`, or fails with
 * the test's error text.
 */
export async function createStubPup(
  skills: Readonly<Record<string, StubPupSkill>> = {},
): Promise<StubPup> {
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-stub-pup-"));
  const binDir = join(dir, "bin");
  const skillsDir = join(dir, "skills");
  const failurePath = join(dir, "failure");
  await mkdir(binDir);
  await writeFile(
    join(binDir, "pup"),
    `#!/bin/sh
if [ "$1" != skills ] || [ "$2" != install ]; then
  echo "stub pup: unexpected arguments: $*" >&2
  exit 2
fi
target=""
while [ $# -gt 0 ]; do
  if [ "$1" = --dir ]; then target="$2"; fi
  shift
done
if [ -f '${failurePath}' ]; then
  cat '${failurePath}' >&2
  exit 1
fi
if [ -z "$target" ]; then
  echo "stub pup: no --dir" >&2
  exit 2
fi
mkdir -p "$target"
cp -R '${skillsDir}/.' "$target/"
echo "Installed skills"
`,
  );
  await chmod(join(binDir, "pup"), 0o755);
  const stub: StubPup = {
    env: {
      PATH: `${binDir}${delimiter}${await pathWithoutPup()}`,
      PI_APP_TEST_EXACT_PATH: "1",
      PI_APP_TEST_PUP: "1",
    },
    setSkills: async (next) => {
      await rm(failurePath, { force: true });
      await rm(skillsDir, { recursive: true, force: true });
      await mkdir(skillsDir);
      for (const [name, skill] of Object.entries(next)) {
        await mkdir(join(skillsDir, name));
        await writeFile(
          join(skillsDir, name, "SKILL.md"),
          `---\nname: ${name}\ndescription: ${skill.description}\n---\n\n# ${name}\n\nUse pup.\n`,
        );
      }
    },
    setFailure: (stderr) => writeFile(failurePath, `${stderr}\n`),
  };
  await stub.setSkills(skills);
  return stub;
}

/** The test's PATH without the directories that hold a real `pup`. */
export async function pathWithoutPup(): Promise<string> {
  const kept: string[] = [];
  for (const directory of (process.env.PATH ?? "").split(delimiter).filter(Boolean)) {
    try {
      await access(join(directory, "pup"), constants.X_OK);
    } catch {
      kept.push(directory);
    }
  }
  return kept.join(delimiter);
}
