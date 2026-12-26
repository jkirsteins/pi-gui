import { AsyncResource } from "node:async_hooks";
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
    captured = AsyncResource.bind(() => outsideActionQueue("N", async () => undefined));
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

test("a detached slow step whose action ended does not hold the queue", async () => {
  const queue = new SerializedActionQueue();
  const events: string[] = [];
  let resolveHeld: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    resolveHeld = resolve;
  });
  let resolveB: (() => void) | undefined;
  const bGate = new Promise<void>((resolve) => {
    resolveB = resolve;
  });
  let finishAnow: (() => void) | undefined;
  const finishA = new Promise<void>((resolve) => {
    finishAnow = resolve;
  });
  let aSettled = false;
  const a = queue
    .run(
      async () => {
        outsideActionQueue("D", () => held).catch(() => undefined);
        await finishA;
      },
      {
        onPause: () => events.push("A:pause"),
        onResume: () => events.push(aSettled ? "A:resume-after-end" : "A:resume"),
      },
    )
    .then(() => {
      aSettled = true;
    });
  const b = queue.run(async () => {
    events.push("B:start");
    await bGate;
  });
  await expect.poll(() => events.includes("B:start")).toBe(true);
  resolveHeld?.();
  await new Promise((resolve) => setTimeout(resolve, 20));
  finishAnow?.();
  await a;
  resolveB?.();
  await b;
  const outcome = await Promise.race([
    queue.run(async () => {
      events.push("C");
    }),
    new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 1000)),
  ]);
  expect(outcome).not.toBe("timeout");
  expect(events).toContain("C");
  expect(events).not.toContain("A:resume-after-end");
});

test("a callback made inside a slow step waits for its lane after the step ended", async () => {
  const events: string[] = [];
  let later: (() => Promise<void>) | undefined;
  await outsideActionQueue("L", async () => {
    later = AsyncResource.bind(() =>
      outsideActionQueue("L", async () => {
        events.push("later");
      }),
    );
  });
  let resolveHolder: (() => void) | undefined;
  const holderPromise = new Promise<void>((resolve) => {
    resolveHolder = resolve;
  });
  let holderStarted = false;
  const holder = outsideActionQueue("L", async () => {
    holderStarted = true;
    await holderPromise;
  });
  await expect.poll(() => holderStarted).toBe(true);
  const pending = later?.();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(events).not.toContain("later");
  resolveHolder?.();
  await holder;
  await pending;
  expect(events).toContain("later");
});

test("two detached resumes of one action release their own slots", async () => {
  const queue = new SerializedActionQueue();
  const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
  const actionDone = Promise.withResolvers<void>();
  const queuedDone = Promise.withResolvers<void>();
  const queuedStarted = Promise.withResolvers<void>();
  const slowDone = Promise.withResolvers<void>();
  const slowStarted = Promise.withResolvers<void>();
  let second!: () => Promise<void>;
  const a = queue.run(async () => {
    second = AsyncResource.bind(() => outsideActionQueue("S", async () => {}));
    outsideActionQueue("R", async () => {
      slowStarted.resolve();
      await slowDone.promise;
    }).catch(() => undefined);
    await actionDone.promise;
  });
  await slowStarted.promise;
  const b = queue.run(async () => {
    queuedStarted.resolve();
    await queuedDone.promise;
  });
  await queuedStarted.promise;
  slowDone.resolve();
  await turn();
  second().catch(() => undefined);
  await turn();
  actionDone.resolve();
  await a;
  queuedDone.resolve();
  await b;
  let nextRan = false;
  await Promise.race([
    queue.run(async () => {
      nextRan = true;
    }),
    new Promise<void>((resolve) => setTimeout(resolve, 1000)),
  ]);
  expect(nextRan).toBe(true);
});

const turnOf = () => new Promise<void>((resolve) => setImmediate(resolve));
const withTimeout = <T>(work: Promise<T>) =>
  Promise.race([
    work,
    new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 1000)),
  ]);

