// src\types.ts

/**
 * Options for configuring password validation.
 */
export type ValidationOptions = {
  minLength?: number; // Minimum allowed password length
  maxLength?: number; // Maximum allowed password length
  blocklist?: string[]; // List of blocked terms for validation
  matchingSensitivity?: number; // Default: 0.25 - Controls how strict the matching is based on the length of the blocklist terms.
  maxEditDistance?: number; // Default: 5 -  Maximum allowed character differences for fuzzy matching.
  hibpCheck?: boolean; // Flag to enable or disable HIBP breach checks
  hibpDebounceMs?: number; // Milliseconds to wait after last call before querying HIBP
  /**
   * Custom function returning the fuzzy tolerance (the number of edits
   * allowed) for a blocklist term.
   *
   * @deprecated Deprecated since 5.1.0, removed in 6.0.0. Use `matchingSensitivity` and `maxEditDistance` instead.
   */
  customDistanceCalculator?: (term: string, password: string) => number;
  trimWhitespace?: boolean; // Default: true - Flag to enable or disable trimming of whitespace from password and blocklist terms
  hibpTimeoutMs?: number; // Default: 5000 - Deadline in milliseconds for each HIBP lookup (request and response body). Finite, greater than 0, at most 2147483647.
  errorLimit?: number; // Default: Infinity - Maximum number of error messages returned. Does not affect isValid.
};

/** The options an `INVALID_OPTION` issue can name. */
export type ValidationOptionName =
  | "minLength"
  | "maxLength"
  | "blocklist"
  | "matchingSensitivity"
  | "maxEditDistance"
  | "customDistanceCalculator"
  | "errorLimit"
  | "hibpTimeoutMs"
  | "hibpDebounceMs";

/**
 * One reason a password was not accepted, in machine-readable form.
 *
 * `code` identifies the reason and never changes with the wording of
 * `message`, so applications can branch on it or translate it. Issues that
 * depend on a value carry that value (`minLength`, `maxLength`, `term`,
 * `option`), so a translated message does not have to be parsed out of the
 * English text.
 */
export type ValidationIssue =
  /** The password is not a string. */
  | { code: "NOT_A_STRING"; message: string }
  /** The password is empty (after trimming, unless `trimWhitespace` is `false`). */
  | { code: "EMPTY"; message: string }
  /** The password has fewer than `minLength` characters (code points). */
  | { code: "TOO_SHORT"; message: string; minLength: number }
  /** The password has more than `maxLength` characters (code points). */
  | { code: "TOO_LONG"; message: string; maxLength: number }
  /** The password contains, or nearly contains, the blocklist term `term`. */
  | { code: "BLOCKLISTED"; message: string; term: string }
  /** The password appears in a known data breach. */
  | { code: "BREACHED"; message: string }
  /** The breach check could not be completed. The password was not checked. */
  | { code: "BREACH_CHECK_UNAVAILABLE"; message: string }
  /** A debounced breach check was replaced by a newer validation. The password was not checked. */
  | { code: "BREACH_CHECK_SUPERSEDED"; message: string }
  /** The option `option` has an invalid value. A configuration error, not a property of the password. */
  | { code: "INVALID_OPTION"; message: string; option: ValidationOptionName };

/** Every value `ValidationIssue["code"]` can take. */
export type ValidationIssueCode = ValidationIssue["code"];

/**
 * The result of a password validation process.
 */
export type ValidationResult = {
  isValid: boolean; // Indicates if the password is valid
  errors: string[]; // List of validation error messages
  /**
   * The same errors as `errors`, in the same order, in machine-readable form:
   * `errors[i]` is `issues[i].message`. `errorLimit` limits both alike.
   */
  issues: ValidationIssue[];
};
