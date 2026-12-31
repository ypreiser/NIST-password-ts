# Changelog

All notable changes to this project are documented here.

---

## [5.2.0] - 2026-12-31

### Added

- **Machine-readable error codes.** Every result now has an `issues` array next to `errors`. It reports the same errors in the same order (`errors[i]` is `issues[i].message`), each with a `code` that stays the same when the wording of a message changes: `NOT_A_STRING`, `EMPTY`, `TOO_SHORT`, `TOO_LONG`, `BLOCKLISTED`, `BREACHED`, `BREACH_CHECK_UNAVAILABLE`, `BREACH_CHECK_SUPERSEDED` and `INVALID_OPTION`. Issues that depend on a value carry it (`minLength`, `maxLength`, `term`, `option`), so applications can translate or replace messages without parsing the English text. See "Error Codes" in the README
- `validatePassword`, `PasswordValidator`, `lengthValidator`, `blocklistValidator` and `hibpValidator` all return `issues`. `errorLimit` limits `issues` and `errors` alike
- Exported types `ValidationIssue`, `ValidationIssueCode` and `ValidationOptionName`

### Changed

- `errors` and every message are unchanged, so code that reads a result needs no change
- **TypeScript only:** `ValidationResult` now requires `issues`. Code that builds a `ValidationResult` itself (a test mock, or a wrapper that returns its own result under that type) must add `issues`, for example `issues: []`
- `blocklistValidator` is now declared to return `ValidationResult` (it returned the same shape under an inline type)

---

## [5.1.0] - 2026-12-29

These fixes close cases where a configured check could pass without working. Upgrading is recommended for every 5.0.0 user.

### Upgrading from 5.0.0

No API is removed, but some passwords and options that 5.0.0 accepted are now rejected:

- Fuzzy blocklist matching now counts insertions and deletions, so more passwords match a blocklist term
- Invalid options that 5.0.0 ignored or accepted (`NaN` matching options, an out-of-range `hibpDebounceMs`, invalid limits passed to the standalone `lengthValidator` or `blocklistValidator`) are now reported as errors, and the password is not accepted
- A breach check that cannot read a complete response from the service now reports `Unable to verify password against breach database. Please try again later.` instead of passing
- `customDistanceCalculator` still works but emits a deprecation warning; see Deprecated below

### Security

- **The breach check fails closed on an unusable response.** A successful HTTP status with an empty body, an HTML error page or malformed records used to count as "not breached". The status must now be exactly 200 (a `206 Partial Content` or other 2xx response is not a complete range), and the body must consist of `SUFFIX:COUNT` records. Otherwise validation reports `Unable to verify password against breach database. Please try again later.` Padding records with a count of 0 are accepted
- **Invalid fuzzy-matching options no longer disable the blocklist.** `matchingSensitivity: NaN` or `maxEditDistance: NaN` passed option validation (the checks used truthiness) and made every tolerance `NaN`, so even an exact blocklisted term was accepted. Both are now reported as errors, and a tolerance that is not a non-negative number (including from a `customDistanceCalculator`) falls back to exact matching

### Changed

- **Fuzzy matching finds insertions and deletions.** The blocklist compared terms only with parts of the password of the same length, so `examXple` and `exmple` were not matched against `example` with a tolerance of 1. Matching now uses approximate substring search (any length), so more passwords are rejected. Memory stays proportional to the term length, and run time stays in the same range (a few milliseconds for a 100,000-character password)
- **The standalone `lengthValidator` validates its limits** like `validatePassword` and `PasswordValidator`: `lengthValidator("x", 0)` and `lengthValidator("x", NaN)` are now invalid with the configuration error
- **`hibpDebounceMs` must be a finite number from 0 to 2147483647.** `NaN`, `Infinity` and larger values are reported as errors
- **The standalone `blocklistValidator` validates its options** like `validatePassword` and `PasswordValidator`: an invalid `matchingSensitivity`, `maxEditDistance`, `customDistanceCalculator` or `errorLimit`, a blocklist that is not an array, or a non-string entry makes the result invalid with the configuration error. `null` and `undefined` still mean "no blocklist". `errorLimit` applies to configuration errors as well
- `customDistanceCalculator`, when given, must be a function. A value that is not a function is reported, and is never called

