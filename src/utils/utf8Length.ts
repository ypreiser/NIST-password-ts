// src\utils\utf8Length.ts
/**
 * Number of Unicode code points in the string. Counts in place: no array
 * proportional to the input is allocated.
 */
export function getUtf8Length(input: string): number {
  let length = 0;
  for (const _symbol of input) {
    length++;
  }
  return length;
}
