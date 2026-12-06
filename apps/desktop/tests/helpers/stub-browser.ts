import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

export type StubBrowserMode = "approve" | "never";

export interface StubBrowser {
  /** `envOverrides` that put the stub first on PATH and keep the app from adding other directories. */
  readonly env: Readonly<Record<string, string>>;
  setMode(mode: StubBrowserMode): Promise<void>;
  /** The URLs the app asked the platform launcher to open, in order. */
  openedUrls(): Promise<readonly string[]>;
}

/**
 * Executable `open` and `xdg-open` scripts that stand in for the platform's URL launcher, which
 * pi's CLI runs from PATH. In "approve" mode they fetch the URL and follow the redirect to the
 * loopback callback, as a browser would after the person approves access; in "never" mode they
 * only record the URL.
 */
export async function createStubBrowser(initialMode: StubBrowserMode): Promise<StubBrowser> {
  const dir = await mkdtemp(join(tmpdir(), "pi-gui-stub-browser-"));
  const binDir = join(dir, "bin");
  await mkdir(binDir);
  const modePath = join(dir, "mode");
  const urlsPath = join(dir, "opened-urls.txt");
  await writeFile(urlsPath, "");
  const script = `#!/bin/sh
printf '%s\\n' "$1" >> '${urlsPath}'
if [ "$(cat '${modePath}')" = approve ]; then
  curl -s -L -o /dev/null "$1"
fi
`;
  for (const name of ["open", "xdg-open"]) {
    await writeFile(join(binDir, name), script);
    await chmod(join(binDir, name), 0o755);
  }
  const stub: StubBrowser = {
    env: {
      PATH: `${binDir}${delimiter}${process.env.PATH ?? ""}`,
      PI_APP_TEST_EXACT_PATH: "1",
    },
    setMode: (mode) => writeFile(modePath, mode),
    openedUrls: async () => (await readFile(urlsPath, "utf8")).split("\n").filter(Boolean),
  };
  await stub.setMode(initialMode);
  return stub;
}
