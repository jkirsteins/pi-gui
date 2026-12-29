import { mkdir, mkdtemp, rm, truncate, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type {
  ImageSource,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import { readImagePage, type ImageAnswer } from "../../electron/remote/phone-images";
import { PhoneImageQueue } from "../../electron/remote/phone-image-queue";
import { PhoneView } from "../../electron/remote/phone-view";
import type { TranscriptMessage } from "../../contracts/timeline-types";
import { fakeClock, fakeHost, session, stateOf } from "./phone-fake-host";

const flush = () => new Promise((resolve) => setImmediate(resolve));
const LIMIT = 65519;

function png(size: number): Buffer {
  const bytes = Buffer.alloc(size, 7);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  return bytes;
}

const row = (kind: string, extra: Record<string, unknown>) =>
  ({
    kind,
    id: `${kind}-${Math.random()}`,
    createdAt: "2026-09-21T12:00:00.000Z",
    ...extra,
  }) as unknown as TranscriptMessage;

test("image requests get pages of the open thread's images and image_missing for everything else", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "phone-images-"));
  try {
    const shot = png(100_000);
    const attachment = png(150_000);
    const note = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1996, 3)]);
    const file = (name: string) => path.join(folder, name);
    await writeFile(file("shot.png"), shot);
    await writeFile(file("big.png"), png(5_000_000));
    await writeFile(file("fake.png"), "this is text, not an image");
    await mkdir(file("folder.png"));
    await writeFile(file("note.jpg"), note);
    await writeFile(file("other.png"), png(1000));
    await writeFile(file("tool.png"), png(2000));

    const names = ["shot.png", "big.png", "fake.png", "folder.png", "gone.png"];
    const text = names.map((name) => `![x](${file(name)})`).join("\n");
    const transcript: TranscriptMessage[] = [
      row("message", {
        role: "user",
        text: "look",
        attachments: [
          {
            kind: "image",
            name: "a.png",
            mimeType: "image/png",
            data: attachment.toString("base64"),
          },
        ],
      }),
      row("message", { role: "assistant", text }),
      row("tool", {
        callId: "c",
        toolName: "read",
        label: `Read ${file("tool.png")}`,
        status: "success",
      }),
      row("question", {
        id: "question:q1",
        requestId: "q1",
        question: { kind: "confirm", title: "Approve", message: `![n](${file("note.jpg")})` },
      }),
    ];
    const time = fakeClock();
    const dialog = { kind: "confirm", requestId: "q1", title: "Approve", message: "m" };
    const fake = fakeHost(
      stateOf([session("t", "T")], {
        sessionExtensionUiBySession: {
          "ws:t": { statuses: [], widgets: [], notices: [], pendingDialogs: [dialog] },
        },
      } as never),
      time.at,
    );
    fake.transcripts.set("ws:t", transcript);
    const view = new PhoneView({ ...fake.host, phoneVersion: 17 }, time.clock);
    view.receive({ type: "subscribe", content: { thread: "ws:t" } });
    await flush();
    let attempts = 0;
    let lastAttempt = 0;
    const ask = async (image: ImageSource, offset: number, thread = "ws:t") => {
      const before = fake.sent.length;
      attempts += 1;
      lastAttempt = attempts;
      view.receive({
        type: "image_request",
        content: { thread, image, offset, attempt: attempts },
      });
      for (let wait = 0; wait < 200 && fake.sent.length === before; wait += 1) {
        await new Promise((resolve) => setTimeout(resolve, thread === "ws:t" ? 10 : 1));
      }
      return fake.sent.slice(before).map((entry) => entry.message);
    };
    const download = async (image: ImageSource, expected: Buffer) => {
      const parts: Buffer[] = [];
      let offset = 0;
      while (offset < expected.length) {
        const answers = await ask(image, offset);
        expect(answers).toHaveLength(1);
        const page = answers[0] as Message;
        if (page.type !== "image_page") throw new Error(`expected a page, got ${page.type}`);
        expect(Buffer.byteLength(JSON.stringify(page), "utf8")).toBeLessThanOrEqual(LIMIT);
        expect(page.content.total).toBe(expected.length);
        expect(page.content.offset).toBe(offset);
        expect(page.content.attempt).toBe(lastAttempt);
        const bytes = Buffer.from(page.content.data, "base64");
        expect(bytes.length).toBeGreaterThan(0);
        parts.push(bytes);
        offset += bytes.length;
      }
      expect(Buffer.concat(parts).equals(expected)).toBe(true);
    };
    await download({ type: "attachment", content: { entry: 0, index: 0 } }, attachment);
    await download({ type: "file", content: { path: file("shot.png") } }, shot);
    await download({ type: "file", content: { path: file("note.jpg") } }, note);

    const missing: ImageSource[] = [
      { type: "attachment", content: { entry: 1, index: 0 } },
      { type: "attachment", content: { entry: 0, index: 1 } },
      { type: "file", content: { path: file("big.png") } },
      { type: "file", content: { path: file("fake.png") } },
      { type: "file", content: { path: file("folder.png") } },
      { type: "file", content: { path: file("gone.png") } },
      { type: "file", content: { path: file("other.png") } },
      { type: "file", content: { path: file("tool.png") } },
      { type: "file", content: { path: "//host/share/x.png" } },
    ];
    for (const image of missing) {
      expect(await ask(image, 0)).toEqual([
        {
          type: "image_missing",
          content: { thread: "ws:t", image, offset: 0, attempt: lastAttempt },
        },
      ]);
    }
    const shotImage: ImageSource = { type: "file", content: { path: file("shot.png") } };
    expect(await ask(shotImage, 100_000)).toEqual([
      {
        type: "image_missing",
        content: { thread: "ws:t", image: shotImage, offset: 100_000, attempt: lastAttempt },
      },
    ]);
    expect(await ask(shotImage, 0, "ws:other")).toEqual([]);
    view.dispose();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

