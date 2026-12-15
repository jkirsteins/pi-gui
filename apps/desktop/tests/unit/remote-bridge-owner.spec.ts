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
