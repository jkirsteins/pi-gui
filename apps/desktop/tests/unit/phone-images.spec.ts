import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type {
  ImageSource,
  Message,
} from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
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
    const view = new PhoneView(fake.host, time.clock);
    view.receive({ type: "subscribe", content: { thread: "ws:t" } });
    await flush();
    const ask = async (image: ImageSource, offset: number, thread = "ws:t") => {
      const before = fake.sent.length;
      view.receive({ type: "image_request", content: { thread, image, offset } });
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
      { type: "file", content: { path: "//host/share/x.png" } },
    ];
    for (const image of missing) {
      expect(await ask(image, 0)).toEqual([
        { type: "image_missing", content: { thread: "ws:t", image } },
      ]);
    }
    const shotImage: ImageSource = { type: "file", content: { path: file("shot.png") } };
    expect(await ask(shotImage, 100_000)).toEqual([
      { type: "image_missing", content: { thread: "ws:t", image: shotImage } },
    ]);
    expect(await ask(shotImage, 0, "ws:other")).toEqual([]);
    view.dispose();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
