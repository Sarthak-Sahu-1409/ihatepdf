/**
 * Finished PDFs that were passed on to another tool, so the browser's Back button finds them again.
 * Memory only, and only the last few: they can be large.
 */
const kept = new Map(); // result step → { name, blob }

export function keepResult(step, file) {
  kept.delete(step);
  kept.set(step, file);
  if (kept.size > 3) kept.delete(kept.keys().next().value);
}

export const keptResult = (step) => kept.get(step) ?? null;
