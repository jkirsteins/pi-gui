import { expect, test } from "@playwright/test";
import { createEmptyDesktopAppState, type DesktopAppState } from "../../contracts/desktop-state";
import {
  recordActionError,
  withActionErrorScope,
} from "../../electron/application/action-error-scope";
import { SerializedActionQueue } from "../../electron/windows/action-queue";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function request(queue: SerializedActionQueue, action: () => Promise<DesktopAppState>) {
  return withActionErrorScope(() => queue.run(action));
}

test("an error is reported only on the request that caused it", async () => {
  const queue = new SerializedActionQueue();
  const state = createEmptyDesktopAppState();
  const failing = (message: string) => async () => {
    await pause(5);
    recordActionError(message);
    return { ...state, lastError: message };
  };

  const [a, ok, c] = await Promise.all([
    request(queue, failing("boom-A")),
    request(queue, async () => {
      await pause(1);
      return state;
    }),
    request(queue, failing("boom-C")),
  ]);

  expect(a.actionError).toBe("boom-A");
  expect(ok.actionError).toBeUndefined();
  expect(c.actionError).toBe("boom-C");
});

test("a request that changes nothing reports no failure", async () => {
  const queue = new SerializedActionQueue();
  const stale = { ...createEmptyDesktopAppState(), lastError: "earlier failure" };

  const answer = await request(queue, async () => stale);

  expect(answer.lastError).toBe("earlier failure");
  expect(answer.actionError).toBeUndefined();
});

test("an error outside any request is not reported on a request", async () => {
  const queue = new SerializedActionQueue();
  let enterRequest!: () => void;
  const requestEntered = new Promise<void>((resolve) => {
    enterRequest = resolve;
  });
  const recordedOutside = new Promise<void>((resolve) => {
    setTimeout(() => {
      requestEntered
        .then(() => {
          recordActionError("from a timer");
          resolve();
        })
        .catch(() => undefined);
    }, 0);
  });

  const answer = await request(queue, async () => {
    enterRequest();
    await recordedOutside;
    return createEmptyDesktopAppState();
  });

  expect(answer.actionError).toBeUndefined();
});

test("an error belongs to the window whose open request recorded it", async () => {
  const state = createEmptyDesktopAppState();
  let ownerInside: number | undefined;
  let ownerLate: number | undefined = -1;
  let resolveLate!: () => void;
  const late = new Promise<void>((resolve) => {
    resolveLate = resolve;
  });

  const answer = await withActionErrorScope(async () => {
    ownerInside = recordActionError("inside");
    setTimeout(() => {
      ownerLate = recordActionError("late");
      resolveLate();
    }, 10);
    return state;
  }, 7);
  await late;
  const ownerOutside = recordActionError("outside");

  expect(ownerInside).toBe(7);
  expect(ownerLate).toBeUndefined();
  expect(ownerOutside).toBeUndefined();
  expect(answer.actionError).toBe("inside");
});
