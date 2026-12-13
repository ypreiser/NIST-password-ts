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

/**
 * The result of a password validation process.
 */
export type ValidationResult = {
  isValid: boolean; // Indicates if the password is valid
  errors: string[]; // List of validation error messages
};
