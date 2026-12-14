// src\utils\createPasswordValidator.ts
import { createDebouncerCache } from "../validators/debouncedHibpValidator";
import { runValidation } from "../validatePassword";
import { ValidationOptions, ValidationResult } from "../types";

/**
 * A configurable password validator class that maintains validation settings.
 *
 * This class provides a stateful alternative to the functional `validatePassword` API,
 * allowing you to configure validation rules once and reuse them across multiple
 * password validations. It supports all NIST guidelines including length validation,
 * blocklist checking, and Have I Been Pwned breach detection.
 *
 * @class PasswordValidator
 *
 * @example
 * Basic usage with default options
 * ```typescript
 * import { PasswordValidator } from 'nist-password-validator';
 *
 * const validator = new PasswordValidator({
 *   minLength: 10,
 *   maxLength: 128,
 *   blocklist: ['password', 'admin', 'letmein']
 * });
 *
 * const result = await validator.validate('mySecurePassword123');
 * if (result.isValid) {
 *   console.log('Password is valid!');
 * } else {
 *   console.log('Errors:', result.errors);
 * }
 * ```
 *
 * @example
 * Updating configuration dynamically
 * ```typescript
 * const validator = new PasswordValidator({ minLength: 8 });
 *
 * // Later, update requirements
 * validator.updateConfig({ minLength: 12, maxLength: 64 });
 *
 * const result = await validator.validate('newPassword');
 * ```
 *
 * @example
 * Disabling HIBP checks for performance
 * ```typescript
 * const validator = new PasswordValidator({
 *   minLength: 10,
 *   hibpCheck: false  // Skip breach database check
 * });
 * ```
 *
 * @see {@link validatePassword} for the functional API alternative
 */
class PasswordValidator {
  private options: ValidationOptions;
  // Debounce state is per instance so separate validators never supersede each other
  private hibpDebouncers = createDebouncerCache();

  /**
   * Creates a new PasswordValidator instance with the specified options.
   *
   * @param {ValidationOptions} options - Configuration options for password validation
   * @param {number} [options.minLength=15] - Minimum password length (15 unless the password is only used with MFA)
   * @param {number} [options.maxLength=100000] - Maximum password length
   * @param {string[]} [options.blocklist=[]] - Array of forbidden password substrings
   * @param {number} [options.matchingSensitivity=0.25] - Fuzzy matching tolerance (0-1)
   * @param {number} [options.maxEditDistance=5] - Maximum Levenshtein distance for fuzzy matching
   * @param {boolean} [options.hibpCheck=true] - Check password against Have I Been Pwned database
   * @param {boolean} [options.trimWhitespace=true] - Trim leading/trailing whitespace
   * @param {number} [options.errorLimit=Infinity] - Maximum number of errors to return
   * @param {Function} [options.customDistanceCalculator] - Deprecated, removed in 6.0.0. Use `matchingSensitivity` and `maxEditDistance` instead.
   */
  constructor(
    options: ValidationOptions = { blocklist: [], trimWhitespace: true }
  ) {
    this.options = options;
  }

  /**
   * Updates the validator's configuration by merging new options with existing ones.
   *
   * This method allows you to change validation rules without creating a new validator instance.
   * New options are shallow-merged with existing options, allowing partial updates.
   *
   * @param {ValidationOptions} options - New validation options to merge
   *
   * @example
   * ```typescript
   * const validator = new PasswordValidator({ minLength: 8 });
   *
   * // Update just the minLength
   * validator.updateConfig({ minLength: 12 });
   *
   * // Add a blocklist while keeping minLength
   * validator.updateConfig({ blocklist: ['password', 'admin'] });
   * ```
   */
  updateConfig(options: ValidationOptions): void {
    // Update the existing options
    this.options = { ...this.options, ...options };
  }

  /**
   * Validates a password against the configured rules and optionally provided overrides.
   *
   * This method performs comprehensive password validation including:
   * - Input type and format validation
   * - Length requirements (UTF-8 aware)
   * - Blocklist checking with fuzzy matching
   * - Have I Been Pwned breach database lookup (if enabled)
   *
   * The validation process stops early if the error limit is reached, improving performance
   * for passwords with multiple issues.
   *
   * @param {string} password - The password string to validate
   * @param {ValidationOptions} [options={}] - Optional overrides for this specific validation
   * @returns {Promise<ValidationResult>} Validation result with isValid flag and error messages
   *
   * @example
   * ```typescript
   * const validator = new PasswordValidator({ minLength: 10 });
   *
   * const result = await validator.validate('short');
   * // result = {
   * //   isValid: false,
   * //   errors: ['Password must be at least 10 characters.']
   * // }
   * ```
   *
   * @example
   * Override options for specific validation
   * ```typescript
   * const validator = new PasswordValidator({ minLength: 10 });
   *
   * // Temporarily use different requirements
   * const result = await validator.validate('test', { minLength: 8 });
   * ```
   */
  async validate(
    password: string,
    options: ValidationOptions = {}
  ): Promise<ValidationResult> {
    // Same pipeline as validatePassword, so both entry points apply the same
    // defaults (minimum length 15, maximum length 100000) and the same checks.
    return runValidation(
      password,
      { ...this.options, ...options },
      this.hibpDebouncers
    );
  }
}

export { PasswordValidator };
