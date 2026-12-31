// src\validators\inputValidator.ts

import { ValidationIssue, ValidationOptions } from "../types";
import { invalidOption, toMessages } from "../utils/issues";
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
export function blocklistIssues(blocklist: unknown): ValidationIssue[] {
  if (blocklist === undefined || blocklist === null) return [];
  if (!Array.isArray(blocklist)) {
    return [invalidOption("blocklist", "Blocklist must be an array.")];
  }
  return isValidBlocklist(blocklist)
    ? []
    : [invalidOption("blocklist", BLOCKLIST_ENTRY_ERROR)];
}

/** The messages of {@link blocklistIssues}. */
export function validateBlocklist(blocklist: unknown): string[] {
  return toMessages(blocklistIssues(blocklist));
}

/**
 * Validates `errorLimit`. `undefined` means "no limit". Shared by the pipeline
 * and the standalone `blocklistValidator`.
 */
export function errorLimitIssues(errorLimit: unknown): ValidationIssue[] {
  if (errorLimit === undefined) return [];
  if (!isNumber(errorLimit)) {
    return [invalidOption("errorLimit", "Error limit must be a number.")];
  }
  if (errorLimit < 1) {
    return [
      invalidOption(
        "errorLimit",
        "Error limit must be greater than or equal to 1."
      ),
    ];
  }
  return [];
}

/** The messages of {@link errorLimitIssues}. */
export function validateErrorLimit(errorLimit: unknown): string[] {
  return toMessages(errorLimitIssues(errorLimit));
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
  customDistanceCalculator?: unknown;
};

/**
 * Validates the fuzzy matching options. `undefined` means "use the default".
 * Shared by the pipeline and the standalone `blocklistValidator`.
 *
 * Checked on `!== undefined`, not truthiness: NaN is falsy and would otherwise
 * pass, then turn every fuzzy tolerance into NaN.
 */
export function matchingOptionIssues(
  options: MatchingOptions
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { matchingSensitivity, maxEditDistance, customDistanceCalculator } =
    options;

  if (matchingSensitivity !== undefined) {
    if (!isNumber(matchingSensitivity)) {
      issues.push(
        invalidOption(
          "matchingSensitivity",
          "Matching sensitivity must be a number."
        )
      );
    } else if (matchingSensitivity < 0 || matchingSensitivity > 1) {
      issues.push(
        invalidOption(
          "matchingSensitivity",
          "Matching sensitivity must be between 0 and 1."
        )
      );
    }
  }

  // Infinity is accepted and means "no cap": the tolerance is then bounded by
  // matchingSensitivity alone.
  if (maxEditDistance !== undefined) {
    if (!isNumber(maxEditDistance)) {
      issues.push(
        invalidOption("maxEditDistance", "Max tolerance must be a number.")
      );
    } else if (maxEditDistance < 0) {
      issues.push(
        invalidOption(
          "maxEditDistance",
          "Max tolerance must be greater than or equal to 0."
        )
      );
    }
  }

  if (
    customDistanceCalculator !== undefined &&
    typeof customDistanceCalculator !== "function"
  ) {
    issues.push(
      invalidOption(
        "customDistanceCalculator",
        "Custom distance calculator must be a function."
      )
    );
  }

  return issues;
}

/** The messages of {@link matchingOptionIssues}. */
export function validateMatchingOptions(options: MatchingOptions): string[] {
  return toMessages(matchingOptionIssues(options));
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
export function lengthLimitIssues(
  minLength: unknown,
  maxLength: unknown
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (minLength !== undefined && !isValidLengthLimit(minLength)) {
    issues.push(
      invalidOption("minLength", "Minimum length must be a positive number.")
    );
  }
  if (maxLength !== undefined && !isValidLengthLimit(maxLength)) {
    issues.push(
      invalidOption("maxLength", "Maximum length must be a positive number.")
    );
  }
  if (
    isValidLengthLimit(minLength) &&
    isValidLengthLimit(maxLength) &&
    minLength > maxLength
  ) {
    issues.push(
      invalidOption(
        "minLength",
        "Minimum length cannot be greater than maximum length."
      )
    );
  }
  return issues;
}

/** The messages of {@link lengthLimitIssues}. */
export function validateLengthLimits(minLength: unknown, maxLength: unknown): string[] {
  return toMessages(lengthLimitIssues(minLength, maxLength));
}

/**
 * Validates the input password against various criteria.
 * @param {string} password - The password to validate.
 * @param {ValidationOptions} options - The validation options including minLength, maxLength, blocklist, and fuzzyToleranceValue.
 * @returns {ValidationIssue[]} - The issues found, or an empty array if validation passes.
 */
export function inputIssues(
  password: string,
  options: ValidationOptions
): ValidationIssue[] {
  // Check if password is a string
  if (typeof password !== "string") {
    return [{ code: "NOT_A_STRING", message: "Password must be a string." }];
  }

  // Check if trimming is enabled and trim whitespace from password
  if (options.trimWhitespace !== false) {
    password = password.trim();
  }

  // Check if password is empty
  if (!password) {
    return [{ code: "EMPTY", message: "Password cannot be empty." }];
  }

  return optionIssues(options);
}

/**
 * The messages of {@link inputIssues}.
 * @param {string} password - The password to validate.
 * @param {ValidationOptions} options - The validation options including minLength, maxLength, blocklist, and fuzzyToleranceValue.
 * @returns {string[]} - An array of error messages if validation fails, or an empty array if validation passes.
 */
export function validateInput(
  password: string,
  options: ValidationOptions
): string[] {
  return toMessages(inputIssues(password, options));
}

/**
 * Validates the options alone. Does not look at the password, so it is safe to
 * call for input that is too large to process.
 * @param {ValidationOptions} options - The validation options.
 * @returns {ValidationIssue[]} - The issues found, empty when the options are valid.
 */
export function optionIssues(options: ValidationOptions): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  // Checked on `!== undefined` rather than truthiness: 0, NaN and null are
  // falsy and would otherwise slip through and silently disable the limit.
  issues.push(...lengthLimitIssues(options.minLength, options.maxLength));

  issues.push(...blocklistIssues(options.blocklist));
  issues.push(...matchingOptionIssues(options));

  issues.push(...errorLimitIssues(options.errorLimit));

  if (
    options.hibpTimeoutMs !== undefined &&
    !isValidHibpTimeout(options.hibpTimeoutMs)
  ) {
    issues.push(
      invalidOption(
        "hibpTimeoutMs",
        `HIBP timeout must be a finite number of milliseconds between 1 and ${MAX_HIBP_TIMEOUT_MS}.`
      )
    );
  }

  if (
    options.hibpDebounceMs !== undefined &&
    !isValidHibpDebounce(options.hibpDebounceMs)
  ) {
    issues.push(
      invalidOption(
        "hibpDebounceMs",
        `HIBP debounce must be a finite number of milliseconds between 0 and ${MAX_HIBP_TIMEOUT_MS}.`
      )
    );
  }

  return issues;
}

/**
 * The messages of {@link optionIssues}.
 * @param {ValidationOptions} options - The validation options.
 * @returns {string[]} - An array of error messages, empty when the options are valid.
 */
export function validateOptions(options: ValidationOptions): string[] {
  return toMessages(optionIssues(options));
}
