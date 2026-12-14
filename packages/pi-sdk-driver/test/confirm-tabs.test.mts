import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionUIDialogOptions } from "@earendil-works/pi-coding-agent";
import type { HostUiRequest, SessionDriverEvent } from "@pi-gui/session-driver";
import type { BuiltinExtension } from "../dist/builtin-extensions.js";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";

type ConfirmRequest = Extract<HostUiRequest, { kind: "confirm" }>;

/** Asks for confirmation through pi's real runner, the way the lifecycle plugin does. */
function asker(tabs: { current: unknown }): BuiltinExtension {
  return {
    name: "pi-gui-confirm-tabs",
    displayName: "Confirm tabs",
    description: "Asks to confirm with tabs",
    factory: (pi: ExtensionAPI) => {
      pi.registerCommand("ask", {
        description: "Ask with tabs",
        handler: async (_args, ctx) => {
          const opts = { tabs: tabs.current } as ExtensionUIDialogOptions;
          await ctx.ui.confirm("Approve design", "The summary", opts);
        },
      });
    },
  };
}

async function setup(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-confirm-tabs-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir, { recursive: true });
  await mkdir(workspacePath, { recursive: true });
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });

  const tabs: { current: unknown } = { current: undefined };
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(agentDir, "catalogs.json"),
    builtinExtensions: [asker(tabs)],
  });
  const { ref } = await driver.createSession({ workspaceId: "tabs", path: workspacePath });
  const requests: ConfirmRequest[] = [];
  const unsubscribe = driver.subscribe(ref, (event: SessionDriverEvent) => {
    if (event.type === "hostUiRequest" && event.request.kind === "confirm") {
      requests.push(event.request);
    }
  });
  t.after(async () => {
    unsubscribe();
    await driver.closeSession(ref);
  });

  /** Runs /ask with the given tabs, answers the question, and returns what was asked. */
  const ask = async (value: unknown): Promise<ConfirmRequest> => {
    tabs.current = value;
    const before = requests.length;
    const command = driver.sendUserMessage(ref, { text: "/ask", extensionCommandOnly: true });
    const deadline = Date.now() + 5_000;
    while (requests.length === before && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const request = requests[before];
    assert.ok(request, "the confirmation was asked");
    await driver.respondToHostUiRequest(ref, { requestId: request.requestId, confirmed: true });
    await command;
    return request;
  };
  return { ask };
}

await test("tabs given to confirm reach the question", async (t) => {
  const { ask } = await setup(t);
  const tabs = [
    { label: "Proposal", markdown: "## Why\n\nBecause." },
    { label: "Specs (1 scenario)", markdown: "# design-gate\n\n## ADDED Requirements" },
  ];
  const request = await ask(tabs);
  assert.equal(request.title, "Approve design");
  assert.equal(request.message, "The summary");
  assert.deepEqual(request.tabs, tabs);
});

await test("malformed tabs are dropped and the message is kept", async (t) => {
  const { ask } = await setup(t);
  const tab = { label: "Proposal", markdown: "Text" };
  const malformed: [string, unknown][] = [
    ["not a list", { label: "Proposal", markdown: "Text" }],
    ["an empty list", []],
    ["nine tabs", Array.from({ length: 9 }, (_, i) => ({ label: `Tab ${i}`, markdown: "Text" }))],
    ["a tab with an empty label", [tab, { label: " ", markdown: "Text" }]],
    ["a tab without markdown", [tab, { label: "Design" }]],
  ];
  for (const [name, tabs] of malformed) {
    const request = await ask(tabs);
    assert.equal(request.message, "The summary", name);
    assert.equal("tabs" in request, false, name);
  }
});