### Deprecated

- **`customDistanceCalculator` will be removed in 6.0.0.** Use `matchingSensitivity` (tolerance as a share of the term length) and `maxEditDistance` (upper bound) instead. The option still works in 5.x. It is marked `@deprecated` in the type declarations, and the first validation that passes a calculator emits a `DeprecationWarning` with code `NIST_PASSWORD_DEP001` (in browsers, a `console.warn`), once per loaded copy of the package. In Node.js, `--no-deprecation` silences the warning and `--throw-deprecation` turns it into an error, which helps find remaining uses

### Fixed

- A blocklist containing a non-string entry (`null`, a number, or a hole in a sparse array) made validation throw `TypeError`. It now returns `Blocklist entries must be strings.`
- The HIBP debouncer cache kept one entry per delay ever used. Idle debouncers are now removed
- The documentation said `👍🏾` counts as one character; it is two code points. The internal helper `getUtf8Length` is now `getCodePointLength` (the old name remains as a deprecated alias for deep imports)

---

## [5.0.0] - 2026-12-13

### Breaking

- **Node.js 20 is no longer supported.** `engines` is now `>=22`. Node.js 20 reached end of life in April 2026
- **Deep imports need the file extension.** The package now has an `exports` map. A deep import must name the built file with its extension (for example `nist-password-validator/dist/validators/lengthValidator.js`); extensionless deep imports no longer resolve
- **`minLength` and `maxLength` must be a number of at least 1.** `0`, `null` and other non-positive or non-numeric values are now reported as an error and the password is not accepted. Use `minLength: 1` where `0` was used to mean "no minimum"

### Added

- ES module build (`dist/index.mjs`, with `.d.mts` declarations) alongside the CommonJS build, and an `exports` map so `import` and `require` each resolve to the right one
- Default export carrying the same functions as the named exports, so `import validator from "nist-password-validator"` keeps working now that `import` resolves to the ES module build. Named imports remain the recommended form
- `LICENSE` file (MIT, as already declared in `package.json`)
- `SECURITY.md` with supported versions and how to report a vulnerability privately
- `homepage`, `bugs` and `engines` (Node.js 22 or later) in `package.json`
- README badges, a short feature summary and a comparison with related packages

### Changed

- CI tests Node.js 22 and 24
- npm keywords and description now describe what the package does
- The packed-package check also compiles an ES module consumer and a bundler-resolution consumer, and runs the package through both `import` and `require`

### Fixed

- `minLength` or `maxLength` set to `0`, `null` or any other non-positive or non-numeric value is now reported as an error. Previously such values skipped validation, and `minLength: 0` or `null` switched the minimum length off, so a 1-character password was accepted

### Maintenance

- Updated the development toolchain (vitest 4.1.12, typescript-eslint, eslint, TypeScript 5.9); `npm audit` reports no vulnerabilities
- Removed the unused `eslint-define-config` development dependency
- Added Dependabot for npm and GitHub Actions updates
- Development toolchain moved to vitest 5, tsup 9 and eslint 10, which need Node.js 22 or later; the built output is unchanged
- Removed the unused `@eslint/js` development dependency
- Dependabot updates the vitest packages together and leaves `@types/node` on the major matching the oldest supported Node.js

---

## [4.0.0] - 2026-12-02

### Breaking

Passwords and options that were accepted by 3.x can now be rejected:

