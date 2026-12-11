interface BaseSyncCounts {
  readonly base: string;
  readonly upstream: string;
  readonly ahead: number;
  readonly behind: number;
}

const commits = (count: number) => (count === 1 ? "1 commit" : `${count} commits`);

export function baseSyncSentence({ base, upstream, ahead, behind }: BaseSyncCounts): string {
  if (ahead === 0 && behind === 0) return `Up to date with ${upstream}.`;
  if (behind === 0) return `${base} has ${commits(ahead)} not pushed to ${upstream}.`;
  if (ahead === 0) return `${upstream} has ${commits(behind)} not in your local ${base}.`;
  return `${base} and ${upstream} have diverged. ${base} has ${commits(ahead)} not pushed, and ${upstream} has ${commits(behind)} not in your local ${base}.`;
}
