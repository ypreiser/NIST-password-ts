// src\validators\lengthValidator.ts
import { getCodePointLength } from '../utils/utf8Length';
import { lengthLimitIssues } from './inputValidator';
import { resultFromIssues, toMessages } from '../utils/issues';
import { ValidationIssue, ValidationResult } from '../types';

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
export function lengthIssues(
  password: string,
  min: number = DEFAULT_MIN_LENGTH,
  max: number = DEFAULT_MAX_LENGTH
): ValidationIssue[] {
  const length = getCodePointLength(password);
  const issues: ValidationIssue[] = [];
  if (length < min) issues.push(tooShortIssue(min));
  if (length > max) issues.push(tooLongIssue(max));
  return issues;
}

/** The issue for a password shorter than `minLength`. */
export const tooShortIssue = (minLength: number): ValidationIssue => ({
  code: "TOO_SHORT",
  message: `Password must be at least ${minLength} characters.`,
  minLength,
});

/** The issue for a password longer than `maxLength`. */
export const tooLongIssue = (maxLength: number): ValidationIssue => ({
  code: "TOO_LONG",
  message: `Password must not exceed ${maxLength} characters.`,
  maxLength,
});

/** The messages of {@link lengthIssues}. */
export function checkLength(
  password: string,
  min: number = DEFAULT_MIN_LENGTH,
  max: number = DEFAULT_MAX_LENGTH
): string[] {
  return toMessages(lengthIssues(password, min, max));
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
 * @returns {ValidationResult} - An object containing a boolean indicating validity, an array of error messages and the same errors as machine-readable issues.
 *
 * The examples below leave `issues` out for brevity. A password that is too
 * short also carries
 * `issues: [{ code: "TOO_SHORT", message: "...", minLength: 8 }]`.
 *
 * @example
 * Valid password
 * ```typescript
 * const result = lengthValidator("mySecurePassword", 8, 64);
 * // Returns: { isValid: true, errors: [] }
 * ```
 *
 * @example
 * Password too short
 * ```typescript
 * const result = lengthValidator("short", 8, 64);
 * // Returns: {
 * //   isValid: false,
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
 * // Returns: { isValid: true, errors: [] }
 * ```
 *
 * @example
 * Invalid limits
 * ```typescript
 * const result = lengthValidator("x", 0);
 * // Returns: {
 * //   isValid: false,
 * //   errors: ["Minimum length must be a positive number."]
 * // }
 * ```
 */
export function lengthValidator(
  password: string,
  min: number = DEFAULT_MIN_LENGTH,
  max: number = DEFAULT_MAX_LENGTH // default 100K
): ValidationResult {
  const configIssues = lengthLimitIssues(min, max);
  if (configIssues.length > 0) {
    return resultFromIssues(configIssues);
  }
  return resultFromIssues(lengthIssues(password, min, max));
}
