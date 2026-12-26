import { AsyncLocalStorage } from "node:async_hooks";
import { currentLease, runWithoutLease } from "./action-queue-lease";

const insideSlowStep = new AsyncLocalStorage<{ running: boolean }>();
const laneTails = new Map<string, Promise<void>>();

export async function outsideActionQueue<T>(lane: string, work: () => Promise<T>): Promise<T> {
  if (insideSlowStep.getStore()?.running === true) {
    return work();
  }
  const lease = currentLease();
  const previous = laneTails.get(lane) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => mine);
  laneTails.set(lane, tail);
  const token = { running: true };
  try {
    lease?.pause();
    await previous;
    return await runWithoutLease(() => insideSlowStep.run(token, work));
  } finally {
    token.running = false;
    release();
    if (laneTails.get(lane) === tail) {
      laneTails.delete(lane);
    }
    await lease?.resume();
  }
}
