import { expect, test } from "@playwright/test";
import { SESSION_BUSY_ERROR_CODE } from "@pi-gui/session-driver";
import type { ComposerAttachment } from "../../contracts/desktop-state";
import { handlePhoneCommand } from "../../electron/remote/phone-commands";
import { conversation, ref, sent } from "./conversation-fake";

const id = (letter: string) => `m-${letter.repeat(32)}`;

test("a repeated id is sent once, and a failed send frees its id", async () => {
  const thread = conversation();
  const { sends } = thread;

  const first = thread.submit("hello", id("a"));
  const second = thread.submit("hello", id("a"));
  (await sent(sends, 1)).resolve();
  await Promise.all([first, second]);
  await thread.submit("hello", id("a"));
  expect(sends.map((call) => call.input.messageId)).toEqual([id("a")]);
  expect(thread.errors.size).toBe(0);

  thread.setStatus("running");
  await Promise.all([thread.submit("queued", id("b")), thread.submit("queued", id("b"))]);
  expect(thread.queuedIds()).toEqual([id("b")]);

  thread.setStatus("idle");
  const failing = thread.submit("broken", id("c"));
  (await sent(sends, 2)).reject(new Error("no model"));
  await failing;
  expect(thread.errors.get("ws:thread")?.message).toContain("no model");
  const retry = thread.submit("broken", id("c"));
  (await sent(sends, 3)).resolve();
  await retry;
  expect(sends.map((call) => call.input.messageId)).toEqual([id("a"), id("c"), id("c")]);
  expect(thread.errors.size).toBe(0);

  const busy = thread.submit("busy", id("d"));
  (await sent(sends, 4)).reject(
    Object.assign(new Error("Session is already streaming"), { code: SESSION_BUSY_ERROR_CODE }),
  );
  await busy;
  await thread.submit("busy", id("d"));
  expect(thread.queuedIds()).toEqual([id("b"), id("d")]);
  expect(sends).toHaveLength(4);

  await thread.submit("/name New title", id("e"));
  await thread.submit("/name New title", id("e"));
  expect(thread.renames).toEqual(["New title"]);

  const again = thread.submit("hello", id("f"));
  const call = await sent(sends, 5);
  expect([call.input.text, call.input.messageId]).toEqual(["hello", id("f")]);
  call.resolve();
  await again;
});

test("an id stays used when a step after the driver took the message fails", async () => {
  const running = conversation({ failClear: true });
  running.setStatus("running");
  const file: ComposerAttachment = {
    kind: "file",
    id: "note",
    name: "note.txt",
    mimeType: "text/plain",
    fsPath: "/tmp/note.txt",
  };
  await running.submit("queued", id("g"), [file]);
  expect(running.errors.get("ws:thread")?.message).toContain("attachment clear failed");
  await running.submit("queued", id("g"), [file]);
  expect(running.queuedIds()).toEqual([id("g")]);

  const idle = conversation({ failRefresh: true });
  const first = idle.submit("direct", id("h"));
  (await sent(idle.sends, 1)).resolve();
  await expect(first).rejects.toThrow("refresh failed");
  const repeat = idle.submit("direct", id("h"));
  await Promise.race([repeat, sent(idle.sends, 2).then((call) => call.resolve())]);
  expect(idle.sends.map(({ input }) => input.messageId)).toEqual([id("h")]);
});

test("removing one message while another is queued keeps the other", async () => {
  for (const order of ["remove first", "queue first"]) {
    const thread = conversation({ queueWriteMs: 5 });
    thread.setStatus("running");
    await thread.submit("first", id("a"));
    const steps = [() => thread.remove(id("a")), () => thread.submit("second", id("b"))];
    if (order === "queue first") steps.reverse();
    await Promise.all(steps.map((step) => step()));
    expect(thread.queuedIds(), order).toEqual([id("b")]);
  }
});