await test("an outline on a tab reaches the question and a malformed outline is dropped alone", async (t) => {
  const { ask } = await setup(t);
  const outline = {
    detailNoun: { one: "scenario", other: "scenarios" },
    groups: [
      {
        title: "greeting",
        markdown: "Greets people.",
        items: [
          {
            title: "Hello",
            badge: "Modified",
            markdown: "The system SHALL say hello.",
            details: [{ title: "Known user", markdown: "WHEN known" }],
          },
        ],
      },
      { title: "farewell", markdown: "", items: [] },
    ],
  };
  const tabs = [
    { label: "Specs", markdown: "# greeting", outline },
    { label: "Proposal", markdown: "Text" },
  ];
  assert.deepEqual((await ask(tabs)).tabs, tabs);

  const broken: [string, unknown][] = [
    ["an empty group title", { ...outline, groups: [{ ...outline.groups[0], title: " " }] }],
    [
      "an item without details",
      { ...outline, groups: [{ title: "g", markdown: "", items: [{ title: "i", markdown: "" }] }] },
    ],
    ["an outline that is not an object", "x"],
  ];
  for (const [name, bad] of broken) {
    const request = await ask([
      { label: "Specs", markdown: "# greeting", outline: bad },
      { label: "Proposal", markdown: "Text" },
    ]);
    assert.deepEqual(
      request.tabs,
      [
        { label: "Specs", markdown: "# greeting" },
        { label: "Proposal", markdown: "Text" },
      ],
      name,
    );
  }
});

await test("a badge tone reaches the question and an unknown tone is dropped alone", async (t) => {
  const { ask } = await setup(t);
  const detail = { title: "Scenario", markdown: "", badge: "Added", badgeTone: "added" };
  const item = {
    title: "Requirement",
    markdown: "",
    badge: "Changed",
    badgeTone: "changed",
    details: [detail],
  };
  const tabOf = (i: unknown) => [
    {
      label: "Changes",
      markdown: "x",
      outline: {
        detailNoun: { one: "scenario", other: "scenarios" },
        groups: [{ title: "g", markdown: "", items: [i] }],
      },
    },
  ];
  assert.deepEqual((await ask(tabOf(item))).tabs, tabOf(item));

  const request = await ask(tabOf({ ...item, badgeTone: "purple" }));
  const got = request.tabs?.[0]?.outline?.groups[0]?.items[0];
  const { badgeTone: _tone, ...rest } = item;
  assert.deepEqual(got, rest);
  assert.equal("badgeTone" in (got ?? {}), false);
});

await test("a text change reaches the question and a malformed one is dropped alone", async (t) => {
  const { ask } = await setup(t);
  const detail = {
    title: "Scenario",
    markdown: "d",
    badge: "Changed",
    change: { before: "old", after: "new" },
  };
  const item = {
    title: "Requirement",
    markdown: "i",
    badge: "Changed",
    change: { note: "Moved from ADDED to MODIFIED.", before: "a", after: "b" },
    details: [detail],
  };
  const group = { title: "g", markdown: "", change: { before: "", after: "Greets people." } };
  const tabOf = (g: unknown) => [
    {
      label: "Changes",
      markdown: "x",
      outline: { detailNoun: { one: "scenario", other: "scenarios" }, groups: [g] },
    },
  ];
  const whole = { ...group, items: [item] };
  assert.deepEqual((await ask(tabOf(whole))).tabs, tabOf(whole));

  const bad = {
    ...group,
    items: [
      {
        ...item,
        change: { ...item.change, note: "" },
        details: [{ ...detail, change: { before: 3, after: "new" } }],
      },
    ],
  };
  const got = (await ask(tabOf(bad))).tabs?.[0]?.outline?.groups[0];
  assert.deepEqual(got?.change, group.change);
  const gotItem = got?.items[0];
  const gotDetail = gotItem?.details[0];
  assert.equal("change" in (gotItem ?? {}), false);
  assert.equal("change" in (gotDetail ?? {}), false);
  const { change: _c, ...itemRest } = item;
  const { change: _d, ...detailRest } = detail;
  assert.deepEqual(gotItem, { ...itemRest, details: [detailRest] });
});
