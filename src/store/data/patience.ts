/**
 * Wait for `work`, but not for ever: gives up with an error after about `ms`. Time the page spends frozen
 * doesn't count (the Backlog is built while the first requests are out, and on a slow computer a plain timeout
 * runs out before the answer, already here, gets read): each tick counts for one tick, however late it comes.
 */
export function withPatience<T>(work: Promise<T>, ms: number, tick = 250): Promise<T> {
  return new Promise<T>((done, fail) => {
    let left = ms;
    const id = globalThis.setInterval(() => {
      left -= tick;
      if (left > 0) return;
      globalThis.clearInterval(id);
      fail(new Error('slow'));
    }, tick);
    work.then(done, fail).finally(() => globalThis.clearInterval(id));
  });
}
