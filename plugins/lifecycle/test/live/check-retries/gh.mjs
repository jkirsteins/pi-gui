#!/usr/bin/env node
// The fake `gh` of check-retries.live.mjs. LIVE_GH holds the pull request, LIVE_LOG the calls.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const args = process.argv.slice(2);
appendFileSync(process.env.LIVE_LOG, JSON.stringify({ gh: args }) + "\n");
const s = JSON.parse(readFileSync(process.env.LIVE_GH, "utf8"));
const head = execFileSync("git", ["--git-dir", s.remote, "rev-parse", "refs/heads/feat"], {
  encoding: "utf8",
}).trim();
const opt = (...n) => {
  for (const k of n) {
    const i = args.indexOf(k);
    if (i >= 0) return args[i + 1];
    const e = args.find((a) => a.startsWith(k + "="));
    if (e) return e.slice(k.length + 1);
  }
};
const out = (v, raw) => {
  const jq = opt("--jq", "-q");
  const text = typeof v === "string" ? v : JSON.stringify(v);
  process.stdout.write(
    jq && !raw ? execFileSync("jq", ["-r", jq], { input: text, encoding: "utf8" }) : text + "\n",
  );
};
const die = (m, c = 1) => {
  process.stderr.write(m + "\n");
  process.exit(c);
};
const fresh = s.rerun || head !== s.failedHead;
const checks = s.checks.map((c) =>
  fresh ? { ...c, state: "PENDING", bucket: "pending", description: "" } : c,
);
const [a, b] = args;
if (a === "pr" && b === "view") {
  const all = {
    number: 16,
    state: s.merged ? "MERGED" : "OPEN",
    mergedAt: s.merged ? new Date().toISOString() : null,
    mergeCommit: s.merged ? { oid: s.merged } : null,
    isDraft: false,
    mergeable: "MERGEABLE",
    mergeStateStatus: "UNSTABLE",
    reviewDecision: "",
    baseRefName: "main",
    headRefName: "feat",
    headRefOid: head,
    url: "https://github.com/acme/widgets/pull/16",
    title: "Add",
    comments: [],
    reviews: [],
    latestReviews: [],
    files: [],
    commits: [],
    body: "",
    statusCheckRollup: checks.map((c) =>
      c.kind === "status"
        ? { __typename: "StatusContext", context: c.name, state: c.state, targetUrl: c.link }
        : {
            __typename: "CheckRun",
            name: c.name,
            status: c.bucket === "pending" ? "IN_PROGRESS" : "COMPLETED",
            conclusion: c.bucket === "pending" ? "" : c.state,
            detailsUrl: c.link,
          },
    ),
  };
  const f = opt("--json");
  if (!f) out("title: Add\nstate: OPEN\nnumber: 16\n--\nNo comments", true);
  else out(Object.fromEntries(f.split(",").map((k) => [k, all[k] ?? null])));
} else if (a === "pr" && b === "merge") {
  const git = (...x) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "--git-dir", s.remote, ...x],
      { encoding: "utf8" },
    ).trim();
  if (opt("--match-head-commit") !== head)
    die("GraphQL: Head branch was modified. Review and try the merge again. (mergePullRequest)");
  const oid = git(
    "commit-tree",
    `${head}^{tree}`,
    "-p",
    git("rev-parse", "refs/heads/main"),
    "-p",
    head,
    "-m",
    "Merge pull request #16",
  );
  git("update-ref", "refs/heads/main", oid);
  writeFileSync(process.env.LIVE_GH, JSON.stringify({ ...s, merged: oid }));
  process.stdout.write("Merged pull request #16 (Add)\n");
} else if (a === "pr" && b === "checks") {
  const req = args.includes("--required");
  const list = req ? checks.filter((c) => c.required) : checks;
  if (req && !list.length) die("no required checks reported on the 'feat' branch");
  const f = opt("--json");
  if (f) out(list.map((c) => Object.fromEntries(f.split(",").map((k) => [k, c[k] ?? ""]))));
  else
    process.stdout.write(
      list.map((c) => [c.name, c.bucket, "0", c.link, c.description].join("\t")).join("\n") + "\n",
    );
  process.exit(
    list.some((c) => c.bucket === "fail") ? 1 : list.some((c) => c.bucket === "pending") ? 8 : 0,
  );
} else if (a === "run" && b === "view") {
  out(
    args.some((x) => x.startsWith("--log"))
      ? s.log
      : args.includes("--json")
        ? { status: "completed", conclusion: "failure", headSha: s.failedHead, jobs: [] }
        : `X feat CI - 555\n${s.log}`,
    !args.includes("--json"),
  );
} else if (a === "run" && b === "rerun") {
  writeFileSync(process.env.LIVE_GH, JSON.stringify({ ...s, rerun: true }));
  process.stdout.write("requested\n");
} else if (a === "run" && b === "list")
  out(
    s.checks.some((c) => c.kind !== "status")
      ? [
          {
            databaseId: 555,
            status: "completed",
            conclusion: "failure",
            headSha: s.failedHead,
            name: "CI",
          },
        ]
      : [],
  );
else if (a === "repo")
  out(
    args.includes("--json")
      ? { nameWithOwner: "acme/widgets", owner: { login: "acme" }, name: "widgets" }
      : "acme/widgets",
  );
else if (a === "api") {
  const path =
    args.find(
      (x, i) =>
        i > 0 &&
        !x.startsWith("-") &&
        !["--jq", "-q", "-X", "-H", "--method"].includes(args[i - 1]),
    ) ?? "";
  const statuses = fresh
    ? []
    : s.checks
        .filter((c) => c.kind === "status")
        .map((c) => ({
          context: c.name,
          state: c.bucket === "pass" ? "success" : "failure",
          description: c.description,
          target_url: c.link,
          created_at: c.createdAt,
          updated_at: c.createdAt,
        }));
  if (/\/statuses/.test(path)) out(statuses);
  else if (/\/status$/.test(path)) out({ state: "failure", statuses });
  else if (/check-runs/.test(path))
    out({
      check_runs: fresh
        ? []
        : s.checks
            .filter((c) => c.kind !== "status")
            .map((c) => ({
              name: c.name,
              status: "completed",
              conclusion: c.state.toLowerCase(),
              completed_at: c.createdAt,
            })),
    });
  else if (/comments|reviews/.test(path)) out([]);
  else if (path === "graphql")
    out({ data: { repository: { pullRequest: { reviewThreads: { nodes: [] } } } } });
  else die("HTTP 404: Not Found");
} else die(`unknown command ${a} ${b}`);
