import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { PhoneUploads } from "../../electron/remote/phone-uploads";
import { session, stateOf } from "./phone-fake-host";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function png(size: number, marked = false): Buffer {
  const bytes = Buffer.alloc(size);
  for (let index = 0; index < size; index += 1) bytes[index] = (index * 31 + 7) % 251;
  Buffer.from(PNG_SIGNATURE).copy(bytes);
  if (marked) bytes[20] = 0xee;
  return bytes;
}

async function rig(writeFile?: (file: string, bytes: Buffer) => Promise<void>) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "phone-uploads-"));
  const root = path.join(dir, "remote-uploads");
  const sent: Message[] = [];
  const uploads = new PhoneUploads({
    root,
    snapshot: () =>
      stateOf([
        session("idle", "Idle"),
        session("gone", "Gone", { archivedAt: "2026-09-21T13:00:00.000Z" }),
      ]),
    measure: (bytes) =>
      bytes[20] === 0xee ? { width: 8193, height: 10 } : { width: 100, height: 100 },
    send: (message) => sent.push(message),
    ...(writeFile ? { writeFile } : {}),
  });
  const results = () =>
    sent.flatMap((message) => (message.type === "upload_result" ? [message.content] : []));
  const answered = async (upload: string) => {
    for (let tries = 0; tries < 400; tries += 1) {
      if (results().some((result) => result.upload === upload)) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`no answer for ${upload}`);
  };
  const send = async (
    upload: string,
    command: string,
    thread: string,
    kind: "image" | "file",
    name: string,
    bytes: Buffer,
    declared = bytes.length,
  ) => {
    uploads.start({ upload, command, thread, kind, name, size: declared });
    for (let offset = 0; offset < bytes.length; offset += 48000) {
      uploads.chunk({
        upload,
        offset,
        data: bytes.subarray(offset, offset + 48000).toString("base64"),
      });
    }
    await answered(upload);
  };
  const files = async (folder: string) =>
    (await fs.readdir(path.join(root, folder)).catch(() => [])).sort();
  return { dir, root, sent, uploads, results, answered, send, files };
}

