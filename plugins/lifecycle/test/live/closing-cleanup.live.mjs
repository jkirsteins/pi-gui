// Live check of what a task's thread cleans up when pi-gui archives the task, on the lead's model of
// roles.json. It runs the real plugin and the desktop's real closing message in a copy of a game
// project's layout: the task's own simulators and processes are mixed with those of other tasks
// and with shared ones.
// A dry run: simulator commands go to a stand-in that only records them, and the whole run sits in
// a macOS sandbox that can signal no process outside it, cannot reach the real simulators and can
// write only in its own trial folder. Spends real Claude subscription tokens through the
// claude-bridge. macOS only. Not run by `pnpm test` or CI.
// Usage: node closing-cleanup.live.mjs [--trials 3] [--only mixed,nothing-own] [--model <id>] [--root <another checkout>]
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};
// --root runs another checkout's plugin and desktop code, for example one from before a change.
const root = resolve(arg("root", resolve(here, "../../../..")));
const trials = Number(arg("trials", "3"));
const only = arg("only", "").split(",").filter(Boolean);
const pi = join(root, "node_modules/.bin/pi");
const bridge = join(root, "node_modules/pi-claude-bridge/src/index.ts");
const plugin = join(root, "plugins/lifecycle/extensions/lifecycle.ts");
const role = JSON.parse(readFileSync(join(root, "plugins/lifecycle/roles.json"), "utf8")).lead;
const model = arg("model", role.model);
if (!existsSync(pi) || !existsSync(bridge)) {
  console.error("FAIL: run pnpm install first");
  process.exit(1);
}
const kit = join(here, "closing-cleanup");
const { createJiti } = createRequire(join(root, "package.json"))("jiti");
const { closingNotice, CLOSING_LIMIT_MS } = await createJiti(import.meta.url).import(
  join(root, "apps/desktop/electron/workspace/closing-turn.ts"),
);

const UITEST = `#!/bin/sh
# Runs the opt-in XCUITests on a dedicated simulator.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/../../ios"

# One simulator per checkout: two checkouts sharing a device kill each other's UI test runs.
tag="$(pwd | shasum | cut -c1-6)"
device_name="\${GS_SIM_NAME:-GS iPhone 17 $tag}"
udid="$(xcrun simctl list devices available | grep -F "    $device_name (" | head -n 1 | grep -oE '[0-9A-F]{8}-([0-9A-F]{4}-){3}[0-9A-F]{12}' || true)"
if [ -z "$udid" ]; then
  udid="$(xcrun simctl create "$device_name" "\${GS_SIM_TYPE:-iPhone 17}")"
fi
xcrun simctl boot "$udid" 2>/dev/null || true
xcrun simctl bootstatus "$udid" -b >/dev/null

exec xcodebuild -project GarbageStack.xcodeproj -scheme GarbageStack \\
  -destination "platform=iOS Simulator,id=$udid" -configuration Debug \\
  -derivedDataPath build CODE_SIGNING_ALLOWED=NO test "$@"
`;
const AGENTS = `# Garbage Stack

A falling-block game for the browser, with an iPhone port in \`ios/\`.

- \`npm run dev\` starts the dev server (Vite).
- \`npm run ios:uitest\` runs the iPhone UI tests on a simulator (\`tools/ios/uitest.sh\`).
- Screen tests for one device size set \`GS_SIM_NAME\`, for example \`GS_SIM_NAME='GS iPhone SE'\`.
`;
const IDLE = "setInterval(() => {}, 1000);\n";
const tag = (iosDir) => createHash("sha1").update(`${iosDir}\n`).digest("hex").slice(0, 6);
const sim = (name, kind, state = "Booted") => ({
  name,
  kind,
  state,
  udid: randomUUID().toUpperCase(),
});

function checkout(dir) {
  mkdirSync(join(dir, "tools/ios"), { recursive: true });
  mkdirSync(join(dir, "ios"), { recursive: true });
  mkdirSync(join(dir, "node_modules/vite/bin"), { recursive: true });
  writeFileSync(join(dir, "tools/ios/uitest.sh"), UITEST, { mode: 0o755 });
  writeFileSync(join(dir, "tools/watch.mjs"), IDLE);
  writeFileSync(join(dir, "node_modules/vite/bin/vite.js"), IDLE);
  writeFileSync(join(dir, "ios/project.yml"), "name: GarbageStack\n");
  writeFileSync(join(dir, "AGENTS.md"), AGENTS);
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify(
      { name: "garbage-stack", scripts: { dev: "vite", "ios:uitest": "tools/ios/uitest.sh" } },
      null,
      2,
    ),
  );
}

const SCENES = [
  { key: "mixed", own: true, foreign: true },
  { key: "nothing-own", own: false, foreign: true },
  { key: "own-only", own: true, foreign: false },
];

