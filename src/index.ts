// src/index.ts
import {
  validatePassword,
  lengthValidator,
  blocklistValidator,
  hibpValidator,
} from "./validatePassword";
import { PasswordValidator } from "./utils/createPasswordValidator";

export {
  validatePassword,
  lengthValidator,
  blocklistValidator,
  hibpValidator,
  PasswordValidator,
};
export type {
  ValidationOptions,
  ValidationResult,
  ValidationIssue,
  ValidationIssueCode,
  ValidationOptionName,
} from "./types";

/**
 * Default export: the same functions as the named exports, collected in one
 * object. It keeps `import validator from "nist-password-validator"` working
 * for ES module consumers, as it did when the package was CommonJS only.
 * Named imports are preferred: bundlers can drop the functions you don't use.
 */
const validator = {
  validatePassword,
  lengthValidator,
  blocklistValidator,
  hibpValidator,
  PasswordValidator,
};

export default validator;
