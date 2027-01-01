import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { PhoneView } from "../../electron/remote/phone-view";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

function threadsOf(message: Message | undefined) {
  if (message?.type !== "state_snapshot") throw new Error(`not a snapshot: ${message?.type}`);
  return new Map(message.content.threads.map((thread) => [thread.id, thread]));
}

test("the phone gets the disk size of a heavy task and none for the others", () => {
  const heavy = {
    ...session("a", "Phone project picker"),
    taskProgress: { line: "Disk 155 GB", short: "155 GB", stageShort: "155 GB", disk: "155 GB" },
  };
  const light = {
    ...session("b", "Small fix"),
    taskProgress: { line: "Stage: Build", short: "2h", stageShort: "Build 2h" },
  };
  const plain = session("c", "Plain thread");
  const time = fakeClock();
  const fake = fakeHost(stateOf([heavy, light, plain], { revision: 1 }), time.at);
  const view = new PhoneView(fake.host, time.clock);
  view.receive({ type: "subscribe", content: {} });

  const threads = threadsOf(fake.sent[0]?.message);
  expect(threads.get("ws:a")?.disk_size).toBe("155 GB");
  expect(threads.get("ws:b")).not.toHaveProperty("disk_size");
  expect(threads.get("ws:c")).not.toHaveProperty("disk_size");
});
