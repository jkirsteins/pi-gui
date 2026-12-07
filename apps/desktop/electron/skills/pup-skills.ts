import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdir, rm } from "node:fs/promises";
import { delimiter, join } from "node:path";
import type { PupSkillsStatus } from "../../contracts/ipc";

export interface InstallPupSkillsOptions {
  /** The app-owned folder pup writes the skills into; emptied first. */
  readonly dir: string;
  /** The environment threads get; `pup` is looked up on its PATH. */
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly platform?: NodeJS.Platform;
  /** pup writes the skills in well under a second; this only stops a stuck one. */
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * The Datadog `dd-*` skills come from the installed `pup`, which carries them in its binary, so
 * they always match that pup. The folder is emptied first, so a missing or failing pup leaves no
 * skills from an earlier start behind. In test mode this is skipped (status `ok`, folder empty)
 * unless the test sets `PI_APP_TEST_PUP=1`.
 */
export async function installPupSkills(options: InstallPupSkillsOptions): Promise<PupSkillsStatus> {
  await rm(options.dir, { recursive: true, force: true });
  await mkdir(options.dir, { recursive: true });
  if (options.env.PI_APP_TEST_MODE && options.env.PI_APP_TEST_PUP !== "1") {
    return { state: "ok" };
  }
  const pup = await findOnPath("pup", options.env, options.platform ?? process.platform);
  if (!pup) return { state: "missing" };
  const failure = await new Promise<string | undefined>((resolve) => {
    execFile(
      pup,
      ["skills", "install", "--dir", options.dir, "--type", "skill", "--yes"],
      {
        env: { ...options.env },
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        windowsHide: true,
      },
      (error, _stdout, stderr) => {
        if (!error) {
          resolve(undefined);
          return;
        }
        const text = String(stderr).trim();
        resolve(text || (error.killed ? "pup did not finish in time" : error.message));
      },
    );
  });
  if (failure === undefined) return { state: "ok" };
  // Whatever a failed install wrote is not used.
  await rm(options.dir, { recursive: true, force: true });
  await mkdir(options.dir, { recursive: true });
  return { state: "failed", error: failure };
}

async function findOnPath(
  command: string,
  env: Readonly<Record<string, string | undefined>>,
  platform: NodeJS.Platform,
): Promise<string | undefined> {
  const path = env.PATH ?? env.Path ?? "";
  const extensions =
    platform === "win32" ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean) : [""];
  for (const directory of path.split(delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const candidate = join(directory, `${command}${extension}`);
      try {
        await access(candidate, platform === "win32" ? constants.F_OK : constants.X_OK);
        return candidate;
      } catch {
        // Not here.
      }
    }
  }
  return undefined;
}
