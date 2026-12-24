/**
 * Work done a step at a time (a Backlog room going up between frames): get on with it until `done`, or until there
 * are no steps left. True if it got there. A generator that threw has no steps left and never will be `done`, so
 * waiting for `done` alone would hang the page.
 */
export function runUntil(steps: Iterator<unknown>, done: () => boolean): boolean {
  while (!done()) if (steps.next().done) return !!done();
  return true;
}

/** All of it, now: what the steps come to. */
export function finish<T>(steps: Iterator<unknown, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