test("uploads are put back together and checked like the composer, and an invalid one leaves nothing", async () => {
  const { dir, sent, uploads, results, send, files } = await rig();
  const idle = "ws:idle";

  await send("c1-0", "c1", idle, "image", "a.png", png(960000));
  const acks = sent.flatMap((message) => (message.type === "upload_ack" ? [message.content] : []));
  expect(acks).toEqual([
    { upload: "c1-0", received: 384000 },
    { upload: "c1-0", received: 768000 },
  ]);
  expect(results()).toEqual([{ upload: "c1-0", ok: true }]);
  expect(sent.length).toBe(3);
  const taken = await uploads.take("c1", idle, ["c1-0"]);
  if (!("attachments" in taken)) throw new Error(taken.error);
  const held = taken.attachments[0];
  if (held?.kind !== "image") throw new Error("expected an image");
  expect(held.mimeType).toBe("image/png");
  expect(Buffer.from(held.data, "base64").equals(png(960000))).toBe(true);

  const heic = Buffer.concat([
    Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]),
    Buffer.alloc(40),
  ]);
  await send("u-heic", "c1", idle, "image", "heic.png", heic);
  await send("u-big", "c1", idle, "image", "big.png", Buffer.alloc(0), 10485761);
  const tenMb = png(10485760);
  for (const n of [1, 2, 3]) await send(`u-c2-${n}`, "c2", idle, "image", `m${n}.png`, tenMb);
  await send("u-c2-4", "c2", idle, "image", "m4.png", png(12));
  await send("u-marked", "c3", idle, "image", "marked.png", png(100, true));
  await send("u-file", "c3", idle, "file", "huge.bin", Buffer.alloc(0), 26214401);
  uploads.start({
    upload: "u-off",
    command: "c3",
    thread: idle,
    kind: "file",
    name: "off.bin",
    size: 100,
  });
  uploads.chunk({ upload: "u-off", offset: 5, data: Buffer.alloc(10).toString("base64") });
  uploads.start({
    upload: "u-b64",
    command: "c3",
    thread: idle,
    kind: "file",
    name: "b64.bin",
    size: 10,
  });
  uploads.chunk({ upload: "u-b64", offset: 0, data: "!!!!" });
  uploads.start({
    upload: "u-over",
    command: "c3",
    thread: idle,
    kind: "file",
    name: "over.bin",
    size: 10,
  });
  uploads.chunk({ upload: "u-over", offset: 0, data: Buffer.alloc(20).toString("base64") });
  await send("u-nothread", "c3", "ws:nope", "file", "x.bin", Buffer.alloc(0), 5);
  await send("u-gone", "c3", "ws:gone", "file", "y.bin", Buffer.alloc(0), 5);
  const before = sent.length;
  uploads.start({
    upload: "a/b",
    command: "c3",
    thread: idle,
    kind: "file",
    name: "z.bin",
    size: 5,
  });
  expect(sent.length).toBe(before);

  const byId = new Map(results().map((result) => [result.upload, result]));
  for (const id of ["u-c2-1", "u-c2-2", "u-c2-3"])
    expect(byId.get(id)).toEqual({ upload: id, ok: true });
  const error = (id: string) => byId.get(id)?.error;
  expect(error("u-heic")).toBe(
    "heic.png: Image type is not supported. Use PNG, JPEG, GIF or WebP.",
  );
  expect(error("u-big")).toBe("big.png: Image is larger than 10 MB.");
  expect(error("u-c2-4")).toBe("m4.png: Images together are larger than 30 MB.");
  expect(error("u-marked")).toBe("marked.png: Image is larger than 8192 pixels.");
  expect(error("u-file")).toBe("huge.bin: File is larger than 25 MB.");
  expect(error("u-off")).toBe("off.bin: The upload was interrupted. Send again.");
  expect(error("u-b64")).toBe("b64.bin: The upload was interrupted. Send again.");
  expect(error("u-over")).toBe("over.bin: The upload was interrupted. Send again.");
  expect(error("u-nothread")).toBe("x.bin: Unknown thread");
  expect(error("u-gone")).toBe("y.bin: The thread is archived");
  expect(results().length).toBe(14);

  expect(await files("")).toEqual([]);
  expect(await files(".incoming")).toEqual([]);
  await uploads.dispose();
  await fs.rm(dir, { recursive: true, force: true });
});

test("phone files land in the thread's folder with safe, unique names only when the message is sent", async () => {
  const { dir, root, uploads, send, files, answered } = await rig();
  const idle = "ws:idle";
  const longName = `${"x".repeat(300)}.md`;
  const names = [
    "../../evil.txt",
    "notes.txt",
    "notes.txt",
    "a/b\\c:d.txt",
    "..",
    ".hidden",
    longName,
  ];
  const ids = names.map((_, index) => `c1-${index}`);
  const contents = names.map((_, index) => Buffer.from(`content ${index}`));
  for (const [index, name] of names.entries()) {
    await send(ids[index]!, "c1", idle, "file", name, contents[index]!);
  }
  await expect(fs.access(path.join(root, "ws_idle"))).rejects.toThrow();
  expect(await files(".incoming")).toHaveLength(7);

  const taken = await uploads.take("c1", idle, ids);
  if (!("attachments" in taken)) throw new Error(taken.error);
  const expectedLong = `${"x".repeat(97)}.md`;
  expect(await files("ws_idle")).toEqual(
    [
      "evil.txt",
      "notes.txt",
      "notes (2).txt",
      "c_d.txt",
      "attachment",
      "hidden",
      expectedLong,
    ].sort(),
  );
  expect(taken.attachments.map((attachment) => attachment.name)).toEqual([
    "evil.txt",
    "notes.txt",
    "notes (2).txt",
    "c_d.txt",
    "attachment",
    "hidden",
    expectedLong,
  ]);
  for (const [index, attachment] of taken.attachments.entries()) {
    if (attachment.kind !== "file") throw new Error("expected a file");
    expect(attachment.mimeType).toBe("application/octet-stream");
    expect(attachment.sizeBytes).toBe(contents[index]!.length);
    expect(path.isAbsolute(attachment.fsPath)).toBe(true);
    expect(attachment.fsPath).toBe(path.join(root, "ws_idle", attachment.name));
    expect(await fs.readFile(attachment.fsPath)).toEqual(contents[index]);
  }
  expect(await uploads.take("c1", idle, ids)).toEqual({
    error: "An attachment is missing. Send again.",
  });
  expect(await files(".incoming")).toEqual([]);

  await send("c2-0", "c2", idle, "file", "two.txt", Buffer.from("two"));
  expect(await files(".incoming")).toHaveLength(1);
  uploads.start({
    upload: "c3-0",
    command: "c3",
    thread: idle,
    kind: "file",
    name: "three.txt",
    size: 5,
  });
  expect(await files(".incoming")).toEqual([]);

  uploads.chunk({ upload: "c3-0", offset: 0, data: Buffer.from("three").toString("base64") });
  await answered("c3-0");
  expect(await files(".incoming")).toHaveLength(1);
  await uploads.dispose();
  expect(await files(".incoming")).toEqual([]);
  expect(await fs.readdir(dir)).toEqual(["remote-uploads"]);
  await fs.rm(dir, { recursive: true, force: true });
});

