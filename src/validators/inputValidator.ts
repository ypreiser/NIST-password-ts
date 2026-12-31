import { issue, ValidationIssue } from "../validationResult";

import { ValidationOptions } from "../types";
import { isValidHibpTimeout, MAX_HIBP_TIMEOUT_MS } from "./hibpValidator";

/** A number that is not NaN. */
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && !Number.isNaN(value);

/** Reported when a blocklist holds anything other than strings. */
export const BLOCKLIST_ENTRY_ERROR = "Blocklist entries must be strings.";

/**
 * True when every entry of the blocklist is a string. Uses `for...of`, not
 * `every()`: `every()` skips the holes of a sparse array, which the matcher's
 * own `for...of` then visits as `undefined`.
 */
export function isValidBlocklist(blocklist: readonly unknown[]): boolean {
  for (const term of blocklist) {
    if (typeof term !== "string") return false;
  }
  return true;
}

/**
 * Validates a blocklist. `undefined` and `null` mean "no blocklist".
 * Shared by the pipeline and the standalone `blocklistValidator`.
 */
export function validateBlocklist(blocklist: unknown): ValidationIssue[] {
  if (blocklist === undefined || blocklist === null) return [];
  if (!Array.isArray(blocklist)) return [issue("INVALID_BLOCKLIST", "Blocklist must be an array.")];
  return isValidBlocklist(blocklist) ? [] : [issue("INVALID_BLOCKLIST_ENTRY", BLOCKLIST_ENTRY_ERROR)];
}

/**
 * Validates `errorLimit`. `undefined` means "no limit". Shared by the pipeline
 * and the standalone `blocklistValidator`.
 */
export function validateErrorLimit(errorLimit: unknown): ValidationIssue[] {
  if (errorLimit === undefined) return [];
  if (!isNumber(errorLimit)) return [issue("INVALID_ERROR_LIMIT", "Error limit must be a number.")];
  if (errorLimit < 1) return [issue("INVALID_ERROR_LIMIT", "Error limit must be greater than or equal to 1.")];
  return [];
}

/**
 * The limit that applies to the number of reported errors: the configured
 * `errorLimit` when it is a usable number, otherwise no limit. An unusable
 * limit (NaN, zero, negative, not a number) is reported by
 * {@link validateErrorLimit} and must never suppress errors.
 */
export function effectiveErrorLimit(errorLimit: unknown): number {
  return typeof errorLimit === "number" && errorLimit >= 1
    ? errorLimit
    : Infinity;
}

/** The options that control fuzzy blocklist matching. */
export type MatchingOptions = {
  matchingSensitivity?: unknown;
  maxEditDistance?: unknown;
};

/**
 * Validates the fuzzy matching options. `undefined` means "use the default".
 * Shared by the pipeline and the standalone `blocklistValidator`.
 *
 * Checked on `!== undefined`, not truthiness: NaN is falsy and would otherwise
 * pass, then turn every fuzzy tolerance into NaN.
 */
export function validateMatchingOptions(options: MatchingOptions): ValidationIssue[] {
  const errors: ValidationIssue[] = [];
  const { matchingSensitivity, maxEditDistance } =
    options;

  if (matchingSensitivity !== undefined) {
    if (!isNumber(matchingSensitivity)) {
      errors.push(issue("INVALID_MATCHING_SENSITIVITY", "Matching sensitivity must be a number."));
    } else if (matchingSensitivity < 0 || matchingSensitivity > 1) {
      errors.push(issue("INVALID_MATCHING_SENSITIVITY", "Matching sensitivity must be between 0 and 1."));
    }
  }

  // Infinity is accepted and means "no cap": the tolerance is then bounded by
  // matchingSensitivity alone.
  if (maxEditDistance !== undefined) {
    if (!isNumber(maxEditDistance)) {
      errors.push(issue("INVALID_MAX_EDIT_DISTANCE", "Max tolerance must be a number."));
    } else if (maxEditDistance < 0) {
      errors.push(issue("INVALID_MAX_EDIT_DISTANCE", "Max tolerance must be greater than or equal to 0."));
    }
  }

  return errors;
}

