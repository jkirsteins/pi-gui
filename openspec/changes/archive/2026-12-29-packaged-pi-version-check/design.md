# Design

## Context

`verify:packaged-runtime-deps` extracts `app.asar` from the packaged app and runs a list of checks on it. One check compares the packaged pi version with a number written in the script. The number is 1.8.0. The app depends on `^1.12.0`, and the lockfile resolves that to 1.12.0.

## Decision: read the expected version from the lockfile

The script reads `importers["apps/desktop"].dependencies["@earendil-works/pi-coding-agent"].version` from `pnpm-lock.yaml`. pnpm adds peer dependencies in parentheses after the version, so the script keeps only the part before the first `(`. The `yaml` package that parses the file is already a dependency of the desktop app.

The two sides of the comparison are separate. The expected version comes from the lockfile in the repository. The actual version comes from `package.json` inside the extracted app.

Other sources:

| Source | Why not |
| --- | --- |
| The range in `apps/desktop/package.json` | `^1.12.0` also accepts 1.13.0, so a wrong version could pass. |
| pi in the installed `node_modules` | The package is made from that folder. An old install gives the same wrong version on both sides, and the check passes. |
| The number in the script | The next pi upgrade breaks it again. |

## How the wrong version is checked

The test runs the real script, not a copy of its logic. It makes a temporary repository layout with:

- a copy of the script and links to the installed `node_modules`
- its own `pnpm-lock.yaml`, which gives pi 98.7.6
- a stand-in macOS app, where every package is only a `package.json`, and pi is 98.7.5

Neither version is real, so a number written in the script or the installed version cannot satisfy the test. The test takes about 2 seconds and needs no package build. It sets the platform to `darwin` itself, so the script looks for the macOS app on any machine. This matters because `pnpm check` also runs on Ubuntu in CI. The test was run on macOS and in a Linux container, and it passed on both (see Evidence).

## Evidence

The runs in the first two tables were on macOS arm64, in a clone of this branch in the task's scratch folder.

| Run | Result |
| --- | --- |
| `package:dir`, unchanged code | exit 0, no "dependency not found on disk" warning |
| `verify:packaged-runtime-deps` on that package, unchanged script | exit 1: `Packaged app has @earendil-works/pi-coding-agent 1.12.0; expected 1.8.0.` |
| The same package, with this fix | exit 0. Every later check in the script passes, so none needs a fix. |

The new test, against variants of the script:

| Script | Test command |
| --- | --- |
| This fix | exit 0 |
| This fix, with `PI_APP_PACKAGE_PLATFORM` and `PI_APP_TEST_RELEASE_DIR` set to wrong values by the caller | exit 0 |
| Unchanged, 1.8.0 | exit 1 |
| Number changed to 1.12.0 | exit 1 |
| Expected version read from the installed `node_modules` | exit 1 |
| Version check removed | exit 1 |
| Packaged version compared with itself | exit 1 |

The new test on Linux, so that it keeps `pnpm check` green in CI. The container was `node:22-bookworm` (Debian 12, arm64, Node 22.24.0) with pnpm 10.25.0. The source of the clone went in through a tar stream, with no mount: `docker run --rm -i node:22-bookworm bash -c "$(cat in.sh)" < src.tar`. Inside the container, `in.sh` installed the system libraries that Electron needs, ran `pnpm install --frozen-lockfile`, and ran the commands below.

| Command in the container | Result |
| --- | --- |
| `node --test --test-reporter=tap apps/desktop/scripts/assert-packaged-runtime-deps.test.mjs`, with this fix | exit 0, 1 pass, 0 fail, 0 skipped |
| The "Verified by" command of the new scenario, with this fix | exit 0 |
| The same command, with the unchanged script | exit 1: `Packaged app has @earendil-works/pi-coding-agent 98.7.5; expected 1.8.0.` |

The first container run stopped in `pnpm install`, before the test. The plain image has no `libnspr4.so`, so the repository's own Electron start check failed. The test itself does not start Electron.

## Review bar

The checks prove:

- A Mac package built from this branch passes the whole dependency check.
- The script fails and names both versions when the packaged pi version differs from the lockfile. The expected version follows the lockfile.

The checks leave out, as accepted risks:

- Linux and Windows packages. pi-gui becomes Mac only (TASK-544).
- A lockfile that is missing, or that pnpm writes in another format. The script then stops with an error and does not pass.
- The versions of packages other than pi, beyond what the script checks today (TASK-291).
