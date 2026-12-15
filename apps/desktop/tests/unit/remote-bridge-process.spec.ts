import { EventEmitter } from "node:events";
import { expect, test } from "@playwright/test";
import { wrapBridgeChild, type BridgeChild } from "../../electron/remote/bridge-child";
import type { BridgeInbound } from "../../electron/remote/bridge-messages";

class FakeChild extends EventEmitter implements BridgeChild {
  pid = 1234;
  posted: BridgeInbound[] = [];
  kills = 0;
  spawned = false;
  postMessage(message: BridgeInbound): void {
    this.posted.push(message);
  }
  kill(): boolean {
    this.kills += 1;
    return this.spawned;
  }
  spawn(): void {
    this.spawned = true;
    this.emit("spawn");
  }
}

const start: BridgeInbound = {
  type: "start",
  config: { relay_url: "ws://x", noise_key: "a", relay_key: "b" },
};
const resume: BridgeInbound = { type: "input", input: { type: "resume" } };
const pairing: BridgeInbound = { type: "input", input: { type: "create_pairing" } };

test("a bridge stopped before spawn gets no message and is killed at spawn", () => {
  const child = new FakeChild();
  const bridge = wrapBridgeChild(child);
  bridge.postMessage(start);
  bridge.kill();
  expect(child.posted).toEqual([]);
  expect(child.kills).toBe(0);
  child.spawn();
  expect(child.posted).toEqual([]);
  expect(child.kills).toBe(1);
});

test("messages posted before spawn arrive at spawn in order", () => {
  const child = new FakeChild();
  const bridge = wrapBridgeChild(child);
  bridge.postMessage(start);
  bridge.postMessage(resume);
  expect(child.posted).toEqual([]);
  child.spawn();
  expect(child.posted).toEqual([start, resume]);
  bridge.postMessage(pairing);
  expect(child.posted).toEqual([start, resume, pairing]);
});
