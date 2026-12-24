/**
 * Carries files from one page to the next inside the app (landing → tool, or one tool's result → another tool).
 * Memory only: nothing is stored, and a reload clears it.
 */
let pending = null;

export function handOff(files) {
  pending = Array.from(files);
}

/** Returns the waiting files once, then forgets them. */
export function takeHandOff() {
  const files = pending;
  pending = null;
  return files;
}
