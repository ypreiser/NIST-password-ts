import type { ValidationResult } from "../types";
import { issue, validationResult, ValidationIssue } from "../validationResult";
import { containsWithinDistance } from "../utils/levenshteinDistance";
import {
  isValidBlocklist,
  validateBlocklist,
  validateMatchingOptions,
  validateErrorLimit,
  effectiveErrorLimit,
} from "./inputValidator";
import { caseFold } from "../utils/caseFold";
import { getCodePointLength } from "../utils/utf8Length";

/**
 * Validates a password against a blocklist, allowing for fuzzy matching.
 *
 * Uses Levenshtein distance to detect passwords that are too similar to blocked terms,
 * preventing common variations like "p@ssw0rd" when "password" is blocked.
 *
 * The options are validated as `validatePassword` validates them. An invalid
 * blocklist (not an array, or an entry that is not a string), invalid
 * matching options (`NaN`, out of range)
 * or an invalid `errorLimit` (`NaN`, below 1, not a number) make the result
 * invalid, with the configuration errors as the messages. `errorLimit`
 * applies to configuration errors too.
 *
 * @param {string} password - The password to validate.
 * @param {string[] | null | undefined} blocklist - The list of blocked terms.
 * @param {object} [options] - Optional settings to customize validation.
 * @param {number} [options.matchingSensitivity=0.25] - Controls matching strictness based on term length. Default is 0.25 (25%).
 * @param {number} [options.minEditDistance] - Legacy parameter, currently unused. Kept for backward compatibility.
 * @param {number} [options.maxEditDistance=5] - Maximum character differences allowed for fuzzy matches. Default is 5.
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
 * //   errorCodes: ["BLOCKLIST_MATCH"],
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
 * //   errorCodes: ["BLOCKLIST_MATCH"],
 * //   errors: ['Password contains a substring too similar to: "password".']
 * // }
 * ```
 *
 * @example
 * Valid password (no matches)
 * ```typescript
 * const result = blocklistValidator("MySecurePass123", ["password", "admin"]);
 * // Returns: { isValid: true, errorCodes: [], errors: [] }
 * ```
 */
export function blocklistValidator(
  password: string,
  blocklist: readonly string[] | null | undefined,
  options: BlocklistOptions = {}
): ValidationResult {
  // The same configuration rules as validatePassword and PasswordValidator.
  // JavaScript callers and configuration loaded at runtime can pass anything:
  // invalid configuration is reported, never thrown and never ignored.
  const configErrors = [
    ...validateBlocklist(blocklist),
    ...validateMatchingOptions(options),
    ...validateErrorLimit(options.errorLimit),
  ];
  if (configErrors.length > 0) {
    // errorLimit limits the messages, never validity. An invalid limit is
    // itself one of the errors, and then no limit applies.
    return validationResult(configErrors.slice(0, effectiveErrorLimit(options.errorLimit)));
  }
  return validationResult(matchBlocklist(password, blocklist, options));
}

/** Options of {@link blocklistValidator}. */
export type BlocklistOptions = {
  matchingSensitivity?: number;
  minEditDistance?: number;
  maxEditDistance?: number;
  trimWhitespace?: boolean;
  errorLimit?: number;
};

/**
 * Matches a password against a blocklist without validating the options.
 * Used by the validation pipeline, which reports invalid options itself; it
 * still never throws on them and never lets them switch matching off.
 */
export function matchBlocklist(
  password: string,
  blocklist: readonly string[] | null | undefined,
  options: BlocklistOptions = {}
): ValidationIssue[] {
  const {
    matchingSensitivity = 0.25,
    maxEditDistance = 5,
    trimWhitespace = true,
  } = options;
  // An unusable limit never suppresses errors (the pipeline reports it)
  const errorLimit = effectiveErrorLimit(options.errorLimit);

  const errors: ValidationIssue[] = [];

  if (!Array.isArray(blocklist) || blocklist.length === 0) {
    return errors;
  }

  // Never throw on `.trim()`: an invalid blocklist is reported by the caller.
  if (!isValidBlocklist(blocklist)) {
    return validateBlocklist(blocklist);
  }

  // Preprocess blocklist: folded term (used for matching) -> term as reported
  const processedBlocklist = new Map<string, string>();
  for (const rawTerm of blocklist) {
    if (rawTerm.trim() === "") continue; // Skip empty strings
    const term = trimWhitespace ? rawTerm.trim() : rawTerm;
    const folded = caseFold(term);
    if (!processedBlocklist.has(folded)) {
      processedBlocklist.set(folded, term.toLowerCase());
    }
  }

  // Fold the password ONCE and split it into Unicode code points. Matching
  // works on code points, never UTF-16 units, so characters outside the BMP
  // (emoji etc.) count as one edit, not two.
  const foldedPassword = caseFold(password);
  const passwordSymbols = [...foldedPassword];

  // Helper: Calculate fuzzy tolerance
  const calculateFuzzyTolerance = (term: string): number => {
    const tolerance = Math.min(Math.floor(getCodePointLength(term) * matchingSensitivity), maxEditDistance);
    // Invalid options are reported separately. Fall back to exact matching.
    return tolerance >= 0 ? Math.floor(tolerance) : 0;
  };

  // Helper: Check if a password substring matches a (folded) blocklist term
  const isTermBlocked = (blockedWord: string): boolean => {
    const fuzzyTolerance = calculateFuzzyTolerance(blockedWord);
    const termSymbols = [...blockedWord];
    const termLength = termSymbols.length;

    // The tolerance covers the whole term, so fuzzy matching would match any
    // password at all. Fall back to exact matching, as for a tolerance of 0.
    if (termLength <= fuzzyTolerance) {
      return foldedPassword.includes(blockedWord);
    }

    // No edits allowed: a plain substring search is exact and linear
    if (fuzzyTolerance === 0) {
      return foldedPassword.includes(blockedWord);
    }

    // Approximate substring search: any substring, of any length, within
    // the tolerance of the term (insertions and deletions included).
    return containsWithinDistance(passwordSymbols, termSymbols, fuzzyTolerance);
  };

  // Validate against blocklist with early exit on error limit
  for (const [foldedTerm, term] of processedBlocklist) {
    if (isTermBlocked(foldedTerm)) {
      errors.push(issue("BLOCKLIST_MATCH", `Password contains a substring too similar to: "${term}".`));
      if (errors.length >= errorLimit) {
        break; // Stop further checks when error limit is reached
      }
    }
  }

  return errors;
}
