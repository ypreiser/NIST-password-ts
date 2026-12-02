/**
 * Levenshtein distance between two sequences of already-split symbols
 * (e.g. Unicode code points). No normalization is applied.
 */
export function levenshteinDistanceOfSymbols(
  a: readonly string[],
  b: readonly string[]
): number {
  // Early returns if one of the sequences is empty.
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  // To optimize memory, ensure that `shorter` is the shorter sequence.
  const [longer, shorter] = a.length < b.length ? [b, a] : [a, b];

  const previousRow: number[] = Array.from({ length: shorter.length + 1 }, (_, j) => j);
  const currentRow: number[] = new Array(shorter.length + 1);

  for (let i = 1; i <= longer.length; i++) {
    currentRow[0] = i;
    for (let j = 1; j <= shorter.length; j++) {
      const substitutionCost = longer[i - 1] === shorter[j - 1] ? 0 : 1;
      currentRow[j] = Math.min(
        previousRow[j] + 1,              // deletion
        currentRow[j - 1] + 1,             // insertion
        previousRow[j - 1] + substitutionCost // substitution
      );
    }
    // Copy currentRow into previousRow for next iteration.
    for (let j = 0; j <= shorter.length; j++) {
      previousRow[j] = currentRow[j];
    }
  }

  return previousRow[shorter.length];
}

/**
 * Threshold-bounded Levenshtein distance between `term` and the window of
 * `text` that starts at `start` and has the same length as `term`.
 *
 * Only cells within `maxDistance` of the diagonal are computed and the scan
 * stops as soon as no cell in a row can stay within the threshold, so the cost
 * is O(term.length * maxDistance) instead of O(term.length ^ 2).
 *
 * @returns The exact distance when it is <= maxDistance, otherwise a value
 * greater than maxDistance (the exact distance is not computed).
 */
export function boundedWindowDistance(
  text: readonly string[],
  start: number,
  term: readonly string[],
  maxDistance: number
): number {
  const length = term.length;
  const limit = Math.floor(maxDistance);
  if (!(limit >= 0)) return Infinity; // negative or NaN threshold: nothing matches
  if (length === 0) return 0;
  const tooFar = limit + 1;
  let previousRow: number[] = new Array(length + 1);
  let currentRow: number[] = new Array(length + 1);
  for (let j = 0; j <= length; j++) {
    previousRow[j] = j <= limit ? j : tooFar;
  }

  for (let i = 1; i <= length; i++) {
    const from = Math.max(1, i - limit);
    const to = Math.min(length, i + limit);
    // Cells just outside the band count as "too far"
    currentRow[from - 1] = from === 1 && i <= limit ? i : tooFar;
    if (to < length) currentRow[to + 1] = tooFar;

    const symbol = text[start + i - 1];
    let rowMinimum = currentRow[from - 1];
    for (let j = from; j <= to; j++) {
      const substitutionCost = symbol === term[j - 1] ? 0 : 1;
      const value = Math.min(
        previousRow[j] + 1, // deletion
        currentRow[j - 1] + 1, // insertion
        previousRow[j - 1] + substitutionCost, // substitution
        tooFar
      );
      currentRow[j] = value;
      if (value < rowMinimum) rowMinimum = value;
    }
    if (rowMinimum > limit) return tooFar;
    [previousRow, currentRow] = [currentRow, previousRow];
  }

  return previousRow[length];
}

export default function levenshteinDistance(a: string, b: string): number {
  // Normalize and split into arrays of Unicode code points.
  const normalizeAndSplit = (str: string): string[] => [...str.normalize('NFC')];
  return levenshteinDistanceOfSymbols(normalizeAndSplit(a), normalizeAndSplit(b));
}
