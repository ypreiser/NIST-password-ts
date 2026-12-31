// src/utils/issues.ts
import {
  ValidationIssue,
  ValidationOptionName,
  ValidationResult,
} from "../types";

/** An invalid option, reported with the name of the option. */
export const invalidOption = (
  option: ValidationOptionName,
  message: string
): ValidationIssue => ({ code: "INVALID_OPTION", message, option });

/** The messages of a list of issues, in the same order. */
export const toMessages = (issues: readonly ValidationIssue[]): string[] =>
  issues.map((issue) => issue.message);

/**
 * Builds a result from its issues: valid when there are none, with `errors`
 * holding the message of each issue in the same order.
 */
export const resultFromIssues = (
  issues: ValidationIssue[]
): ValidationResult => ({
  isValid: issues.length === 0,
  errors: toMessages(issues),
  issues,
});
