// src/utils/caseFold.ts

// Upper-case then lower-case every code point on its own (no context rules)
const foldOnce = (value: string): string => {
  let folded = "";
  for (const symbol of value) {
    for (const upper of symbol.toUpperCase()) {
      folded += upper.toLowerCase();
    }
  }
  return folded;
};

// Repeat until stable: "ẞ" needs two rounds ("ẞ" -> "ß" -> "ss")
const foldSymbol = (symbol: string): string => {
  let current = symbol;
  for (let round = 0; round < 4; round++) {
    const next = foldOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
};

const ASCII_ONLY = /^[\x00-\x7f]*$/;

/**
 * Case fold for caseless comparison (not for display).
 *
 * `String.prototype.toLowerCase` is not suitable on its own: it is
 * context-sensitive (Greek capital sigma becomes "ς" at the end of a word and
 * "σ" elsewhere) and it keeps distinct symbols that are case variants of each
 * other ("ß", "ẞ" and "SS"). JavaScript has no built-in Unicode case folding,
 * so this folds each code point independently through the built-in full case
 * mappings until the result is stable, then NFC-normalizes.
 *
 * Guarantee (tested for every Unicode code point): a code point, its upper case
 * and its lower case all fold to the same string, wherever they appear, and
 * folding is idempotent. So "ς"/"σ"/"Σ" fold alike, as do "ß"/"ẞ"/"SS".
 */
export function caseFold(value: string): string {
  if (ASCII_ONLY.test(value)) return value.toLowerCase();
  let folded = "";
  for (const symbol of value.normalize("NFC")) {
    folded += symbol <= "\x7f" ? symbol.toLowerCase() : foldSymbol(symbol);
  }
  return folded.normalize("NFC");
}
