import { expect, test } from "@playwright/test";
import type { BridgeProcess } from "../../electron/remote/bridge-process";
import { RemoteBridgeOwner } from "../../electron/remote/remote-bridge-owner";
import type { RemoteIdentity } from "../../electron/remote/remote-identity";

function rig() {
  let launches = 0;
  let kills = 0;
  let identityLoads = 0;
  let resolveIdentity: (identity: RemoteIdentity) => void = () => undefined;
  const owner = new RemoteBridgeOwner({
    platform: "darwin",
    userDataDir: "/unused",
    settings: () => ({ enabled: true, relayUrl: "ws://127.0.0.1:1" }),
    loadPhones: () => Promise.resolve(undefined),
    savePhones: () => Promise.resolve(),
    setPhones: () => undefined,
    setStatus: () => undefined,
    launch: (): BridgeProcess => {
      launches += 1;
      return {
        pid: 1,
        postMessage: () => undefined,
        onMessage: () => undefined,
        onExit: () => undefined,
        kill: () => {
          kills += 1;
        },
      };
    },
    loadIdentity: () => {
      identityLoads += 1;
      return new Promise<RemoteIdentity>((resolve) => {
        resolveIdentity = resolve;
      });
    },
  });
  return {
    owner,
    launches: () => launches,
    kills: () => kills,
    identityLoads: () => identityLoads,
    resolve: () => resolveIdentity({ noiseKey: "a", relayKey: "b" }),
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("quit during a start launches no bridge, and no later sync starts one", async () => {
  const r = rig();
  r.owner.sync();
  r.owner.dispose();
  r.resolve();
  await settle();
  expect(r.launches()).toBe(0);
  r.owner.sync();
  await settle();
  expect(r.launches()).toBe(0);
  expect(r.identityLoads()).toBe(1);
});

test("quit kills the running bridge and later syncs start nothing", async () => {
  const r = rig();
  r.owner.sync();
  r.resolve();
  await settle();
  expect(r.launches()).toBe(1);
  r.owner.dispose();
  expect(r.kills()).toBe(1);
  r.owner.sync();
  await settle();
  expect(r.launches()).toBe(1);
});

const EMPTY = { known: [], revoked: [], pairings: [] };
const KEY_A = `${"A".repeat(42)}A`;
const RECORD_A = { key: KEY_A, paired_at_ms: 1, last_seen_ms: 1 };

test("a restart waits for the saved phones the old bridge is still writing", async () => {
  let disk: { version: 1; saved: Record<string, unknown> } | undefined;
  let relayUrl = "ws://127.0.0.1:1";
  const releases: (() => void)[] = [];
  const launches: { posts: unknown[]; deliver: (output: unknown) => void }[] = [];
  const owner = new RemoteBridgeOwner({
    platform: "darwin",
    userDataDir: "/unused",
    settings: () => ({ enabled: true, relayUrl }),
    setStatus: () => undefined,
    setPhones: () => undefined,
    launch: (): BridgeProcess => {
      const launch = {
        posts: [] as unknown[],
        deliver: (_output: unknown) => undefined,
      };
      launches.push(launch);
      return {
        pid: 1,
        postMessage: (message) => launch.posts.push(message),
        onMessage: (listener) => {
          launch.deliver = (output) => listener(output as never);
        },
        onExit: () => undefined,
        kill: () => undefined,
      };
    },
    loadIdentity: () => Promise.resolve({ noiseKey: "a", relayKey: "b" }),
    loadPhones: () => Promise.resolve(disk as never),
    savePhones: (_dir, file) =>
      new Promise<void>((resolve) => {
        releases.push(() => {
          disk = file as never;
          resolve();
        });
      }),
  });
  const saved = (value: Record<string, unknown>) => ({
    type: "saved",
    content: { saved: JSON.stringify(value) },
  });

  owner.sync();
  await settle();
  launches[0]!.deliver(saved({ registry: EMPTY, phone: RECORD_A }));
  await settle();
  releases.shift()!();
  await settle();
  launches[0]!.deliver(saved({ registry: EMPTY }));
  await settle();

  relayUrl = "ws://127.0.0.1:2";
  owner.sync();
  await settle();
  await settle();
  expect(launches).toHaveLength(1);
  releases.shift()!();
  await settle();
  await settle();
  expect(launches).toHaveLength(2);
  const start = launches[1]!.posts[0] as { config: { saved?: string } };
  expect(JSON.parse(start.config.saved ?? "{}")).toEqual({ registry: EMPTY });
});

test("a limit push waits for the relay connection, for at most five minutes", async () => {
  const posts: { type: string; input?: { type: string; content?: { title?: string } } }[] = [];
  let deliver: (output: unknown) => void = () => undefined;
  const owner = new RemoteBridgeOwner({
    platform: "darwin",
    userDataDir: "/unused",
    settings: () => ({ enabled: true, relayUrl: "ws://127.0.0.1:1" }),
    loadPhones: () => Promise.resolve(undefined),
    savePhones: () => Promise.resolve(),
    setPhones: () => undefined,
    setStatus: () => undefined,
    launch: (): BridgeProcess => ({
      pid: 1,
      postMessage: (message) => posts.push(message as never),
      onMessage: (listener) => {
        deliver = (output) => listener(output as never);
      },
      onExit: () => undefined,
      kill: () => undefined,
    }),
    loadIdentity: () => Promise.resolve({ noiseKey: "a", relayKey: "b" }),
  });
  const pushed = () =>
    posts.flatMap((post) => (post.input?.type === "push" ? [post.input.content?.title] : []));
  const status = (value: string) => deliver({ type: "status", content: { status: value } });
  const realNow = Date.now;
  try {
    owner.sync();
    owner.pushToPhone({ thread: "limits", title: "starting", body: "" });
    await expect.poll(() => owner.pid).toBe(1);
    expect(pushed()).toEqual([]);
    status("connected");
    expect(pushed()).toEqual(["starting"]);
    status("reconnecting");
    owner.pushToPhone({ thread: "limits", title: "old", body: "" });
    Date.now = () => realNow() + 6 * 60_000;
    owner.pushToPhone({ thread: "limits", title: "new", body: "" });
    status("connected");
    expect(pushed()).toEqual(["starting", "new"]);
  } finally {
    Date.now = realNow;
    owner.dispose();
  }
});

test("a held limit push never reaches a phone confirmed later or outlives phone access", async () => {
  const pushed: string[] = [];
  let enabled = true;
  let launches = 0;
  let deliver: (output: unknown) => void = () => undefined;
  const owner = new RemoteBridgeOwner({
    platform: "darwin",
    userDataDir: "/unused",
    settings: () => ({ enabled, relayUrl: "ws://127.0.0.1:1" }),
    loadPhones: () => Promise.resolve(undefined),
    savePhones: () => Promise.resolve(),
    setPhones: () => undefined,
    setStatus: () => undefined,
    launch: (): BridgeProcess => {
      launches += 1;
      return {
        pid: launches,
        postMessage: (message) => {
          if (message.type === "input" && message.input.type === "push") {
            pushed.push(message.input.content.title);
          }
        },
        onMessage: (listener) => {
          deliver = (output) => listener(output as never);
        },
        onExit: () => undefined,
        kill: () => undefined,
      };
    },
    loadIdentity: () => Promise.resolve({ noiseKey: "a", relayKey: "b" }),
  });
  const status = (value: string) => deliver({ type: "status", content: { status: value } });
  const hold = (title: string) => owner.pushToPhone({ thread: "limits", title, body: "" });
  try {
    owner.sync();
    await expect.poll(() => owner.pid).toBe(1);

    hold("for the old phone");
    owner.revokePhone("old");
    hold("for no phone");
    owner.confirmPhone("new");
    hold("for the new phone");
    status("connected");
    expect(pushed).toEqual(["for the new phone"]);

    status("reconnecting");
    hold("after a reconnect of the same phone");
    status("connected");
    expect(pushed).toEqual(["for the new phone", "after a reconnect of the same phone"]);

    status("reconnecting");
    hold("before phone access went off");
    enabled = false;
    owner.sync();
    enabled = true;
    owner.sync();
    await expect.poll(() => owner.pid).toBe(2);
    status("connected");
    expect(pushed).toEqual(["for the new phone", "after a reconnect of the same phone"]);
  } finally {
    owner.dispose();
  }
});
