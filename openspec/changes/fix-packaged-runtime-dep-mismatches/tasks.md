# Tasks

Read `design.md` first. It gives the root cause, the decision and the spike results. This change touches build tooling only. It changes no app source and no test. Do not edit `apps/desktop/scripts/assert-packaged-runtime-deps.mjs`.

Run every command from the worktree root. Commit and push after each group whose scenario passes.

## 1. Local setup

- [x] 1.1 Run `pnpm install --frozen-lockfile`. If `node_modules/electron/path.txt` does not exist, create it with `printf %s 'Electron.app/Contents/MacOS/Electron' > node_modules/electron/path.txt` (see design.md, "Risks and notes"). Verify: `node -e "require('electron')"` prints nothing and exits 0.
- [x] 1.2 Save the desktop app's production package set before any change: `pnpm --dir apps/desktop list --prod --json --depth Infinity --silent > /tmp/pi-gui-prod-before.json`. Verify the file is not empty.

## 2. Upgrade electron-builder and drop the workarounds

- [x] 2.1 In `apps/desktop/package.json`, change `"electron-builder": "26.8.1"` to `"electron-builder": "26.18.1"`. Change nothing else in that file.
- [x] 2.2 In `pnpm-workspace.yaml`, delete the line `app-builder-lib@26.8.1: patches/app-builder-lib@26.8.1.patch`. Keep the `patchedDependencies:` key and its `pi-claude-bridge@0.13.2` line. Delete the file `patches/app-builder-lib@26.8.1.patch` with `git rm`.
- [x] 2.3 Run `pnpm install` (without `--frozen-lockfile`) to update `pnpm-lock.yaml`. Verify `node -p "require('./node_modules/app-builder-lib/package.json').version"` prints `26.18.1`.
- [x] 2.4 Verify the production package set did not change. Run `pnpm --dir apps/desktop list --prod --json --depth Infinity --silent > /tmp/pi-gui-prod-after.json`, then `node -e 'const fs=require("fs");const ids=f=>{const s=new Set();(function w(n){for(const [k,v] of Object.entries({...(n.dependencies||{}),...(n.optionalDependencies||{})})){const id=k+"@"+v.version;if(s.has(id))continue;s.add(id);w(v)}})(JSON.parse(fs.readFileSync(f))[0]);return [...s].sort().join("\n")};if(ids("/tmp/pi-gui-prod-before.json")!==ids("/tmp/pi-gui-prod-after.json")){console.error("production packages changed");process.exit(1)}'`. It must exit 0.
- [x] 2.5 In `apps/desktop/electron-builder.yml`, under `files:`, delete the four `from:`/`to:`/`filter:` entries and their comment lines: the `proper-lockfile/node_modules/retry` copy, the `@modelcontextprotocol/sdk/node_modules` copy, the `ajv-formats/node_modules` copy and the `credential-provider-sso/node_modules/@aws-sdk/token-providers` copy. The `files:` list then holds only `out/**/*`, `package.json`, the comment about the Claude bridge native binary and `"!**/node_modules/@anthropic-ai/claude-agent-sdk-*/**"`. Verify: `pnpm verify:release-config` exits 0.
- [x] 2.6 Run the scenario "A freshly packaged macOS app passes the dependency check" with its "Verified by" command. It must exit 0. If it fails, read `/tmp/pi-gui-package-dir.log`. Commit and push.

## 3. Integration check

- [ ] 3.1 Run the scenario "The packaged app starts a thread and loads the Claude bridge" with its "Verified by" command. It must exit 0. Commit and push if anything changed.