- `PasswordValidator` enforces the default minimum length of 15 and the default maximum of 100,000 when they are not configured
- Leading/trailing whitespace no longer counts towards `minLength`, and `maxLength` applies to the raw input including padding
- An invalid `errorLimit`, `NaN` for `minLength` / `maxLength`, or an out-of-range `hibpTimeoutMs` makes the result invalid
- Input longer than `maxLength` reports only the maximum-length error
- With `hibpDebounceMs`, a call superseded by a newer call with a different password resolves as invalid instead of sharing the newer result
- Blocklist matching changed: case folding and Unicode normalization match more variants, and a tolerance covering a whole term now means exact matching
- The published package contains only `dist/`, `README.md` and `CHANGELOG.md`

### Security

- An invalid `errorLimit` (`NaN`, zero, negative, not a number) can no longer turn a failing password into a valid one. `isValid` is now tracked independently of how many errors are returned, and an invalid limit is reported as an error
- `PasswordValidator` now enforces the default minimum length of 15 when `minLength` is not set, as `validatePassword` already did. Both entry points share one validation pipeline
- `NaN` for `minLength` or `maxLength` is reported as an error instead of silently disabling the limit
- HIBP lookups have a deadline covering the request and the response body (`hibpTimeoutMs`, default 5000 ms); on timeout the existing "Unable to verify" error is returned. The timeout must be finite and between 1 and 2147483647 ms
- Debounced HIBP checks no longer return another password's result. A call replaced by a newer call with a different password now resolves as invalid with "Breach check was superseded by a newer validation and was not completed."
- `PasswordValidator` instances keep their own debounce state, so separate instances never supersede each other
- Blocklist scan now works on Unicode code points, so emoji and other characters outside the BMP can no longer hide a blocked term
- Blocklist comparison is NFC-normalized on both the password and the terms
- Blocklist scan is linear in password length (was quadratic)
- Input longer than `maxLength` is rejected on its raw length, before it is trimmed, counted, scanned against the blocklist or hashed. The maximum applies to the raw input, so whitespace padding cannot get an oversized input past it. Oversized input reports only the maximum-length error (plus any invalid-option errors)
- `PasswordValidator` now applies the default `maxLength` (100,000) when none is configured, as `validatePassword` already did
- Blocklist fuzzy matching uses a threshold-bounded edit distance, and a plain substring search when no edits are allowed, so long blocklist terms no longer cost a full edit-distance matrix per position
- Blocklist comparison uses Unicode default case folding, so every case variant of a symbol matches: Greek final and medial sigma, and sharp S (`ß`, `ẞ`, `SS`). Dotless `ı` stays distinct from `i`

### Fixed

- Non-string input returns an invalid result (`Password must be a string.`) from both entry points instead of throwing a `TypeError`
- The package now ships TypeScript declarations (`types` points at `dist/index.d.ts`); previously strict consumers failed with `TS7016`
- A blocklist tolerance that covers a whole term (`matchingSensitivity: 1`, or a large `customDistanceCalculator` result) no longer rejects every password; it falls back to exact matching
- `trimWhitespace` (default `true`) now applies to the minimum-length and blocklist checks; previously only the empty-password check used the trimmed value
- With trimming on, the HIBP check covers both the trimmed password and the original input (two requests when they differ), so a breached credential is rejected whichever form the application stores

### Changed

- README: recommend running the HIBP check on submit or blur rather than while typing, and describe what `hibpDebounceMs` does and does not do
- README: state the SP 800-63B-4 length requirements precisely and document the fuzzy substring blocklist as an optional policy beyond NIST
- README: explain that the breach check does not cover service-specific expected values, and show the whole-password comparison an application needs for them
- Published package contains only `dist/`, `README.md` and `CHANGELOG.md`
- CI and the publish workflow compile a strict TypeScript consumer against the packed tarball

---

## [3.1.0] - 2026-02-01

### Added

- `hibpDebounceMs` option to debounce HIBP API calls during live validation

---

## [3.0.3] - 2025-11-13

### Fixed

- Fixed CHANGELOG.md for consistncy

### Added

