import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";
import {
  fireDueScheduledTasks,
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import {
  childOf,
  childRef,
  createChild,
  createWakeUp,
  firstUser,
  selectedRef,
  sessionOf,
  startStopWorkRig,
} from "../helpers/stop-work-rig";

const run = promisify(execFile);
const PR_URL = "https://github.com/acme/widgets/pull/21";

test("a babysitter wake-up makes the idle lead Ready and offers the merge card", async () => {
  test.setTimeout(180_000);
  const repo = await makeGitWorkspace("babysitter-merge-refresh");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "task", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "monitor", taskName: "Ship it", change: "ship-it" }),
  );

  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  const reply = join(bin, "reply.json");
  const list = [{ number: 21, url: PR_URL, state: "OPEN", isDraft: false }];
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "api graphql"*) cat "${reply}.graphql" ;;`,
      `  "pr list"*) echo '${JSON.stringify(list)}' ;;`,
      `  *) cat "${reply}" ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "gh"), 0o755);
  const setChecks = (check: Record<string, unknown>) => {
    const pr = JSON.stringify({
      number: 21,
      url: PR_URL,
      state: "OPEN",
      isDraft: false,
      mergeable: "MERGEABLE",
      statusCheckRollup: [{ __typename: "CheckRun", ...check }],
    });
    return Promise.all([writeFile(reply, pr), writeFile(`${reply}.graphql`, graphqlAnswer(pr))]);
  };
  await setChecks({ status: "IN_PROGRESS", conclusion: "" });

  const isLead = (request: Parameters<typeof firstUser>[0]) =>
    !firstUser(request).includes("Role: babysitter");
  const rig = await startStopWorkRig({
    workspacePath: worktree,
    // The role table gives the babysitter claude-bridge/claude-sonnet-5-5; point that name at the scripted server.
    seed: async (agentDir) => {
      const path = join(agentDir, "models.json");
      const models = JSON.parse(await readFile(path, "utf8")) as {
        providers: Record<string, { baseUrl: string; api: string; apiKey: string }>;
      };
      const scripted = models.providers["scripted-test"]!;
      models.providers["claude-bridge"] = {
        ...scripted,
        models: [{ id: "claude-sonnet-5-5" }],
      } as never;
      await writeFile(path, JSON.stringify(models));
    },
    reply: (request) => ({ text: isLead(request) ? "Lead ok" : "Babysitter ok" }),
    envOverrides: {
      PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
      PI_APP_TEST_EXACT_PATH: "1",
    },
  });
  try {
    const { window, server } = rig;
    await waitForWorkspaceByPath(window, worktree);
    await startThreadFromSurface(window, { prompt: "Lead this task." });
    await expect(
      window.locator(".timeline-item--assistant .message__content").filter({ hasText: "Lead ok" }),
    ).toBeVisible({ timeout: 30_000 });
    const lead = await selectedRef(window);
    await expect
      .poll(async () => (await sessionOf(window, lead))?.title, { timeout: 30_000 })
      .toBe("[CI] Ship it");

    const created = await createChild(
      rig.harness,
      lead,
      "Role: babysitter | Effort: low | Task: Ship it\nBABYSITTER",
    );
    const babysitter = childRef(
      await childOf(window, lead, String(created.details?.childSessionId)),
    );
    await expect
      .poll(async () => (await sessionOf(window, babysitter))?.status, { timeout: 30_000 })
      .toBe("idle");
    // The babysitter's brief run ends with a completion notice that wakes the lead; let it end.
    await expect
      .poll(() => server.requests.filter(isLead).length, { timeout: 30_000 })
      .toBeGreaterThanOrEqual(2);
    await expect
      .poll(async () => (await sessionOf(window, lead))?.status, { timeout: 30_000 })
      .toBe("idle");

    await createWakeUp(rig.harness, babysitter, "PR Babysitter wake-up");
    await setChecks({ status: "COMPLETED", conclusion: "SUCCESS" });
    const leadRequests = server.requests.filter(isLead).length;
    const babysitterRequests = server.requests.filter((r) => !isLead(r)).length;
    await fireDueScheduledTasks(rig.harness, new Date(Date.now() + 11 * 60_000).toISOString());
    await expect
      .poll(() => server.requests.filter((r) => !isLead(r)).length, { timeout: 30_000 })
      .toBeGreaterThan(babysitterRequests);
    await expect
      .poll(async () => (await sessionOf(window, babysitter))?.status, { timeout: 30_000 })
      .toBe("idle");

    await expect
      .poll(async () => (await sessionOf(window, lead))?.title, { timeout: 30_000 })
      .toBe("[Ready] Ship it");
    await expect(window.getByRole("region", { name: "PR #21 is ready. Merge it?" })).toBeVisible({
      timeout: 30_000,
    });
    expect(server.requests.filter(isLead).length).toBe(leadRequests);
  } finally {
    await rig.close();
  }
});
