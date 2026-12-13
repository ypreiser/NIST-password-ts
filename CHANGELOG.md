# Changelog

All notable changes to this project are documented here.

---

## [5.0.0] - 2026-12-13

### Breaking

- **Node.js 20 is no longer supported.** `engines` is now `>=22`. Node.js 20 reached end of life in April 2026
- **ES module consumers must use named imports.** `import` now resolves to an ES module build that has named exports only. Named imports from the package root are unchanged (`import { validatePassword } from "nist-password-validator"`), and `require()` is unchanged. A default import (`import validator from "nist-password-validator"`), which worked against the CommonJS-only 4.x build, now fails; switch to named imports or `import * as validator`
- **Deep imports need the file extension.** The package now has an `exports` map. A deep import must name the built file with its extension (for example `nist-password-validator/dist/validators/lengthValidator.js`); extensionless deep imports no longer resolve
- **`minLength` and `maxLength` must be a number of at least 1.** `0`, `null` and other non-positive or non-numeric values are now reported as an error and the password is not accepted. Use `minLength: 1` where `0` was used to mean "no minimum"

### Added

- ES module build (`dist/index.mjs`, with `.d.mts` declarations) alongside the CommonJS build, and an `exports` map so `import` and `require` each resolve to the right one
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