- Added github workflow

---

## [3.0.2] - 2025-10-29

### Fixed

- Fixed minor bugs

### Added

- Added HIBP (Have I Been Pwned) support to `PasswordValidator` class
- Added `forceConsistentCasingInFileNames` to TypeScript config for cross-platform compatibility
- Added ESLint ignore patterns for dist, node_modules, and coverage folders

### Changed

- Removed console logging from library code (better separation of concerns)
- Updated minEditDistance parameter documentation to indicate it's a legacy parameter
- Fixed README.md and JSDoc documentation

---

## [3.0.1] - 2025-01-23

### removed

- unused devDependencies: vite, semantic-release

---

## [3.0.0] - 2025-01-20

### Added

- New `PasswordValidator` class for stateful validation with reusable configuration
- `updateConfig` method to dynamically modify validation rules

### Changed

- BREAKING: Deleted `minEditDistance`
- Updated documentation to reflect new class-based approach

---

## [2.1.0] - 2025-01-12

### Added

- Introduced the `errorLimit` feature to control the maximum number of validation errors returned, improving feedback clarity and performance.
- Updated README to include detailed documentation and examples for the `errorLimit` option.

### Fixed

- Negative length option handling.

---

## [2.0.2] - 2025-01-06

### Fixed

- Empty string handling in blocklist.

---

## [2.0.1] - 2024-12-31

### Added

- Improved the efficiency of the blocklist validator.
- Added a detailed example to the README for customizing the blocklist with personal information.

### Fixed

- Disabled `minEditDistance` to prevent false positives caused by short blocklist terms.
- Updated the README for better clarity and usage details.
- Adjusted the Levenshtein Distance algorithm to better handle UTF-8 characters.

---

## [2.0.0] - 2024-12-22

### Breaking Changes

- Removed `fuzzyTolerance` parameter.
- Replaced static fuzzy matching with a dynamic system.

### Added

- New blocklist validation configuration options:
  - `matchingSensitivity`
  - `minEditDistance`
  - `maxEditDistance`
  - `customDistanceCalculator`
  - `trimWhitespace`
- Comprehensive documentation and examples for the new matching system.
- Improved handling of Unicode characters for blocklist validation.
- Optional whitespace trimming for passwords and blocklist terms:
  - Enabled by default (NIST recommendation).
  - Configurable via the `trimWhitespace` option.

### Fixed

- Resolved an issue where short blocklist terms caused excessive false positives.

### Migration Guide

Users upgrading from `1.x.x` to `2.0.0` should:

1. Replace `fuzzyTolerance` with the new configuration options (`matchingSensitivity`, `minEditDistance`, `maxEditDistance`, or `customDistanceCalculator`).
2. Review and test existing blocklists to ensure compatibility with the new dynamic matching algorithm.
3. Update integration tests to align with the updated API.

---

## [1.0.7] - 2024-12-19

### Fixed

- Resolved a bug where short blocklist terms caused false positives.
- Updated README for better clarity.

---

## [1.0.6] - 2024-12-18

### Added

- Added padding for HIBP (Have I Been Pwned) API integration.

---

## [1.0.5] - 2024-12-17

### Fixed

- Minor corrections in the README.

---

## [1.0.4] - 2024-12-15

### Added

- New test cases for additional validation scenarios.
- Improved code documentation with JSDoc comment blocks.
- README updates for detailed usage examples.

---

## [1.0.3] - 2024-12-12

### Changed

- Terminology update: Replaced "blacklist" with "blocklist."
- Updated default maximum password length to 100K characters.

### Added

- Expanded test coverage with new cases.
- Added project keywords for discoverability.

---

## [1.0.2] - 2024-12-12

### Fixed

- Export issues resolved for smoother library usage.
- README corrections for consistency.

---

## [1.0.1] - 2024-12-12

### Changed

- Renamed the library file from `nist-password-validator.js` to `nist-password-validator`.

---
