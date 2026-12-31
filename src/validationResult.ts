import type { ValidationErrorCode, ValidationResult } from "./types";

export type ValidationIssue = { code: ValidationErrorCode; message: string };

export function issue(code: ValidationErrorCode, message: string): ValidationIssue {
  return { code, message };
}

// Keep each code with its message while filtering, limiting or combining checks.
export function validationResult(issues: ValidationIssue[]): ValidationResult {
  return {
    isValid: issues.length === 0,
    errors: issues.map(item => item.message),
    errorCodes: issues.map(item => item.code),
  };
}

export function issuesFrom(result: ValidationResult): ValidationIssue[] {
  return result.errors.map((message, index) => issue(result.errorCodes[index], message));
}