test("a phone message is answered when it is taken, and a failed one says why", async () => {
  const thread = conversation({ holdQueue: true });
  const { sends, writes } = thread;
  const answers: unknown[] = [];
  const send = (commandId: string, type: "send" | "queue", text: string) => {
    const answer = Promise.resolve(
      handlePhoneCommand(
        { id: commandId, thread: "ws:thread", action: { type, content: { text } } },
        thread.phone,
      ),
    );
    void answer.then(
      (message) => answers.push(message),
      (error: unknown) => answers.push(error),
    );
    return answer;
  };
  const quiet = () => new Promise((resolve) => setTimeout(resolve, 100));
  const ok = (commandId: string) => ({
    type: "command_result",
    content: { id: commandId, ok: true },
  });
  const refused = (commandId: string, reason: string) => ({
    type: "command_result",
    content: { id: commandId, ok: false, error: expect.stringContaining(reason) },
  });

  const one = send(id("a"), "send", "one");
  const first = await sent(sends, 1);
  await quiet();
  expect(answers).toEqual([]);
  first.accept();
  expect(await one).toEqual(ok(id("a")));
  first.reject(new Error("stream broke"));
  await quiet();
  expect(answers).toHaveLength(1);
  expect(await send(id("a"), "send", "one")).toEqual(ok(id("a")));
  expect(sends).toHaveLength(1);

  const two = send(id("b"), "send", "two");
  (await sent(sends, 2)).reject(new Error("No API key found"));
  expect(await two).toEqual(refused(id("b"), "No API key found"));
  const again = send(id("b"), "send", "two");
  const second = await sent(sends, 3);
  second.accept();
  expect(await again).toEqual(ok(id("b")));
  second.resolve();

  thread.setStatus("running");
  answers.length = 0;
  const three = send(id("c"), "queue", "three");
  const write = await sent(writes, 1);
  await quiet();
  expect(answers).toEqual([]);
  write.resolve();
  expect(await three).toEqual(ok(id("c")));
  const broken = send(id("d"), "queue", "four");
  (await sent(writes, 2)).reject(new Error("queue broke"));
  expect(await broken).toEqual(refused(id("d"), "queue broke"));

  thread.setStatus("idle");
  const older = send("c1", "send", "older");
  (await sent(sends, 4)).reject(new Error("No model selected"));
  expect(await older).toEqual(refused("c1", "No model selected"));
});

test("an extension command that needs a terminal is not counted as taken", async () => {
  const blocked = conversation({ blockedCommand: true });
  const answer = blocked.windowSubmit("/handoff", id("a"));
  (await sent(blocked.sends, 1)).resolve();
  expect((await answer).sendError).toBe("needs a terminal");

  // A step that fails after the command ran does not make it a failed send.
  const ran = conversation({ failRefresh: true });
  const outcome = expect(ran.windowSubmit("/handoff", id("b"))).rejects.toThrow("refresh failed");
  (await sent(ran.sends, 1)).resolve();
  await outcome;
  await ran.submit("/handoff", id("b"));
  expect(ran.sends).toHaveLength(1);
});

test("a phone message to an idle workflow lead with a card shown again is queued, not sent", async () => {
  const thread = conversation({ restoredCard: true });
  const submitted = Promise.resolve(
    (
      thread.phone as unknown as {
        submit: (
          t: SessionRef,
          text: string,
          d: undefined,
          a: readonly ComposerAttachment[],
          m: string,
        ) => Promise<unknown>;
      }
    ).submit(ref, "from the phone", undefined, [], id("p")),
  );
  await submitted;
  expect(thread.queueWrites).toHaveLength(1);
  expect(thread.queueWrites[0]!.map((message) => message.text)).toEqual(["from the phone"]);
  expect(thread.sends).toHaveLength(0);
});

test("a phone message to an idle thread with a card shown again closes the card as a reply", async () => {
  const thread = conversation({ restoredCard: true, pendingQuestion: true });
  const submit = (
    thread.phone as unknown as {
      submit: (
        t: SessionRef,
        text: string,
        d: undefined,
        a: readonly ComposerAttachment[],
        m: string,
      ) => Promise<unknown>;
    }
  ).submit;
  await submit(ref, "use files", undefined, [], id("u"));
  expect(thread.queueWrites).toHaveLength(1);
  expect(thread.queueWrites[0]!.map((message) => message.text)).toEqual(["use files"]);
  // The phone is answered once the message is taken; the card closes right after.
  await expect
    .poll(() => thread.cardResponses)
    .toEqual([{ requestId: "restored-card", cancelled: true }]);
  expect(thread.sends).toHaveLength(0);
});
