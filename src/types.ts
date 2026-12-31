// src\types.ts

/**
 * Options for configuring password validation.
 */
export type ValidationOptions = {
  minLength?: number; // Minimum allowed password length
  maxLength?: number; // Maximum allowed password length
  blocklist?: readonly string[]; // List of blocked terms for validation
  matchingSensitivity?: number; // Default: 0.25 - Controls how strict the matching is based on the length of the blocklist terms.
  maxEditDistance?: number; // Default: 5 -  Maximum allowed character differences for fuzzy matching.
  hibpCheck?: boolean; // Flag to enable or disable HIBP breach checks
  hibpDebounceMs?: number; // Milliseconds to wait after last call before querying HIBP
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
  errorCodes: ValidationErrorCode[]; // Same order as errors
};

/** Stable identifiers for validation failures, in the same order as errors. */
export type ValidationErrorCode =
  | "INVALID_BLOCKLIST"
  | "INVALID_BLOCKLIST_ENTRY"
  | "INVALID_ERROR_LIMIT"
  | "INVALID_MATCHING_SENSITIVITY"
  | "INVALID_MAX_EDIT_DISTANCE"
  | "INVALID_MIN_LENGTH"
  | "INVALID_MAX_LENGTH"
  | "INVALID_LENGTH_RANGE"
  | "INVALID_HIBP_TIMEOUT"
  | "INVALID_HIBP_DEBOUNCE"
  | "INVALID_PASSWORD_TYPE"
  | "EMPTY_PASSWORD"
  | "TOO_SHORT"
  | "TOO_LONG"
  | "BLOCKLIST_MATCH"
  | "COMPROMISED"
  | "HIBP_UNAVAILABLE"
  | "HIBP_SUPERSEDED";
