// src\utils\utf8Length.ts
/**
 * Number of Unicode code points in the string (not UTF-8 bytes, not UTF-16
 * units, not grapheme clusters): "👍" counts as 1, "👍🏾" as 2. Counts in
 * place: no array proportional to the input is allocated.
 */
export function getCodePointLength(input: string): number {
  let length = 0;
  for (const _symbol of input) {
    length++;
  }
  return length;
}

/**
 * @deprecated Use {@link getCodePointLength}. Kept for deep imports; the name
 * was misleading, as the count is in code points, not UTF-8 bytes.
 */
export const getUtf8Length = getCodePointLength;
