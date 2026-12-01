const RUN_GAP_MS = 5 * 60 * 1000;

export type RunInfo = { runStart: boolean; runEnd: boolean };

/*
  Groups consecutive messages from the same person (sent within five minutes of each other) into
  "runs", the way Messenger does: the first message of a run gets the name, the last gets the
  avatar and the time, and the bubbles in between join up.
*/
export function chatRuns<T>(items: T[], sender: (item: T) => string, sentAt: (item: T) => string): RunInfo[] {
  const joins = (a: T, b: T) => sender(a) === sender(b) && Math.abs(new Date(sentAt(b)).getTime() - new Date(sentAt(a)).getTime()) <= RUN_GAP_MS;
  return items.map((item, index) => ({
    runStart: index === 0 || !joins(items[index - 1], item),
    runEnd: index === items.length - 1 || !joins(item, items[index + 1]),
  }));
}
