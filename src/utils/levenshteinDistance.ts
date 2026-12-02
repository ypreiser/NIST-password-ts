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

/** Reusable work buffers for {@link boundedWindowDistance}. */
export type DistanceBuffers = { previous: Int32Array; current: Int32Array };

/**
 * Allocates work buffers for terms of up to `termLength` symbols. Create them
 * once per term and pass them to every {@link boundedWindowDistance} call.
 */
export function createDistanceBuffers(termLength: number): DistanceBuffers {
  return {
    previous: new Int32Array(termLength + 1),
    current: new Int32Array(termLength + 1),
  };
}

/**
 * Threshold-bounded Levenshtein distance between `term` and the window of
 * `text` that starts at `start` and has the same length as `term`.
 *
 * Only cells within `maxDistance` of the diagonal are initialized and computed,
 * and the scan stops as soon as no cell in a row can stay within the threshold.
 * The cost is O(rows visited * maxDistance), at most O(term.length *
 * maxDistance), and no memory is allocated when `buffers` is supplied.
 *
 * @param buffers - Work buffers from {@link createDistanceBuffers}, sized for at
 * least `term.length`. Their previous contents are irrelevant.
 * @returns The exact distance when it is <= maxDistance, otherwise a value
 * greater than maxDistance (the exact distance is not computed).
 */
export function boundedWindowDistance(
  text: readonly string[],
  start: number,
  term: readonly string[],
  maxDistance: number,
  buffers: DistanceBuffers = createDistanceBuffers(term.length)
): number {
  const length = term.length;
  if (!(maxDistance >= 0)) return Infinity; // negative or NaN threshold: nothing matches
  if (length === 0) return 0;
  // Equal-length sequences are never more than `length` edits apart
  const limit = Math.min(Math.floor(maxDistance), length);

  const tooFar = limit + 1;
  let previousRow = buffers.previous;
  let currentRow = buffers.current;

  // Row 0, active band only: columns 0..limit, plus one "too far" guard cell
  for (let j = 0; j <= limit; j++) {
    previousRow[j] = j;
  }
  if (limit < length) previousRow[limit + 1] = tooFar;

  for (let i = 1; i <= length; i++) {
    const from = Math.max(1, i - limit);
    const to = Math.min(length, i + limit);
    // Guard cells just outside the band count as "too far". Every cell read
    // below was written during this call, so stale buffer contents never leak.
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
