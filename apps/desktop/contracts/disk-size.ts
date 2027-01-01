/** Tasks at or above this size show it on their sidebar row. 1 GB is 10^9 bytes. */
export const HEAVY_TASK_BYTES = 5_000_000_000;

/** A size for people: whole MB below 1 GB, one decimal below 10 GB, else whole GB. */
export function formatDiskSize(bytes: number): string {
  const megabytes = Math.round(bytes / 1e6);
  if (megabytes < 1000) return `${megabytes} MB`;
  const gigabytes = (bytes / 1e9).toFixed(1);
  return Number(gigabytes) < 10 ? `${gigabytes} GB` : `${Math.round(bytes / 1e9)} GB`;
}
