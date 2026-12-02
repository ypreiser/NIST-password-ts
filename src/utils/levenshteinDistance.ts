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

export default function levenshteinDistance(a: string, b: string): number {
  // Normalize and split into arrays of Unicode code points.
  const normalizeAndSplit = (str: string): string[] => [...str.normalize('NFC')];
  return levenshteinDistanceOfSymbols(normalizeAndSplit(a), normalizeAndSplit(b));
}
