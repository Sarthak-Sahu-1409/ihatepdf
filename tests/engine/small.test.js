import { describe, expect, it } from 'vitest';
import { layout } from '../../src/engine/imagesToPdf.js';
import { stampLine } from '../../src/engine/stampLine.js';

describe('layout', () => {
  it.each([[2, 3], [1, 1], [6, 1], [3000, 1], [4000, 3000], [1, 20000]])('gives a %i by %i picture a page of its own shape', (width, height) => {
    const { page } = layout({ width, height }, 'fit');
    expect(Math.min(...page)).toBeGreaterThanOrEqual(0.7);
    expect(Math.max(...page)).toBeLessThanOrEqual(14400);
    if (Math.max(width / height, height / width) < 4800) expect(page[0] / page[1]).toBeCloseTo(width / height, 6);
  });
});

describe('stampLine', () => {
  it.each([
    ['  Top \n secret ', 'Top secret'],
    ['Con\u00adfi\u00addential', 'Confidential'],
    ['\u200b\u2060\ufeff', ''],
    ['\u200d\u200e', ''],
    ['\u{1f469}\u200d\u{1f4bb}', '\u{1f469}\u200d\u{1f4bb}'],
    ['\u0915\u094d\u200d\u0937', '\u0915\u094d\u200d\u0937'],
    [undefined, ''],
  ])('%j becomes %j', (typed, drawn) => expect(stampLine(typed)).toBe(drawn));
});
