// nist-password-validator\src\validators\blocklistValidator.ts
import { containsWithinDistance } from "../utils/levenshteinDistance";
import {
  isValidBlocklist,
  blocklistIssues,
  matchingOptionIssues,
  errorLimitIssues,
  effectiveErrorLimit,
} from "./inputValidator";
import { resultFromIssues } from "../utils/issues";
import { ValidationIssue, ValidationResult } from "../types";
import { caseFold } from "../utils/caseFold";
import { getCodePointLength } from "../utils/utf8Length";
import {
  warnDeprecated,
  CUSTOM_DISTANCE_CALCULATOR_DEPRECATION,
} from "../utils/deprecation";

/**
 * Validates a password against a blocklist, allowing for fuzzy matching.
 *
 * Uses Levenshtein distance to detect passwords that are too similar to blocked terms,
 * preventing common variations like "p@ssw0rd" when "password" is blocked.
 *
 * The options are validated as `validatePassword` validates them. An invalid
 * blocklist (not an array, or an entry that is not a string), invalid
 * matching options (`NaN`, out of range, a calculator that is not a function)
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
 * @param {function} [options.customDistanceCalculator] - Deprecated, removed in 6.0.0. Custom function returning the fuzzy tolerance for a term. Use `matchingSensitivity` and `maxEditDistance` instead.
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
  options: BlocklistOptions = {}
): ValidationResult {
  // The same configuration rules as validatePassword and PasswordValidator.
  // JavaScript callers and configuration loaded at runtime can pass anything:
  // invalid configuration is reported, never thrown and never ignored.
  const configIssues = [
    ...blocklistIssues(blocklist),
    ...matchingOptionIssues(options),
    ...errorLimitIssues(options.errorLimit),
  ];
  if (configIssues.length > 0) {
    // errorLimit limits the messages, never validity. An invalid limit is
    // itself one of the errors, and then no limit applies.
    return {
      ...resultFromIssues(
        configIssues.slice(0, effectiveErrorLimit(options.errorLimit))
      ),
      isValid: false,
    };
  }
  return matchBlocklist(password, blocklist, options);
}

/** Options of {@link blocklistValidator}. */
export type BlocklistOptions = {
  matchingSensitivity?: number;
  minEditDistance?: number;
  maxEditDistance?: number;
  /** @deprecated Deprecated since 5.1.0, removed in 6.0.0. Use `matchingSensitivity` and `maxEditDistance` instead. */
  customDistanceCalculator?: (term: string, password: string) => number;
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
  blocklist: string[] | null | undefined,
  options: BlocklistOptions = {}
): ValidationResult {
  const {
    matchingSensitivity = 0.25,
    maxEditDistance = 5,
    customDistanceCalculator,
    trimWhitespace = true,
  } = options;
  // An unusable limit never suppresses errors (the pipeline reports it)
  const errorLimit = effectiveErrorLimit(options.errorLimit);

  const issues: ValidationIssue[] = [];

  if (!Array.isArray(blocklist) || blocklist.length === 0) {
    return resultFromIssues(issues);
  }

  // Never throw on `.trim()`: an invalid blocklist is reported by the caller.
  if (!isValidBlocklist(blocklist)) {
    return resultFromIssues(blocklistIssues(blocklist));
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

  if (typeof customDistanceCalculator === "function") {
    warnDeprecated(
      CUSTOM_DISTANCE_CALCULATOR_DEPRECATION.code,
      CUSTOM_DISTANCE_CALCULATOR_DEPRECATION.message
    );
  }

  // Helper: Calculate fuzzy tolerance
  const calculateFuzzyTolerance = (term: string): number => {
    const tolerance =
      typeof customDistanceCalculator === "function"
        ? customDistanceCalculator(term, password)
        : Math.min(
            Math.floor(getCodePointLength(term) * matchingSensitivity),
            maxEditDistance
          );
    // A tolerance that is not a non-negative number (NaN from an invalid
    // matchingSensitivity or maxEditDistance, a negative or non-numeric value
    // from a custom calculator) must never switch matching off: fall back to
    // exact matching. Infinity is kept: it already means exact matching below.
    return typeof tolerance === "number" && tolerance >= 0
      ? Math.floor(tolerance)
      : 0;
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
      issues.push({
        code: "BLOCKLISTED",
        message: `Password contains a substring too similar to: "${term}".`,
        term,
      });
      if (issues.length >= errorLimit) {
        break; // Stop further checks when error limit is reached
      }
    }
  }

  return resultFromIssues(issues);
}
