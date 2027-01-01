import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";

// jiti, because these modules load the ESM driver package. Uncached, so later specs do not get its copies.
const load = <T>(path: string) =>
  createJiti(__filename, { moduleCache: false }).import(
    join(__dirname, "../../electron", path),
  ) as Promise<T>;

const ref = { workspaceId: "w", sessionId: "s" };

interface Store {
  unsentMessageTaken(sessionRef: typeof ref, messageId: string): Promise<void>;
  flushPersistence(): Promise<void>;
}

for (const held of ["ui-state.json", "the attachment file"]) {
  test(`a quit does not finish while the save of ${held} for a taken message runs`, async () => {
    const { DesktopAppStore } = await load<{ DesktopAppStore: { prototype: object } }>(
      "application/app-store.ts",
    );
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const written: string[] = [];
    let uiStateSaves = 0;
    const store = Object.assign(Object.create(DesktopAppStore.prototype) as Store, {
      sessionState: {
        unsentMessagesBySession: new Map([
          ["w:s", [{ id: "m", text: "hi", attachments: [{ id: "a" }] }]],
        ]),
        composerAttachmentsBySession: new Map(),
      },
      composerAttachmentsRead: new Set(["w:s"]),
      savesBeforeQuit: new Set(),
      schedulePersistUiState: () => undefined,
      // Only the first save, the one that drops the message, is held: the quit's own save is not.
      persistUiState: async () => {
        if (++uiStateSaves === 1 && held === "ui-state.json") await hold;
        written.push("ui-state.json");
      },
      persistComposerAttachments: async () => {
        if (held === "the attachment file") await hold;
        written.push("attachments");
      },
      streamingUiPublisher: { clear: () => undefined },
      initialize: async () => undefined,
      persistScheduledTasks: async () => undefined,
      scriptRuns: { flush: async () => undefined },
      threadPauses: { flush: async () => undefined },
    });

    const save = store.unsentMessageTaken(ref, "m");
    let quit = false;
    const flush = store.flushPersistence().then(() => {
      quit = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(quit).toBe(false);
    release();
    await Promise.all([save, flush]);
    expect(written).toContain("attachments");
  });
}
