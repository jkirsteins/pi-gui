import { isTopLevel, pauseTreeOf, type PauseTopology, type ThreadRef } from "./pause-tree";

export interface TreeStopHost {
  topology(): PauseTopology;
  /** What Stop does today for the thread the user stops: close questions, end the run, drop the queue. */
  stopTop(ref: ThreadRef): Promise<void>;
  /** stop_child_thread's steps: forget the parent's notice, drop a waiting start, and stop the run and queue if busy. */
  stopBelow(ref: ThreadRef): Promise<void>;
}

/** Stops a top-level thread and every thread below it; refuses a sub-thread with no host call. */
export async function stopTree(host: TreeStopHost, ref: ThreadRef): Promise<"stopped" | "refused"> {
  const topology = host.topology();
  if (!isTopLevel(topology, ref)) return "refused";
  const [top, ...below] = pauseTreeOf(topology, ref);
  await Promise.all([host.stopTop(top!), ...below.map((thread) => host.stopBelow(thread))]);
  return "stopped";
}
