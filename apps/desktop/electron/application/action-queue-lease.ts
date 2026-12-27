import { AsyncLocalStorage } from "node:async_hooks";

export interface ActionQueueLease {
  pause(): void;
  resume(): Promise<void>;
  readonly active: boolean;
}

const leaseScope = new AsyncLocalStorage<ActionQueueLease>();

export function runWithLease<T>(lease: ActionQueueLease, action: () => Promise<T>): Promise<T> {
  return leaseScope.run(lease, action);
}

export function runWithoutLease<T>(work: () => Promise<T>): Promise<T> {
  return leaseScope.exit(work);
}

export function currentLease(): ActionQueueLease | undefined {
  const lease = leaseScope.getStore();
  return lease?.active ? lease : undefined;
}
