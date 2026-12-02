// src\validators\inputValidator.ts

import { ValidationOptions } from "../types";
import { isValidHibpTimeout, MAX_HIBP_TIMEOUT_MS } from "./hibpValidator";

/**
 * Validates the input password against various criteria.
 * @param {string} password - The password to validate.
 * @param {ValidationOptions} options - The validation options including minLength, maxLength, blocklist, and fuzzyToleranceValue.
 * @returns {string[]} - An array of error messages if validation fails, or an empty array if validation passes.
 */
export function validateInput(
  password: string,
  options: ValidationOptions
): string[] {
  const errors: string[] = [];

  // Check if password is a string
  if (typeof password !== "string") {
    errors.push("Password must be a string.");
    return errors;
  }

  // Check if trimming is enabled and trim whitespace from password
  if (options.trimWhitespace !== false) {
    password = password.trim();
  }

  // Check if password is empty
  if (!password) {
    errors.push("Password cannot be empty.");
    return errors;
  }

  errors.push(...validateOptions(options));
  return errors;
}

/**
 * Validates the options alone. Does not look at the password, so it is safe to
 * call for input that is too large to process.
 * @param {ValidationOptions} options - The validation options.
 * @returns {string[]} - An array of error messages, empty when the options are valid.
 */
export function validateOptions(options: ValidationOptions): string[] {
  const errors: string[] = [];

  // NaN is falsy and compares false with everything, so it would slip through
  // the checks below and then silently disable the length limit it stands for
  if (Number.isNaN(options.minLength)) {
    errors.push("Minimum length must be a positive number.");
  }
  if (Number.isNaN(options.maxLength)) {
    errors.push("Maximum length must be a positive number.");
  }

  if (
    options.minLength &&
    (typeof options.minLength !== "number" ||
    options.minLength < 1)
  ) {
    errors.push("Minimum length must be a positive number.");
  }

  if (
    options.maxLength &&
    (typeof options.maxLength !== "number" ||
    options.maxLength < 1)
  ) {
    errors.push("Maximum length must be a positive number.");
  }
  if (
    options.minLength &&
    options.maxLength &&
    options.minLength > options.maxLength
  ) {
    errors.push("Minimum length cannot be greater than maximum length.");
  }

  if (options.blocklist) {
    if (!Array.isArray(options.blocklist)) {
      errors.push("Blocklist must be an array.");
    }
    // Note: Trimming is handled by blocklistValidator, no need to mutate here
  }

  if (
    options.matchingSensitivity &&
    typeof options.matchingSensitivity !== "number"
  ) {
    errors.push("Matching sensitivity must be a number.");
  }

  if (
    options.matchingSensitivity &&
    (options.matchingSensitivity < 0 || options.matchingSensitivity > 1)
  ) {
    errors.push("Matching sensitivity must be between 0 and 1.");
  }

  if (options.maxEditDistance && typeof options.maxEditDistance !== "number") {
    errors.push("Max tolerance must be a number.");
  }

  if (options.maxEditDistance && options.maxEditDistance < 0) {
    errors.push("Max tolerance must be greater than or equal to 0.");
  }

  if (options.errorLimit !== undefined) {
    if (
      typeof options.errorLimit !== "number" ||
      Number.isNaN(options.errorLimit)
    ) {
      errors.push("Error limit must be a number.");
    } else if (options.errorLimit < 1) {
      errors.push("Error limit must be greater than or equal to 1.");
    }
  }

  if (
    options.hibpTimeoutMs !== undefined &&
    !isValidHibpTimeout(options.hibpTimeoutMs)
  ) {
    errors.push(
      `HIBP timeout must be a finite number of milliseconds between 1 and ${MAX_HIBP_TIMEOUT_MS}.`
    );
  }

  if (
    options.hibpDebounceMs !== undefined &&
    (typeof options.hibpDebounceMs !== "number" || options.hibpDebounceMs < 0)
  ) {
    errors.push("HIBP debounce must be a non-negative number.");
  }

  return errors;
}
