import { issue, validationResult, ValidationIssue } from "../validationResult";
import { getCodePointLength } from '../utils/utf8Length';
import { validateLengthLimits } from './inputValidator';
import { ValidationResult } from '../types';

/** Minimum password length used when `minLength` is not configured. */
export const DEFAULT_MIN_LENGTH = 15;

/** Maximum password length used when `maxLength` is not configured. */
export const DEFAULT_MAX_LENGTH = 100000;

/**
 * The maximum length that applies to a validation: the configured `maxLength`,
 * or {@link DEFAULT_MAX_LENGTH} when none is configured. Shared by
 * `validatePassword` and `PasswordValidator` so both bound the same work.
 */
export function effectiveMaxLength(maxLength?: number): number {
  return maxLength === undefined ? DEFAULT_MAX_LENGTH : maxLength;
}

/**
 * Compares a password's length with limits that are already known to be valid.
 * Used by the validation pipeline, which reports invalid limits itself.
 */
export function checkLength(
  password: string,
  min: number = DEFAULT_MIN_LENGTH,
  max: number = DEFAULT_MAX_LENGTH
): ValidationIssue[] {
  const length = getCodePointLength(password);
  const errors: ValidationIssue[] = [];
  if (length < min) errors.push(issue("TOO_SHORT", `Password must be at least ${min} characters.`));
  if (length > max) errors.push(issue("TOO_LONG", `Password must not exceed ${max} characters.`));
  return errors;
}

/**
 * Validates the length of a password against specified minimum and maximum lengths.
 * Length is counted in Unicode code points, as NIST SP 800-63B requires.
 *
 * The limits are validated as `validatePassword` and `PasswordValidator`
 * validate `minLength` and `maxLength`: each must be a number of at least 1,
 * and the minimum cannot exceed the maximum. Invalid limits make the result
 * invalid, with the configuration error as the message.
 *
 * @param {string} password - The password to validate.
 * @param {number} [min=15] - The minimum length the password must meet.
 * @param {number} [max=100000] - The maximum length the password must not exceed.
 * @returns {ValidationResult} - An object containing a boolean indicating validity and an array of error messages.
 *
 * @example
 * Valid password
 * ```typescript
 * const result = lengthValidator("mySecurePassword", 8, 64);
 * // Returns: { isValid: true, errorCodes: [], errors: [] }
 * ```
 *
 * @example
 * Password too short
 * ```typescript
 * const result = lengthValidator("short", 8, 64);
 * // Returns: {
 * //   isValid: false,
 * //   errorCodes: ["TOO_SHORT"],
 * //   errors: ["Password must be at least 8 characters."]
 * // }
 * ```
 *
 * @example
 * Characters outside the Basic Multilingual Plane
 * ```typescript
 * const result = lengthValidator("pass👍word", 8, 64);
 * // "👍" is one code point (two UTF-16 units), so the length is 9
 * // "👍🏾" is two code points (the emoji and a skin-tone modifier) and counts as 2
 * // Returns: { isValid: true, errorCodes: [], errors: [] }
 * ```
 *
 * @example
 * Invalid limits
 * ```typescript
 * const result = lengthValidator("x", 0);
 * // Returns: {
 * //   isValid: false,
 * //   errorCodes: ["INVALID_MIN_LENGTH"],
 * //   errors: ["Minimum length must be a positive number."]
 * // }
 * ```
 */
export function lengthValidator(
  password: string,
  min: number = DEFAULT_MIN_LENGTH,
  max: number = DEFAULT_MAX_LENGTH // default 100K
): ValidationResult {
  const configErrors = validateLengthLimits(min, max);
  if (configErrors.length > 0) {
    return validationResult(configErrors);
  }
  const errors = checkLength(password, min, max);
  return validationResult(errors);
}
