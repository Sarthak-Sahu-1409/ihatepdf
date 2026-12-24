/**
 * The PDF that was chosen on the home page, while the page asks what to do with it. Its number goes in the history step,
 * so Back leads from a tool to that question again, and once more to the plain home page. Memory only: a reload clears it.
 */
let chosen = { number: null, file: null };

export function keepChosen(file) {
  chosen = { number: Date.now(), file };
  return chosen.number;
}

export const chosenFile = (number) => (number && number === chosen.number ? chosen.file : null);