test("dispose waits for a file that is still being written", async () => {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  const { dir, uploads, files } = await rig(async (file, bytes) => {
    await fs.writeFile(file, bytes, { flag: "wx" });
    await gate;
  });
  uploads.start({
    upload: "c1-0",
    command: "c1",
    thread: "ws:idle",
    kind: "file",
    name: "a.txt",
    size: 3,
  });
  uploads.chunk({ upload: "c1-0", offset: 0, data: Buffer.from("abc").toString("base64") });
  for (let tries = 0; tries < 400 && (await files(".incoming")).length === 0; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  expect(await files(".incoming")).toHaveLength(1);
  let settled = false;
  const done = uploads.dispose().then(() => {
    settled = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  expect(settled).toBe(false);
  open();
  await done;
  expect(await files(".incoming")).toEqual([]);
  await fs.rm(dir, { recursive: true, force: true });
});

test("dropping a command ends its upload that is still arriving or being written", async () => {
  const interrupted = (upload: string) => ({
    upload,
    ok: false,
    error: "a.txt: The upload was interrupted. Send again.",
  });
  const first = await rig();
  first.uploads.start({ upload: "c7-0", command: "c7", kind: "file", name: "a.txt", size: 10 });
  first.uploads.chunk({ upload: "c7-0", offset: 0, data: Buffer.alloc(5, 1).toString("base64") });
  first.uploads.drop("c7");
  expect(first.results()).toEqual([interrupted("c7-0")]);
  first.uploads.chunk({ upload: "c7-0", offset: 5, data: Buffer.alloc(5, 1).toString("base64") });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(first.results()).toEqual([interrupted("c7-0")]);
  await fs.rm(first.dir, { recursive: true, force: true });

  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  let called!: () => void;
  const writing = new Promise<void>((resolve) => {
    called = resolve;
  });
  let written!: () => void;
  const wrote = new Promise<void>((resolve) => {
    written = resolve;
  });
  const second = await rig(async (file, bytes) => {
    called();
    await gate;
    await fs.writeFile(file, bytes, { flag: "wx" });
    written();
  });
  second.uploads.start({ upload: "c8-0", command: "c8", kind: "file", name: "b.txt", size: 3 });
  second.uploads.chunk({ upload: "c8-0", offset: 0, data: Buffer.alloc(3, 2).toString("base64") });
  await writing;
  second.uploads.drop("c8");
  open();
  await wrote;
  for (let tries = 0; tries < 400; tries += 1) {
    if ((await second.files(".incoming")).length === 0) break;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  expect(await second.files(".incoming")).toEqual([]);
  expect(second.results()).toEqual([
    { upload: "c8-0", ok: false, error: "b.txt: The upload was interrupted. Send again." },
  ]);
  expect(await second.uploads.takeForStart("c8", "P1", ["c8-0"])).toEqual({
    error: "An attachment is missing. Send again.",
  });
  await fs.rm(second.dir, { recursive: true, force: true });
});
