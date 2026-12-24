/** How many heavy jobs to do at once: one for each processor core to spare, fewer where memory is short. */
export function lanesFor({ hardwareConcurrency: cores = 2, deviceMemory: gigabytes = 4 }) {
  return Math.max(1, Math.min(4, cores - 1, Math.floor(gigabytes / 2)));
}

/** Pictures worked on at the same time have no more pixels than this together. Each takes 4 bytes, often twice. */
const ROOM = 50_000_000;

/**
 * Does `work` for every item, `lanes` at a time.
 * @param {(item) => number | Promise<number>} pixels how large its picture is. One that is larger than ROOM gets a turn alone
 * @param {(item) => Promise<void>} work must not reject
 */
export async function inLanes(items, { lanes, pixels }, work) {
  const running = new Set();
  let used = 0;
  for (const item of items) {
    const needed = await pixels(item);
    while (running.size && (running.size >= lanes || used + needed > ROOM)) await Promise.race(running);
    used += needed;
    const job = work(item).finally(() => {
      running.delete(job);
      used -= needed;
    });
    running.add(job);
  }
  await Promise.all(running);
}