type PageContent = Extract<Message, { type: "image_page" }>["content"];

/** A phone at version 18 subscribed to a thread whose reply is `text`. */
async function openThread(text: string) {
  const time = fakeClock();
  const fake = fakeHost(stateOf([session("t", "T")]), time.at);
  fake.transcripts.set("ws:t", [row("message", { role: "assistant", text })]);
  const view = new PhoneView({ ...fake.host, phoneVersion: 18 }, time.clock);
  view.receive({ type: "subscribe", content: { thread: "ws:t" } });
  await flush();
  let attempts = 0;
  const request = (image: ImageSource, offset: number, large = false) => {
    attempts += 1;
    view.receive({
      type: "image_request",
      content: {
        thread: "ws:t",
        image,
        offset,
        attempt: attempts,
        ...(large ? { large: true } : {}),
      },
    });
  };
  const ask = async (image: ImageSource, offset: number, large = false): Promise<Message> => {
    const before = fake.sent.length;
    request(image, offset, large);
    await expect
      .poll(
        () => {
          time.advanceTo(time.at() + 100);
          return fake.sent.length > before;
        },
        { intervals: [1] },
      )
      .toBe(true);
    expect(fake.sent.length).toBe(before + 1);
    return (fake.sent[before] as { message: Message }).message;
  };
  const askPage = async (image: ImageSource, offset: number, large = false) => {
    const answer = await ask(image, offset, large);
    if (answer.type !== "image_page") throw new Error(`expected a page, got ${answer.type}`);
    return answer.content as PageContent;
  };
  return { time, fake, view, request, ask, askPage };
}

const fileImage = (filePath: string): ImageSource => ({
  type: "file",
  content: { path: filePath },
});

const gif = (size: number): Buffer => {
  const bytes = Buffer.alloc(size, 9);
  bytes.write("GIF89a");
  return bytes;
};

