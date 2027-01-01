import { expect, test } from "@playwright/test";
import type { ComposerAttachment } from "../../contracts/desktop-state";
import type { QueuedComposerEditState } from "../../electron/conversation/session-state-map";
import { conversation, ref, sent } from "./conversation-fake";

const id = (letter: string) => `m-${letter.repeat(32)}`;
const key = "ws:thread";
const other = { workspaceId: "ws", sessionId: "other" };
const file = (name: string): ComposerAttachment => ({
  kind: "file",
  id: name,
  name,
  mimeType: "text/plain",
  fsPath: `/tmp/${name}`,
});
const names = (attachments: readonly { readonly name?: string }[] = []) =>
  attachments.map((attachment) => attachment.name);

type Thread = ReturnType<typeof conversation>;
const compose = (thread: Thread, text: string, ...files: string[]) => {
  thread.drafts.set(key, text);
  thread.attachments.set(key, files.map(file));
};
const attach = (thread: Thread, name: string) =>
  thread.attachments.set(key, [...(thread.attachments.get(key) ?? []), file(name)]);
/** For a send the test never waits for: what it did is read from the thread. */
const leave = (send: Promise<unknown>) => void send.catch(() => undefined);
const quiet = () => new Promise((resolve) => setTimeout(resolve, 100));

/** "first" with "one" held before pi, then "second" with "two", "third" and "other". */
async function threeBehindOne(deliverAs?: "steer") {
  const thread = conversation({ holdReady: true });
  compose(thread, "first", "one");
  const done = [thread.windowSubmit("first", id("a"), { attachmentIds: ["one"] })];
  await quiet();
  attach(thread, "two");
  thread.drafts.set(key, "second");
  done.push(
    thread.windowSubmit("second", id("b"), {
      attachmentIds: ["two"],
      ...(deliverAs ? { deliverAs } : {}),
    }),
  );
  return { thread, done };
}

const startTurn = async (thread: Thread) => {
  await thread.release();
  const first = await sent(thread.sends, 2);
  thread.setStatus("running");
  first.accept();
  return first;
};

test("messages wait their turn and keep their own files", async () => {
  const { thread } = await threeBehindOne();
  leave(thread.phone.submit(ref, "third", undefined, [], id("c")));
  leave(thread.windowSubmit("other", id("d"), {}, other));
  expect((await sent(thread.sends, 1)).input.text).toBe("other");
  await quiet();
  expect(thread.sends).toHaveLength(1);
  expect(thread.queue()).toEqual([]);

  const first = await startTurn(thread);
  expect([first.input.text, names(first.input.attachments)]).toEqual(["first", ["one"]]);
  await expect.poll(() => thread.queue().length).toBe(2);
  expect(thread.queue().map(({ text, mode }) => [text, mode])).toEqual([
    ["second", "followUp"],
    ["third", "followUp"],
  ]);
  expect(thread.queue().map((message) => names(message.attachments))).toEqual([["two"], []]);

  const steered = await threeBehindOne("steer");
  await steered.thread.release();
  const call = await sent(steered.thread.sends, 1);
  steered.thread.setStatus("running");
  call.accept();
  await expect.poll(() => steered.thread.queue().map(({ mode }) => mode)).toEqual(["steer"]);

  const command = conversation();
  leave(command.windowSubmit("/handoff", id("a")));
  leave(command.windowSubmit("second", id("b")));
  await expect.poll(() => command.sends.map((send) => send.input.text)).toContain("second");

  const shell = conversation();
  compose(shell, "!sleep 100", "one");
  const running = shell.windowSubmit("!sleep 100", id("a"), { attachmentIds: [] });
  const run = await sent(shell.sends, 1);
  shell.drafts.set(key, "second");
  leave(shell.windowSubmit("second", id("b"), { attachmentIds: ["one"] }));
  await quiet();
  expect(shell.queue()).toEqual([]);
  shell.setStatus("running");
  run.accept();
  await expect.poll(() => shell.queue().map(({ text }) => text)).toEqual(["second"]);
  expect(names(shell.queue()[0]?.attachments)).toEqual(["one"]);

  attach(shell, "later");
  run.reject(new Error("command failed"));
  await running;
  expect(shell.drafts.get(key)).toBe("!sleep 100");
  expect(names(shell.attachments.get(key))).toEqual(["later"]);
});

test("a failed first message does not lose the next one", async () => {
  const { thread, done } = await threeBehindOne();
  thread.drafts.set(key, "typed since");
  await expect
    .poll(() => thread.unsent.get(key)?.find((message) => message.id === id("b")))
    .toMatchObject({ text: "second", attachments: [file("two")] });
  expect(thread.sends).toEqual([]);

  await thread.release();
  (await sent(thread.sends, 1)).reject(new Error("boom"));
  const next = await sent(thread.sends, 2);
  expect([next.input.text, names(next.input.attachments)]).toEqual(["second", ["two"]]);
  next.resolve();
  await Promise.all(done);
  expect(thread.unsent.get(key)?.find((message) => message.id === id("a"))?.reason).toContain(
    "boom",
  );
  expect(thread.drafts.get(key)).toBe("typed since");
});

test("a held send changes neither a later edit nor later text", async () => {
  const thread = conversation();
  thread.setStatus("running");
  await thread.submit("queued", id("q"));
  thread.drafts.set(key, "first");
  const first = thread.windowSubmit("first", id("a"));
  const edit: QueuedComposerEditState = {
    messageId: id("q"),
    queuedAttachmentIds: [],
    restoreDraft: "first",
    restoreAttachments: [],
    queuedText: "queued",
  };
  thread.openEdit(edit);
  await first;
  expect(thread.queue().map(({ text }) => text)).toEqual(["queued", "first"]);
  expect(thread.edit()).toBe(edit);

  const named = conversation();
  named.drafts.set(key, "/name X");
  const rename = named.windowSubmit("/name X", id("b"));
  named.drafts.set(key, "typed since");
  await rename;
  expect(named.renames).toEqual(["X"]);
  expect(named.drafts.get(key)).toBe("typed since");
});
