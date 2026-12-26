import { expect, test } from "@playwright/test";
import { SerializedActionQueue } from "../../electron/windows/action-queue";
import { outsideActionQueue } from "../../electron/application/slow-step";

test("window actions remain serialized after a failed action", async () => {
  const queue = new SerializedActionQueue();
  const events: string[] = [];
  let releaseFirst: (() => void) | undefined;

  const first = queue.run(
    () =>
      new Promise<void>((resolve) => {
        events.push("first:start");
        releaseFirst = () => {
          events.push("first:end");
          resolve();
        };
      }),
  );
  const second = queue.run(async () => {
    events.push("second");
    throw new Error("expected failure");
  });
  const third = queue.run(async () => {
    events.push("third");
  });

  await expect.poll(() => events).toEqual(["first:start"]);
  releaseFirst?.();
  await first;
  await expect(second).rejects.toThrow("expected failure");
  await third;
  expect(events).toEqual(["first:start", "first:end", "second", "third"]);
});

test("an immediate cancellation is not forced through the window action queue", async () => {
  const queue = new SerializedActionQueue();
  let releaseSubmittedPrompt: (() => void) | undefined;
  const events: string[] = [];

  const submittedPrompt = queue.run(
    () =>
      new Promise<void>((resolve) => {
        events.push("prompt:start");
        releaseSubmittedPrompt = resolve;
      }),
  );
  await expect.poll(() => events).toEqual(["prompt:start"]);

  const cancelImmediately = async () => {
    events.push("cancel");
    releaseSubmittedPrompt?.();
  };
  await cancelImmediately();
  await submittedPrompt;

  expect(events).toEqual(["prompt:start", "cancel"]);
});

test("slow steps of one lane run in order while the queue stays free", async () => {
  const queue = new SerializedActionQueue();
  const events: string[] = [];
  let releaseStep: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    releaseStep = resolve;
  });
  const lease = (name: string) => ({
    onPause: () => events.push(`${name}:pause`),
    onResume: () => events.push(`${name}:resume`),
  });

  const first = queue.run(async () => {
    await outsideActionQueue("W", async () => {
      events.push("1:step-start");
      await held;
      events.push("1:step-end");
    });
    events.push("1:finish");
  }, lease("1"));
  await expect.poll(() => events).toContain("1:step-start");
  const second = queue.run(async () => {
    await outsideActionQueue("W", async () => {
      events.push("2:step-run");
    });
    events.push("2:finish");
  }, lease("2"));
  await queue.run(async () => {
    events.push("3");
  });
  expect(events).toContain("3");
  expect(events).not.toContain("1:step-end");
  expect(events).not.toContain("2:step-run");

  releaseStep?.();
  await Promise.all([first, second]);
  const order = events.filter((event) => /^(1:step-end|2:step-run|1:finish|2:finish)$/.test(event));
  expect(order).toEqual(["1:step-end", "2:step-run", "1:finish", "2:finish"]);

  let nested = false;
  let captured: (() => Promise<void>) | undefined;
  await queue.run(async () => {
    await outsideActionQueue("N", async () => {
      await outsideActionQueue("N", async () => {
        nested = true;
      });
    });
    captured = () => outsideActionQueue("N", async () => undefined);
  });
  expect(nested).toBe(true);

  let releaseQueue: (() => void) | undefined;
  const busy = queue.run(
    () =>
      new Promise<void>((resolve) => {
        releaseQueue = resolve;
      }),
  );
  await expect.poll(() => releaseQueue !== undefined).toBe(true);
  await captured?.();
  releaseQueue?.();
  await busy;
});