test("a large image sends its size first and its pages when asked", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "phone-images-"));
  try {
    const animation = gif(5_000_000);
    const moving = path.join(folder, "moving.gif");
    const huge = path.join(folder, "huge.gif");
    const unnamed = path.join(folder, "unnamed.gif");
    await writeFile(moving, animation);
    await writeFile(unnamed, animation);
    await writeFile(huge, gif(6));
    await truncate(huge, 3 * 1024 ** 3);
    const phone = await openThread(`![a](${moving}) ![b](${huge})`);

    for (const [file, total] of [
      [moving, animation.length],
      [huge, 3 * 1024 ** 3],
    ] as const) {
      const page = await phone.askPage(fileImage(file), 0);
      expect(page).toMatchObject({ offset: 0, total, data: "" });
    }

    const parts: Buffer[] = [];
    let offset = 0;
    while (offset < animation.length) {
      const page = await phone.askPage(fileImage(moving), offset, true);
      expect(page).toMatchObject({ offset, total: animation.length });
      const bytes = Buffer.from(page.data, "base64");
      parts.push(bytes);
      offset += bytes.length;
    }
    expect(Buffer.concat(parts).equals(animation)).toBe(true);
    expect(new Set(parts.slice(0, -1).map((part) => part.length)).size).toBe(1);

    const started = Date.now();
    const far = await phone.askPage(fileImage(huge), 3_000_000_000, true);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(far.total).toBe(3 * 1024 ** 3);
    expect(Buffer.from(far.data, "base64").length).toBe(parts[0]?.length);

    expect((await phone.ask(fileImage(unnamed), 0, true)).type).toBe("image_missing");
    phone.view.dispose();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("forty page requests are answered in order while a state change goes out at once", async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), "phone-images-"));
  try {
    const file = path.join(folder, "moving.gif");
    await writeFile(file, gif(3_000_000));
    const phone = await openThread(`![a](${file})`);
    const image = fileImage(file);
    const room = Buffer.from((await phone.askPage(image, 0)).data, "base64").length;
    // Fill the bucket again, then stop the clock.
    phone.time.advanceTo(phone.time.at() + 10_000);
    const before = phone.fake.sent.length;
    const sent = () => phone.fake.sent.slice(before).map((entry) => entry.message);
    const offsets = () =>
      sent().flatMap((message) => (message.type === "image_page" ? [message.content.offset] : []));
    const wanted = Array.from({ length: 40 }, (_, page) => page * room);
    for (const offset of wanted) phone.request(image, offset);
    await expect.poll(() => offsets().length).toBe(32);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(offsets()).toEqual(wanted.slice(0, 32));

    phone.fake.setState(stateOf([session("t", "Renamed")]));
    // Less than the 33 ms of one more page.
    phone.time.advanceTo(phone.time.at() + 20);
    await expect.poll(() => sent().some((message) => message.type === "state_change")).toBe(true);
    expect(offsets()).toHaveLength(32);

    const paced = phone.time.at();
    for (let elapsed = 0; elapsed < 500 && offsets().length < 40; elapsed += 10) {
      phone.time.advanceTo(phone.time.at() + 10);
      await new Promise((resolve) => setTimeout(resolve, 20));
      // Never more than the clock has earned, however slow the reads are; 20 ms were earned before.
      const earned = Math.floor(((phone.time.at() - paced + 20) * 30) / 1000);
      expect(offsets().length - 32).toBeLessThanOrEqual(earned);
    }
    expect(offsets()).toEqual(wanted);
    // 8 pages at 30 a second, less the 20 ms already earned.
    expect(phone.time.at() - paced).toBeGreaterThanOrEqual(240);
    phone.view.dispose();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("page 0 is the bytes whose signature was checked", async () => {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  let reads = 0;
  const handle = {
    stat: async () => ({ isFile: () => true, size: 3000 }),
    read: async (buffer: Buffer, offset: number, length: number) => {
      buffer.fill(0, offset, offset + length);
      if (reads === 0) Buffer.from(signature).copy(buffer, offset);
      else Buffer.from("not an image").copy(buffer, offset);
      reads += 1;
      return { bytesRead: length, buffer };
    },
  };
  const page = await readImagePage(handle as never, 0, 3000);
  expect(page?.bytes.subarray(0, 8)).toEqual(Buffer.from(signature));
});

test("a page read that waits lets no more than 32 pages out at once", async () => {
  const time = fakeClock();
  const sent: number[] = [];
  const queue = new PhoneImageQueue((message) => {
    if (message.type === "image_page") sent.push(message.content.offset);
  }, time.clock);
  let release = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  for (let index = 0; index < 40; index += 1) {
    const answer: ImageAnswer = async () => {
      if (index === 0) await waiting;
      return {
        type: "image_page",
        content: {
          thread: "ws:t",
          image: fileImage("/tmp/a.png"),
          offset: index,
          total: 40,
          data: "",
          attempt: 1,
        },
      };
    };
    queue.add("a", async () => answer);
  }
  for (let turn = 0; turn < 5; turn += 1) await flush();
  time.advanceTo(2000);
  release();
  for (let turn = 0; turn < 5; turn += 1) await flush();
  const upTo = (count: number) => Array.from({ length: count }, (_, index) => index);
  expect(sent).toEqual(upTo(32));

  time.advanceTo(3000);
  for (let turn = 0; turn < 5; turn += 1) await flush();
  expect(sent.length).toBeLessThanOrEqual(62);
  expect(sent).toEqual(upTo(sent.length));
  queue.dispose();
});
