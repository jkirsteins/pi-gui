import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { handlePhoneCommand, type PhoneCommandHost } from "../../electron/remote/phone-commands";
import { session, stateOf } from "./phone-fake-host";

type Call = { kind: "submit" | "stop"; ref: SessionRef; text?: string; deliverAs?: string };

function fakeConversation() {
  const calls: Call[] = [];
  const host: PhoneCommandHost = {
    snapshot: () =>
      stateOf([
        session("idle", "Idle"),
        session("busy", "Busy", { status: "running" }),
        session("gone", "Gone", { archivedAt: "2026-09-21T13:00:00.000Z" }),
      ]),
    sendBlock: () => undefined,
    submit: async (ref, text, deliverAs) => {
      calls.push({ kind: "submit", ref, text, ...(deliverAs ? { deliverAs } : {}) });
    },
    stop: async (ref) => {
      calls.push({ kind: "stop", ref });
    },
  };
  return { host, calls };
}

const ref = (sessionId: string) => ({ workspaceId: "ws", sessionId });
const command = (id: unknown, thread: unknown, action: unknown) => ({ id, thread, action });
const text = (type: string, value: unknown) => ({ type, content: { text: value } });

test("phone commands are checked and an invalid one changes nothing", () => {
  const { host, calls } = fakeConversation();
  const ok = (id: string): Message => ({ type: "command_result", content: { id, ok: true } });

  expect(handlePhoneCommand(command("1", "ws:idle", text("send", "hi")), host)).toEqual(ok("1"));
  expect(handlePhoneCommand(command("2", "ws:busy", text("steer", "s")), host)).toEqual(ok("2"));
  expect(handlePhoneCommand(command("3", "ws:busy", text("queue", "q")), host)).toEqual(ok("3"));
  expect(handlePhoneCommand(command("4", "ws:busy", { type: "stop" }), host)).toEqual(ok("4"));
  expect(calls).toEqual([
    { kind: "submit", ref: ref("idle"), text: "hi" },
    { kind: "submit", ref: ref("busy"), text: "s", deliverAs: "steer" },
    { kind: "submit", ref: ref("busy"), text: "q", deliverAs: "followUp" },
    { kind: "stop", ref: ref("busy") },
  ]);

  const invalid = [
    command("a", "nope:nope", text("send", "hi")),
    command("b", "ws:gone", text("send", "hi")),
    command("c", "ws:idle", text("send", "")),
    command("d", "ws:idle", text("send", "   ")),
    command("e", "ws:idle", text("send", "/compact")),
    command("f", "ws:idle", text("queue", "!ls")),
    command("g", "ws:idle", { type: "explode" }),
    command("h", "ws:idle", text("send", 42)),
  ];
  for (const raw of invalid) {
    const answer = handlePhoneCommand(raw, host);
    expect(answer?.type, raw.id).toBe("command_result");
    if (answer?.type !== "command_result") continue;
    expect(answer.content.id).toBe(raw.id);
    expect(answer.content.ok).toBe(false);
    expect(answer.content.error?.length ?? 0).toBeGreaterThan(0);
  }
  expect(
    handlePhoneCommand({ thread: "ws:idle", action: text("send", "hi") }, host),
  ).toBeUndefined();
  expect(calls).toHaveLength(4);

  const emptyThread = handlePhoneCommand(command("e1", "", text("send", "hi")), host);
  expect(emptyThread).toMatchObject({ type: "command_result", content: { id: "e1", ok: false } });
  const longId = "\u{1F600}".repeat(128);
  const longAnswer = handlePhoneCommand(command(longId, "", { type: "stop" }), host);
  expect(longAnswer).toMatchObject({ type: "command_result", content: { id: longId, ok: false } });
  expect(Buffer.byteLength(JSON.stringify(longAnswer), "utf8")).toBeLessThanOrEqual(65519);
  expect(
    handlePhoneCommand(command("x".repeat(129), "ws:busy", { type: "stop" }), host),
  ).toBeUndefined();
  expect(handlePhoneCommand(command(" ", "ws:idle", text("send", "")), host)).toEqual({
    type: "command_result",
    content: { id: " ", ok: false, error: expect.stringMatching(/\S/) },
  });
  expect(calls).toHaveLength(4);
});
