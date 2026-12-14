// src/utils/deprecation.ts

/**
 * Deprecation codes already reported by this copy of the module. Deliberately
 * module-scoped, not global: an application that loads both the CommonJS and
 * the ES module build has two copies and may see a warning twice. That is
 * harmless and avoids shared global state.
 */
const reported = new Set<string>();

type WarningProcess = {
  emitWarning?: (
    warning: string,
    options: { type: string; code: string }
  ) => void;
};

/**
 * Reports a deprecation once per loaded copy of this package (normally once
 * per process or page).
 *
 * In Node.js this is a standard `DeprecationWarning`, so `--no-deprecation`
 * silences it, `--throw-deprecation` turns it into an error, and
 * `process.on("warning")` can collect it. Elsewhere (browsers) it falls back
 * to `console.warn`.
 */
export function warnDeprecated(code: string, message: string): void {
  if (reported.has(code)) return;
  reported.add(code);

  const runtime = (globalThis as { process?: WarningProcess }).process;
  if (typeof runtime?.emitWarning === "function") {
    runtime.emitWarning(message, { type: "DeprecationWarning", code });
  } else {
    console.warn(`[DeprecationWarning] ${code}: ${message}`);
  }
}

/** Forgets which deprecations were reported. For tests. */
export function resetDeprecationWarnings(): void {
  reported.clear();
}

/** Code and message for the deprecated `customDistanceCalculator` option. */
export const CUSTOM_DISTANCE_CALCULATOR_DEPRECATION = {
  code: "NIST_PASSWORD_DEP001",
  message:
    "The customDistanceCalculator option of nist-password-validator is deprecated and will be removed in 6.0.0. Use matchingSensitivity and maxEditDistance instead.",
} as const;
