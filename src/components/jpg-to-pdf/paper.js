const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
export const MARGINS = { none: 0, small: 28, large: 57 }; // points: 0, 1 and 2 cm

/** The page an image becomes, in points, and the blank edge around the picture as fractions of that page. */
export function pageFor({ width, height }, page, margin) {
  if (page === 'fit') return { ratio: width / height, edgeX: 0, edgeY: 0 };
  const [short, long] = PAPER[page];
  const [w, h] = width > height ? [long, short] : [short, long];
  return { ratio: w / h, edgeX: margin / w, edgeY: margin / h };
}
