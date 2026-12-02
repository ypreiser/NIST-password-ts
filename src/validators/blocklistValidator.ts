// nist-password-validator\src\validators\blocklistValidator.ts
import { boundedWindowDistance } from "../utils/levenshteinDistance";
import { getUtf8Length } from "../utils/utf8Length";

/**
 * Context-free case fold used for blocklist comparison.
 *
 * `String.prototype.toLowerCase` is context-sensitive (Greek capital sigma
 * becomes "ς" at the end of a word and "σ" elsewhere), so lowercasing a whole
 * password can disagree with lowercasing a term on its own. Folding each code
 * point independently (upper, then lower) gives the same result for a symbol
 * wherever it appears, and maps "ς" and "σ" to the same symbol.
 */
function foldForComparison(value: string): string {
  let folded = "";
  for (const symbol of value.normalize("NFC")) {
    for (const upper of symbol.toUpperCase()) {
      folded += upper.toLowerCase();
    }
  }
  return folded.normalize("NFC");
}

/**
 * Validates a password against a blocklist, allowing for fuzzy matching.
 *
 * Uses Levenshtein distance to detect passwords that are too similar to blocked terms,
 * preventing common variations like "p@ssw0rd" when "password" is blocked.
 *
 * @param {string} password - The password to validate.
 * @param {string[] | null | undefined} blocklist - The list of blocked terms.
 * @param {object} [options] - Optional settings to customize validation.
 * @param {number} [options.matchingSensitivity=0.25] - Controls matching strictness based on term length. Default is 0.25 (25%).
 * @param {number} [options.minEditDistance] - Legacy parameter, currently unused. Kept for backward compatibility.
 * @param {number} [options.maxEditDistance=5] - Maximum character differences allowed for fuzzy matches. Default is 5.
 * @param {function} [options.customDistanceCalculator] - Custom function to calculate edit distance.
 * @param {boolean} [options.trimWhitespace=true] - Whether to trim leading/trailing whitespace from blocklist terms. Default is true.
 * @param {number} [options.errorLimit=Infinity] - Maximum number of errors to report. Default is Infinity.
 * @returns {ValidationResult} - An object containing a boolean indicating validity and an array of error messages.
 *
 * @example
 * Exact match detection
 * ```typescript
 * const result = blocklistValidator("password123", ["password", "admin"]);
 * // Returns: {
 * //   isValid: false,
 * //   errors: ['Password contains a substring too similar to: "password".']
 * // }
 * ```
 *
 * @example
 * Fuzzy matching detects variations
 * ```typescript
 * const result = blocklistValidator("p@ssw0rd", ["password"]);
 * // Detects "p@ssw0rd" is similar to "password"
 * // Returns: {
 * //   isValid: false,
 * //   errors: ['Password contains a substring too similar to: "password".']
 * // }
 * ```
 *
 * @example
 * Valid password (no matches)
 * ```typescript
 * const result = blocklistValidator("MySecurePass123", ["password", "admin"]);
 * // Returns: { isValid: true, errors: [] }
 * ```
 */
export function blocklistValidator(
  password: string,
  blocklist: string[] | null | undefined,
  options: {
    matchingSensitivity?: number;
    minEditDistance?: number;
    maxEditDistance?: number;
    customDistanceCalculator?: (term: string, password: string) => number;
    trimWhitespace?: boolean;
    errorLimit?: number;
  } = {}
): { isValid: boolean; errors: string[] } {
  const {
    matchingSensitivity = 0.25,
    maxEditDistance = 5,
    customDistanceCalculator,
    trimWhitespace = true,
    errorLimit = Infinity,
  } = options;

  const errors: string[] = [];

  if (
    !Array.isArray(blocklist) ||
    blocklist.length === 0 ||
    blocklist.every((term) => term === "")
  ) {
    return { isValid: true, errors };
  }

  // Preprocess blocklist: folded term (used for matching) -> term as reported
  const processedBlocklist = new Map<string, string>();
  for (const rawTerm of blocklist) {
    if (rawTerm.trim() === "") continue; // Skip empty strings
    const term = trimWhitespace ? rawTerm.trim() : rawTerm;
    const folded = foldForComparison(term);
    if (!processedBlocklist.has(folded)) {
      processedBlocklist.set(folded, term.toLowerCase());
    }
  }

  // Fold the password ONCE and split it into Unicode code points. All window
  // offsets below are code point offsets, never UTF-16 offsets, so characters
  // outside the BMP (emoji etc.) cannot shift a blocked term out of the windows.
  const foldedPassword = foldForComparison(password);
  const passwordSymbols = [...foldedPassword];

  // Helper: Calculate fuzzy tolerance
  const calculateFuzzyTolerance = (term: string) => {
    if (customDistanceCalculator) {
      return customDistanceCalculator(term, password);
    }
    return Math.max(
      Math.min(
        Math.floor(getUtf8Length(term) * matchingSensitivity),
        maxEditDistance
      ),
      0
    );
  };

  // Helper: Check if a password substring matches a (folded) blocklist term
  const isTermBlocked = (blockedWord: string): boolean => {
    const fuzzyTolerance = calculateFuzzyTolerance(blockedWord);
    const termSymbols = [...blockedWord];
    const termLength = termSymbols.length;

    // Use the blocklist itself for exact matching when bypassing fuzzy matching for short terms
    if (termLength <= fuzzyTolerance) {
      return processedBlocklist.has(blockedWord);
    }

    // No edits allowed: a plain substring search is exact and linear
    if (fuzzyTolerance === 0) {
      return foldedPassword.includes(blockedWord);
    }

    // Threshold-bounded edit distance: O(termLength * tolerance) per window
    const lastStart = passwordSymbols.length - termLength;
    for (let i = 0; i <= lastStart; i++) {
      const distance = boundedWindowDistance(
        passwordSymbols,
        i,
        termSymbols,
        fuzzyTolerance
      );
      if (distance <= fuzzyTolerance) {
        return true;
      }
    }
    return false;
  };

  // Validate against blocklist with early exit on error limit
  for (const [foldedTerm, term] of processedBlocklist) {
    if (isTermBlocked(foldedTerm)) {
      errors.push(`Password contains a substring too similar to: "${term}".`);
      if (errors.length >= errorLimit) {
        break; // Stop further checks when error limit is reached
      }
    }
  }

  return { isValid: errors.length === 0, errors };
}