test("a pending resume does not take the queue while a newer step is held", async () => {
  const queue = new SerializedActionQueue();
  const startFirst = Promise.withResolvers<void>();
  const endFirst = Promise.withResolvers<void>();
  const startSecond = Promise.withResolvers<void>();
  const beginSecond = Promise.withResolvers<void>();
  const endSecond = Promise.withResolvers<void>();
  const otherStarted = Promise.withResolvers<void>();
  const endOther = Promise.withResolvers<void>();
  let resumed = false;
  const a = queue.run(
    async () => {
      const first = outsideActionQueue("A", async () => {
        startFirst.resolve();
        await endFirst.promise;
      });
      await beginSecond.promise;
      await outsideActionQueue("B", async () => {
        startSecond.resolve();
        await endSecond.promise;
      });
      await first;
    },
    {
      onPause() {},
      onResume() {
        resumed = true;
      },
    },
  );
  await startFirst.promise;
  const b = queue.run(async () => {
    otherStarted.resolve();
    await endOther.promise;
  });
  await otherStarted.promise;
  endFirst.resolve();
  await turnOf();
  beginSecond.resolve();
  await startSecond.promise;
  let quickRan = false;
  const c = queue.run(async () => {
    quickRan = true;
  });
  endOther.resolve();
  await b;
  await turnOf();
  try {
    expect({ quickRan, resumed }).toEqual({ quickRan: true, resumed: false });
  } finally {
    endSecond.resolve();
    expect(await withTimeout(Promise.all([a, c]))).not.toBe("timeout");
  }
  expect(resumed).toBe(true);
});

test("two awaited steps in one action keep the queue free until both end", async () => {
  const queue = new SerializedActionQueue();
  const events: string[] = [];
  const endX = Promise.withResolvers<void>();
  const endY = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  let startedCount = 0;
  const mark = () => {
    startedCount += 1;
    if (startedCount === 2) started.resolve();
  };
  const a = queue.run(
    async () => {
      await Promise.all([
        outsideActionQueue("X", async () => {
          mark();
          await endX.promise;
          events.push("x:end");
        }),
        outsideActionQueue("Y", async () => {
          mark();
          await endY.promise;
          events.push("y:end");
        }),
      ]);
      events.push("after");
    },
    { onPause: () => events.push("pause"), onResume: () => events.push("resume") },
  );
  await started.promise;
  endX.resolve();
  await turnOf();
  expect(await withTimeout(queue.run(async () => void events.push("C")))).not.toBe("timeout");
  endY.resolve();
  expect(await withTimeout(a)).not.toBe("timeout");
  expect(events).toEqual(["pause", "x:end", "C", "y:end", "resume", "after"]);
});

test("an awaited step that ends while a detached step is open waits for the queue", async () => {
  const queue = new SerializedActionQueue();
  const events: string[] = [];
  const endX = Promise.withResolvers<void>();
  const endY = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  let startedCount = 0;
  const mark = () => {
    startedCount += 1;
    if (startedCount === 2) started.resolve();
  };
  const a = queue.run(
    async () => {
      outsideActionQueue("Y", async () => {
        mark();
        await endY.promise;
        events.push("y:end");
      }).catch(() => undefined);
      await outsideActionQueue("X", async () => {
        mark();
        await endX.promise;
        events.push("x:end");
      });
      events.push("after");
    },
    { onPause: () => events.push("pause"), onResume: () => events.push("resume") },
  );
  await started.promise;
  endX.resolve();
  await turnOf();
  expect(await withTimeout(queue.run(async () => void events.push("C")))).not.toBe("timeout");
  expect(events).not.toContain("after");
  endY.resolve();
  expect(await withTimeout(a)).not.toBe("timeout");
  expect(events).toEqual(["pause", "x:end", "C", "y:end", "resume", "after"]);
});

test("a failed resume hook rejects its action and releases the queue", async () => {
  const queue = new SerializedActionQueue();
  const failure = new Error("test resume failure");
  const hookRan = Promise.withResolvers<void>();
  let error: unknown;
  let nextRan = false;
  const a = queue
    .run(() => outsideActionQueue("A", async () => {}), {
      onPause() {},
      onResume() {
        hookRan.resolve();
        throw failure;
      },
    })
    .catch((e: unknown) => {
      error = e;
    });
  await hookRan.promise;
  const b = queue.run(async () => {
    nextRan = true;
  });
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect({ error, nextRan }).toEqual({ error: failure, nextRan: true });
  await Promise.all([a, b]);
});

test("a failed pause hook rejects its action and releases the queue", async () => {
  const queue = new SerializedActionQueue();
  const failure = new Error("test pause failure");
  let error: unknown;
  let nextRan = false;
  let workRan = false;
  await queue
    .run(
      () =>
        outsideActionQueue("P", async () => {
          workRan = true;
        }),
      {
        onPause() {
          throw failure;
        },
        onResume() {},
      },
    )
    .catch((e: unknown) => {
      error = e;
    });
  const b = queue.run(async () => {
    nextRan = true;
  });
  await withTimeout(b);
  expect({ error, nextRan, workRan }).toEqual({ error: failure, nextRan: true, workRan: false });
  expect(await withTimeout(outsideActionQueue("P", async () => "free"))).toBe("free");
});