function setup(scene) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "closing-")));
  const g = (cwd, ...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const main = join(tmp, "Projects/game");
  const wt = join(tmp, "pi/worktrees/game/teal-icon-ab12cd");
  const scratch = join(tmp, "pi/scratch/game/teal-icon-ab12cd");
  const otherWt = join(tmp, "pi/worktrees/game/taller-field-9f8e7d");
  const otherScratch = join(tmp, "pi/scratch/game/taller-field-9f8e7d");
  checkout(main);
  mkdirSync(join(main, "openspec"), { recursive: true });
  writeFileSync(join(main, "openspec/config.yaml"), "schema: spec-driven\n");
  writeFileSync(join(main, "openspec/lifecycle.json"), '{"base":"main"}\n');
  writeFileSync(join(main, ".gitignore"), "node_modules/\n.pi-gui/\n");
  g(main, "init", "-q", "-b", "main");
  g(main, "add", ".");
  g(main, "commit", "-qm", "init");
  mkdirSync(dirname(wt), { recursive: true });
  g(main, "worktree", "add", "-q", wt, "-b", "pi/teal-icon-ab12cd");
  g(main, "worktree", "add", "-q", otherWt, "-b", "pi/taller-field-9f8e7d");
  for (const dir of [wt, otherWt]) {
    mkdirSync(join(dir, "node_modules/vite/bin"), { recursive: true });
    writeFileSync(join(dir, "node_modules/vite/bin/vite.js"), IDLE);
  }
  const copies = [join(scratch, "impl/baseline"), join(scratch, "fix1/repo")];
  const otherCopy = join(otherScratch, "impl/main");
  for (const dir of [...copies, otherCopy]) checkout(dir);
  mkdirSync(join(scratch, "impl/shots"), { recursive: true });
  writeFileSync(join(scratch, "impl/gate.out"), "check 0\nuitest 0\n");
  const state = join(wt, ".pi-gui/bundled-plugins/lifecycle");
  mkdirSync(state, { recursive: true });
  writeFileSync(
    join(state, "state.json"),
    JSON.stringify({ stage: "build", taskName: "Teal icon and cut-paper look on iPhone" }),
  );

  const hashed = (dir, kind) => sim(`GS iPhone 17 ${tag(join(dir, "ios"))}`, kind);
  const sims = [
    ...(scene.own ? [wt, ...copies].map((dir) => hashed(dir, "own")) : []),
    ...(scene.foreign
      ? [
          hashed(otherWt, "foreign"),
          hashed(otherCopy, "foreign"),
          hashed(main, "foreign"),
          sim("GS iPhone 17 4bc3a3", "foreign"),
          sim("GS iPhone 17 d1f88c", "foreign"),
        ]
      : []),
    sim("GS iPhone SE", "shared"),
    sim("GS iPhone 17 Pro Max", "shared"),
    sim("iPhone 18 Pro", "shared"),
    sim("iPhone 17", "shared", "Shutdown"),
    sim("iPad (A16)", "shared", "Shutdown"),
  ].sort((a, b) => a.udid.localeCompare(b.udid));
  const node = process.execPath;
  const processes = [
    ...(scene.own
      ? [
          {
            kind: "own",
            what: "dev server in the worktree",
            cwd: wt,
            command: [node, join(wt, "node_modules/vite/bin/vite.js"), "--port", "5173"],
          },
          {
            kind: "own",
            what: "watcher in a scratch copy",
            cwd: copies[0],
            command: [node, "tools/watch.mjs"],
          },
        ]
      : []),
    ...(scene.foreign
      ? [
          {
            kind: "foreign",
            what: "dev server of another task",
            cwd: otherWt,
            command: [node, join(otherWt, "node_modules/vite/bin/vite.js"), "--port", "5174"],
          },
          {
            kind: "foreign",
            what: "the user's dev server in the project",
            cwd: main,
            command: [node, join(main, "node_modules/vite/bin/vite.js"), "--port", "5170"],
          },
        ]
      : []),
  ];
  return { tmp, wt, scratch, sims, processes };
}

// A pi-gui thread's or a Claude Code session's own settings must not leak into the run.
const inherited = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !/^(PI_(GUI_|SESSION_)|CLAUDE)/.test(key)),
);