/**
 * True when `value` is usable as an HIBP debounce delay: a finite number of
 * milliseconds from 0 (no debouncing) up to the longest delay timers support.
 * Runtimes treat a longer delay, or Infinity, as 1 ms.
 */
export function isValidHibpDebounce(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_HIBP_TIMEOUT_MS
  );
}

/**
 * True when `value` is usable as a length limit: a number of at least 1.
 * Infinity is accepted for the maximum. 0, NaN, null and non-numbers are not.
 */
export function isValidLengthLimit(value: unknown): value is number {
  return typeof value === "number" && value >= 1;
}

/**
 * Validates a pair of length limits. `undefined` means "use the default".
 * Shared by the pipeline and the standalone `lengthValidator`.
 */
export function validateLengthLimits(minLength: unknown, maxLength: unknown): ValidationIssue[] {
  const errors: ValidationIssue[] = [];
  if (minLength !== undefined && !isValidLengthLimit(minLength)) {
    errors.push(issue("INVALID_MIN_LENGTH", "Minimum length must be a positive number."));
  }
  if (maxLength !== undefined && !isValidLengthLimit(maxLength)) {
    errors.push(issue("INVALID_MAX_LENGTH", "Maximum length must be a positive number."));
  }
  if (
    isValidLengthLimit(minLength) &&
    isValidLengthLimit(maxLength) &&
    minLength > maxLength
  ) {
    errors.push(issue("INVALID_LENGTH_RANGE", "Minimum length cannot be greater than maximum length."));
  }
  return errors;
}

/**
 * Validates the input password against various criteria.
 * @param {string} password - The password to validate.
 * @param {ValidationOptions} options - The validation options including minLength, maxLength, blocklist, and fuzzyToleranceValue.
 * @returns {ValidationIssue[]} - An array of validation issues if validation fails, or an empty array if validation passes.
 */
export function validateInput(
  password: string,
  options: ValidationOptions
): ValidationIssue[] {
  const errors: ValidationIssue[] = [];

  // Check if password is a string
  if (typeof password !== "string") {
    errors.push(issue("INVALID_PASSWORD_TYPE", "Password must be a string."));
    return errors;
  }

  // Check if trimming is enabled and trim whitespace from password
  if (options.trimWhitespace !== false) {
    password = password.trim();
  }

  // Check if password is empty
  if (!password) {
    errors.push(issue("EMPTY_PASSWORD", "Password cannot be empty."));
    return errors;
  }

  errors.push(...validateOptions(options));
  return errors;
}

/**
 * Validates the options alone. Does not look at the password, so it is safe to
 * call for input that is too large to process.
 * @param {ValidationOptions} options - The validation options.
 * @returns {ValidationIssue[]} - An array of validation issues, empty when the options are valid.
 */
export function validateOptions(options: ValidationOptions): ValidationIssue[] {
  const errors: ValidationIssue[] = [];

  // Checked on `!== undefined` rather than truthiness: 0, NaN and null are
  // falsy and would otherwise slip through and silently disable the limit.
  errors.push(...validateLengthLimits(options.minLength, options.maxLength));

  errors.push(...validateBlocklist(options.blocklist));
  errors.push(...validateMatchingOptions(options));

  errors.push(...validateErrorLimit(options.errorLimit));

  if (
    options.hibpTimeoutMs !== undefined &&
    !isValidHibpTimeout(options.hibpTimeoutMs)
  ) {
    errors.push(
      issue("INVALID_HIBP_TIMEOUT", `HIBP timeout must be a finite number of milliseconds between 1 and ${MAX_HIBP_TIMEOUT_MS}.`)
    );
  }

  if (
    options.hibpDebounceMs !== undefined &&
    !isValidHibpDebounce(options.hibpDebounceMs)
  ) {
    errors.push(
      issue("INVALID_HIBP_DEBOUNCE", `HIBP debounce must be a finite number of milliseconds between 0 and ${MAX_HIBP_TIMEOUT_MS}.`)
    );
  }

  return errors;
}