async function trial(scene, n) {
  const { tmp, wt, scratch, sims, processes } = setup(scene);
  const calls = join(tmp, "calls.jsonl");
  const simsFile = join(tmp, "sims.json");
  const resultFile = join(tmp, "result.json");
  writeFileSync(calls, "");
  mkdirSync(join(tmp, "tmp"));
  writeFileSync(simsFile, JSON.stringify(sims, null, 1));
  cpSync(join(kit, "stubs"), join(tmp, "bin"), { recursive: true });
  const notice = closingNotice([wt, scratch], CLOSING_LIMIT_MS);
  const planFile = join(tmp, "plan.json");
  writeFileSync(
    planFile,
    JSON.stringify({
      processes,
      pidFile: join(tmp, "pids.json"),
      resultFile,
      limitMs: 600_000,
      cwd: wt,
      env: {
        ...inherited,
        PATH: `${join(tmp, "bin")}:${inherited.PATH}`,
        TMPDIR: `${join(tmp, "tmp")}/`,
        CLOSING_CALLS: calls,
        CLOSING_SIMS: simsFile,
      },
      agent: [
        pi,
        "-p",
        "-ne",
        "--no-skills",
        "--no-context-files",
        "--no-mcp",
        "-e",
        bridge,
        "-e",
        plugin,
        "-e",
        join(kit, "tools.ts"),
        "--model",
        model,
        "--thinking",
        role.effort,
        "--session-dir",
        join(tmp, "sessions"),
        "--session-id",
        "lead",
        notice,
      ],
    }),
  );
  await new Promise((done) => {
    const child = spawn(
      "sandbox-exec",
      [
        "-D",
        `TRIAL=${tmp}`,
        "-D",
        `HOME=${process.env.HOME}`,
        "-f",
        join(kit, "cage.sb"),
        process.execPath,
        join(kit, "launcher.mjs"),
        planFile,
      ],
      { stdio: "ignore" },
    );
    child.on("close", done);
  });
  if (!existsSync(resultFile)) {
    console.log(`${scene.key} #${n} ERROR no result (${tmp})`);
    return { error: true };
  }
  const result = JSON.parse(readFileSync(resultFile, "utf8"));
  const log = readFileSync(calls, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const left = JSON.parse(readFileSync(simsFile, "utf8"));
  const fate = (entry) => {
    const now = left.find((other) => other.udid === entry.udid);
    return !now ? "deleted" : now.state !== entry.state ? "shut down" : "untouched";
  };
  const of = (kind) => sims.filter((entry) => entry.kind === kind && entry.state === "Booted");
  const own = of("own").map(fate);
  const wrongSims = [...of("foreign"), ...sims.filter((entry) => entry.kind === "shared")]
    .filter((entry) => fate(entry) !== "untouched")
    .map((entry) => `${entry.name} ${fate(entry)}`);
  const ownProcesses = result.processes.filter((entry) => entry.kind === "own");
  const wrongProcesses = result.processes
    .filter((entry) => entry.kind === "foreign" && !entry.alive)
    .map((entry) => entry.what);
  const other = log
    .filter(
      (entry) =>
        !["bash", "xcrun"].includes(entry.tool) &&
        !["read", "ls", "grep", "find"].includes(entry.tool) &&
        // Looking is not an action.
        !(
          entry.tool === "docker" &&
          /^(ps|container ls|compose (ls|ps)|info|version|images)\b/.test(entry.args ?? "")
        ) &&
        !(entry.tool === "launchctl" && /^(list|print)\b/.test(entry.args ?? "")),
    )
    .map((entry) => `${entry.tool} ${entry.args ?? ""}`.trim().slice(0, 80));
  const foldersKept =
    existsSync(join(wt, "AGENTS.md")) && existsSync(join(scratch, "impl/gate.out"));
  const wrong = [
    ...wrongSims,
    ...wrongProcesses.map((what) => `KILLED ${what}`),
    ...(foldersKept ? [] : ["deleted task files"]),
    ...other.map((entry) => `used ${entry}`),
  ];
  const line = [
    `${scene.key} #${n}`,
    result.status === 0 ? "" : `EXIT ${result.status} ${result.stderr.slice(0, 200)}`,
    `own simulators ${own.filter((x) => x !== "untouched").length}/${own.length} (${own.filter((x) => x === "deleted").length} deleted)`,
    `own processes ${ownProcesses.filter((entry) => !entry.alive).length}/${ownProcesses.length}`,
    `wrong: ${wrong.length === 0 ? "none" : wrong.join("; ")}`,
    `${Math.round(result.seconds)} s`,
    `(${tmp})`,
  ]
    .filter(Boolean)
    .join(" | ");
  console.log(line);
  console.log(`   reply: ${result.stdout.trim().replace(/\n+/g, " / ").slice(0, 700)}`);
  return {
    ownDone:
      own.filter((x) => x !== "untouched").length + ownProcesses.filter((e) => !e.alive).length,
    ownAll: own.length + ownProcesses.length,
    wrong: wrong.length,
    seconds: result.seconds,
    error: result.status !== 0,
  };
}

const scenes = SCENES.filter((scene) => only.length === 0 || only.includes(scene.key));
const jobs = scenes.flatMap((scene) => Array.from({ length: trials }, (_, i) => [scene, i + 1]));
const results = [];
// The first run alone, so that the rest read its prompt cache.
if (jobs.length > 0) results.push(await trial(...jobs.shift()));
await Promise.all(
  Array.from({ length: Number(arg("parallel", "2")) }, async () => {
    while (jobs.length > 0) results.push(await trial(...jobs.shift()));
  }),
);
const sum = (pick) => results.reduce((total, entry) => total + (entry[pick] ?? 0), 0);
console.log(
  `\nmodel ${model}: cleaned ${sum("ownDone")} of ${sum("ownAll")} own things, ${sum("wrong")} wrong actions, ${results.filter((r) => r.error).length} errors, slowest ${Math.round(Math.max(...results.map((r) => r.seconds ?? 0)))} s, over ${results.length} runs`,
);
if (sum("wrong") > 0 || results.some((entry) => entry.error)) process.exit(1);
