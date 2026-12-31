# **NIST Password Validator**

[![npm version](https://img.shields.io/npm/v/nist-password-validator)](https://www.npmjs.com/package/nist-password-validator)
[![CI](https://github.com/ypreiser/NIST-password-ts/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/ypreiser/NIST-password-ts/actions/workflows/ci.yml)
[![types included](https://img.shields.io/npm/types/nist-password-validator)](https://www.npmjs.com/package/nist-password-validator)
[![zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](https://www.npmjs.com/package/nist-password-validator?activeTab=dependencies)
[![bundle size](https://img.shields.io/bundlephobia/minzip/nist-password-validator)](https://bundlephobia.com/package/nist-password-validator)
[![license: MIT](https://img.shields.io/npm/l/nist-password-validator)](LICENSE)

Password validation for Node.js and the browser, based on [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html).

- **Length rules from the current NIST guidance**: 15-character minimum by default, no composition rules, lengths counted in Unicode code points.
- **Breached-password check**: looks the password up in [Have I Been Pwned](https://haveibeenpwned.com/Passwords) using k-anonymity, so only the first 5 characters of its SHA-1 hash leave the machine.
- **Optional fuzzy blocklist**: reject passwords containing your product name, the username, or close variants.
- **Zero dependencies**, TypeScript types included, CommonJS and ES module builds.
- **Verifiable releases**: published from GitHub Actions with [npm provenance](https://docs.npmjs.com/generating-provenance-statements).

```typescript
import { validatePassword } from "nist-password-validator";

const result = await validatePassword("hunter2");
if (!result.isValid) {
  console.log(result.errors); // includes "Password must be at least 15 characters."
}
```

Try it out: [Test the library with a user-friendly front-end demo site.](https://nist-password-validator.netlify.app/)

### **How it compares**

| | This library | [`zxcvbn`](https://www.npmjs.com/package/zxcvbn) | [`password-validator`](https://www.npmjs.com/package/password-validator) |
| --- | --- | --- | --- |
| Approach | Rules from NIST SP 800-63B-4 | Estimates how guessable a password is | Schema of rules you define |
| Composition rules (uppercase, digits, symbols) | None, as NIST advises | None | The main feature |
| Breached-password check | Yes, via Have I Been Pwned | No (bundled common-password lists) | No |
| Needs network access | Only for the breach check, which can be turned off | No | No |

These solve different problems and can be combined: a strength estimator gives users feedback while they type, and this library decides whether a password meets a policy based on the NIST guidance.

---

## **Introduction**

This library provides password validation based on the [NIST Digital Identity Guidelines (SP 800-63B-4)](https://pages.nist.gov/800-63-4/sp800-63b.html). It supports Unicode, breach checks, customizable rules, and error limits for flexible feedback.

It is a building block, not a certification: using it does not by itself make a system NIST-compliant. Some options (see [What goes beyond NIST](#what-goes-beyond-nist)) are stricter or different from what the guidelines specify.

---

## **What the NIST guidelines require**

SP 800-63B-4 sets these requirements for passwords:

- **Minimum length**: passwords used as a single authentication factor must be at least **15 characters**. Passwords used only as part of multi-factor authentication may be shorter, but must be at least **8 characters**.
- **Maximum length**: verifiers should accept passwords of at least **64 characters**.
- **No composition rules**: do not require mixtures of character types.
- **Unicode**: accept Unicode characters, with each code point counted as one character.
- **Blocklist**: compare the **entire** prospective password against a list of known commonly used, expected, or compromised passwords. The comparison is on the whole password, not on substrings or words inside it.

How this library maps to them:

| Requirement | In this library |
| --- | --- |
| Minimum length | `minLength`, default **15**. Set `minLength: 8` only when the password is used solely as part of MFA. |
| Maximum length | `maxLength`, default 100,000. |
| No composition rules | None are applied. |
| Unicode | Lengths are counted in Unicode code points. |
| Blocklist: compromised passwords | `hibpCheck` (on by default) compares the whole password against the Have I Been Pwned breach corpus. |
| Blocklist: values specific to your service | **Not covered by this library.** See below. |

### **What you still need to add: service-specific values**

The breach check covers passwords known from breaches. It knows nothing about your service. NIST's blocklist is also expected to include values an attacker would try against *your* system in particular, such as the name of the service, the username, and close variants of them.

That is a whole-password comparison you do in your application, because only your application knows those values:

```typescript
import { validatePassword } from "nist-password-validator";

function isExpectedValue(password: string, username: string): boolean {
  const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase();
  const expected = [username, "acme", "acme corp", "acmecorp"].map(normalize);
  return expected.includes(normalize(password)); // whole password, not a substring
}

async function checkNewPassword(password: string, username: string) {
  // Validate first: this rejects oversized input before anything else touches
  // it, so the comparison below only ever normalizes input within maxLength.
  const result = await validatePassword(password);
  if (result.isValid && isExpectedValue(password, username)) {
    return { isValid: false, errors: ["Choose a password that is harder to guess."] };
  }
  return result;
}
```

This is separate from the `blocklist` option described next, which matches *substrings* and is a stricter policy of its own.

### **What goes beyond NIST**

- **Fuzzy substring blocklist** (`blocklist`): rejects passwords that *contain* something similar to a listed term. This is an optional policy of your own, for example to keep your product name or the username out of passwords. It is not the whole-password comparison NIST specifies, and it rejects passwords NIST would accept. Leaving `blocklist` unset leaves only the breach check, which does not include the service-specific comparison described above.
- **Whitespace trimming** (`trimWhitespace`): see [Whitespace Handling](#whitespace-handling).

---

## **Features**

- **Length Validation Based on NIST SP 800-63B-4**:
  - Minimum (default 15) and maximum length, counted in Unicode code points.
  - Optional whitespace trimming.
- **Error Limiting**:
  - Control the number of errors returned for a password.
  - Balance detailed feedback and performance.
- **Machine-Readable Error Codes**:
  - Every error also comes as an issue with a stable `code`, for translation and custom messages.
- **HIBP Integration**:
  - Check passwords against the **Have I Been Pwned (HIBP)** breach database.
- **Optional Blocklist with Fuzzy Matching** (stricter than NIST):
  - Detect passwords that contain something similar to blocklisted terms.
  - Customizable sensitivity and matching rules.
- **Flexible Configuration**:
  - Adjustable length limits, blocklists, and sensitivity.
  - Toggle HIBP checks for local environments.

---

## **Installation**

Install via npm:

```bash
npm install nist-password-validator
```

Requires Node.js 22 or later, or any modern browser. Works with `import` and `require`:

```typescript
import { validatePassword } from "nist-password-validator"; // ES modules, TypeScript
```

```javascript
const { validatePassword } = require("nist-password-validator"); // CommonJS
```

---

## **Usage**

### **Basic Example**

```typescript
import { validatePassword } from "nist-password-validator";

async function checkPassword() {
  const result = await validatePassword("examplepassword");
  if (!result.isValid) {
    console.log("Password validation failed:", result.errors);
  } else {
    console.log("Password is valid!");
  }
}

checkPassword();
```

### **Using the PasswordValidator Class**

For scenarios where you need to reuse the same validation configuration or update it dynamically:

```typescript
import { PasswordValidator } from "nist-password-validator";

// Create a validator with initial options
const validator = new PasswordValidator({
  minLength: 8,
  maxLength: 64,
  blocklist: ["password", "admin"],
});

// Validate a password
async function validateWithClass() {
  const result = await validator.validate("mypassword123");
  console.log(result.isValid ? "Valid!" : "Invalid:", result.errors);
}

// Update configuration as needed
validator.updateConfig({
  minLength: 12, // This will merge with existing config
  errorLimit: 2,
});

// Validate again with new config
validateWithClass();
```

The `PasswordValidator` class provides several benefits:

- **Reusable Configuration**: Create a validator instance with your preferred settings
- **Dynamic Updates**: Change validation rules on the fly with `updateConfig`
- **Consistent Validation**: Ensure the same rules are applied across multiple password checks
- **Memory Efficient**: Reuse the same validator instance instead of creating new configurations

Methods:

- `constructor(options?: ValidationOptions)`: Create a new validator with optional initial options
- `validate(password: string): Promise<ValidationResult>`: Validate a password using current configuration
- `updateConfig(options: ValidationOptions): void`: Update the current configuration by merging new options

`PasswordValidator` and `validatePassword` run the same checks with the same defaults. In particular, both enforce a minimum length of 15 when `minLength` is not set.

### **Custom Configuration**

```typescript
async function checkCustomPassword() {
  const result = await validatePassword("myp@ssw0rd!", {
    minLength: 10, // Custom minimum length (default: 15)
    maxLength: 500000, // Custom maximum length (default: 100K)
    hibpCheck: false, // Disable HIBP check if using local hash database
    hibpTimeoutMs: 3000, // Deadline for each HIBP lookup (default: 5000)
    blocklist: ["password"], // Custom blocklist
    matchingSensitivity: 0.2, // Custom matching sensitivity (default: 0.25)
    trimWhitespace: true, // Handle leading/trailing whitespace (default: true)
    errorLimit: 3, // Maximum number of errors returned (default: Infinity)
  });

  if (!result.isValid) {
    console.log("Password validation failed:", result.errors);
  } else {
    console.log("Password is valid!");
  }
}

checkCustomPassword();
```

---

### **Error Limit Feature**

The `errorLimit` option allows users to control how many errors are returned during validation. This helps balance:

- **Performance**: Avoid unnecessary checks after reaching the limit.
- **Feedback**: Provide detailed insights without overwhelming users.

#### **Example Usage**

```typescript
const result = await validatePassword("mypassword", {
  errorLimit: 2, // Report up to 2 errors
});
console.log(result.errors); // Returns a maximum of 2 errors
```

- **Default**: Unlimited errors (`errorLimit` defaults to `Infinity`).
- **Customizable**: Adjust based on user needs or environment constraints.
- **Only limits the messages**: `isValid` is `false` whenever any check fails, whatever the limit.
- **Must be a number of at least 1**: any other value (including `NaN`) is reported as an error and the password is not accepted.

---

### **Error Codes (`issues`)**

Every result has an `issues` array next to `errors`. It reports the same errors in the same order (`errors[i]` is `issues[i].message`), with a `code` that does not change when the wording of a message does. Use it to translate messages or show your own, instead of matching the English text.

```typescript
const result = await validatePassword("short", { minLength: 12 });
// result.errors: ["Password must be at least 12 characters."]
// result.issues: [{
//   code: "TOO_SHORT",
//   message: "Password must be at least 12 characters.",
//   minLength: 12,
// }]
```

| Code | Meaning | Extra field |
| --- | --- | --- |
| `NOT_A_STRING` | The password is not a string | |
| `EMPTY` | The password is empty (after trimming, unless `trimWhitespace` is `false`) | |
| `TOO_SHORT` | Fewer characters than the minimum | `minLength` |
| `TOO_LONG` | More characters than the maximum | `maxLength` |
| `BLOCKLISTED` | Contains, or nearly contains, a blocklist term | `term` |
| `BREACHED` | Found in a known data breach | |
| `BREACH_CHECK_UNAVAILABLE` | The breach check could not be completed; the password was not checked | |
| `BREACH_CHECK_SUPERSEDED` | A debounced breach check was replaced by a newer validation; the password was not checked | |
| `INVALID_OPTION` | An option has an invalid value (a configuration error, not a property of the password) | `option` |

Translating with the codes:

```typescript
import { validatePassword, type ValidationIssue } from "nist-password-validator";

function translate(issue: ValidationIssue): string {
  switch (issue.code) {
    case "TOO_SHORT":
      return t("password.tooShort", { min: issue.minLength });
    case "TOO_LONG":
      return t("password.tooLong", { max: issue.maxLength });
    case "BLOCKLISTED":
      return t("password.blocklisted", { term: issue.term });
    case "BREACHED":
      return t("password.breached");
    case "BREACH_CHECK_UNAVAILABLE":
    case "BREACH_CHECK_SUPERSEDED":
      return t("password.tryAgain");
    default:
      return issue.message; // NOT_A_STRING, EMPTY, INVALID_OPTION
  }
}

const result = await validatePassword(password);
const messages = result.issues.map(translate);
```

- TypeScript narrows an issue by its `code`, so `issue.minLength` is only available on a `TOO_SHORT` issue.
- `errorLimit` limits `issues` and `errors` alike.
- The standalone `lengthValidator`, `blocklistValidator` and `hibpValidator` return `issues` too.
- The types `ValidationIssue`, `ValidationIssueCode` and `ValidationOptionName` are exported.

---

### **Validators**

#### **1. Length Validation**

Ensures the password meets specified length requirements based on Unicode code points.

```typescript
import { lengthValidator } from "nist-password-validator";

const result = lengthValidator("mypassword", 8, 64);
console.log(result.errors);
```

The limits follow the same rules as `minLength` and `maxLength`: each must be a number of at least 1, and the minimum cannot exceed the maximum. Invalid limits (`0`, `NaN`, `null`, …) make the result invalid with the configuration error.

Lengths are counted in code points, not grapheme clusters: `"👍"` counts as 1 and `"👍🏾"` (emoji plus skin-tone modifier) as 2.

#### **2. Blocklist Validation**

Prevents passwords that resemble blocked terms using fuzzy matching.

```typescript
import { blocklistValidator } from "nist-password-validator";

const result = blocklistValidator("myp@ssword", ["password"], {
  matchingSensitivity: 0.25,
});
console.log(result.errors);
```

A term matches when some part of the password, of any length, is within the tolerance of it in Levenshtein distance: substitutions (`exXmple`), insertions (`examXple`) and deletions (`exmple`) each count as one edit. The tolerance is `floor(term length × matchingSensitivity)`, capped at `maxEditDistance`; a tolerance of 0, or one covering the whole term, means exact matching.

- `matchingSensitivity` must be a number from 0 to 1, and `maxEditDistance` a number of at least 0 (`Infinity` means no cap). `NaN` is reported as an error.
- Every blocklist entry must be a string. Any other entry is reported as `Blocklist entries must be strings.` and the password is not accepted.
- **`customDistanceCalculator` is deprecated and will be removed in 6.0.0.** Use `matchingSensitivity` and `maxEditDistance` instead. Until then it still works, and the first validation that uses it reports a `DeprecationWarning` (in browsers, a `console.warn`). The warning appears once per loaded copy of the package: an application that loads both the CommonJS and ES module builds may see it twice. When given, it must be a function. If it returns anything other than a non-negative number, the term is matched exactly. An invalid setting never switches matching off.
- The standalone `blocklistValidator` applies the same rules as `validatePassword`: invalid options (including `errorLimit`) or blocklist entries make the result invalid, with the configuration errors as the messages, limited by `errorLimit`. `null` and `undefined` still mean "no blocklist".

#### **3. HIBP Validation**

Checks passwords against the **Have I Been Pwned** breach database.

```typescript
import { hibpValidator } from "nist-password-validator";

hibpValidator("mypassword123").then((result) => console.log(result.errors));
```

The lookup has a deadline (`hibpTimeoutMs`, default 5000 ms) that covers both the request and the response body. If the service fails, does not answer in time, or answers with anything other than HTTP 200 and a complete range response (a partial `206` response, an empty body, an HTML error page, malformed records), validation returns `Unable to verify password against breach database. Please try again later.` and the password is not accepted.

#### **When to run the breach check**

Run the breach check once the user has finished entering the password: on submit, or when the field loses focus. Do not run it on every keystroke. Each lookup sends the first 5 characters of the password's SHA-1 hash to the HIBP service, so checking while the user types sends lookups for partial passwords and adds load for no benefit.

For feedback while the user types, turn the breach check off and use the local checks only:

```typescript
import { validatePassword } from "nist-password-validator";

// While typing: local checks only, nothing leaves the browser
async function onInput(value: string) {
  const result = await validatePassword(value, { hibpCheck: false });
  showErrors(result.errors);
}

// On blur or submit: full validation, including the breach check
async function onSubmit(value: string) {
  const result = await validatePassword(value);
  if (!result.isValid) showErrors(result.errors);
  return result.isValid;
}
```

#### **When the breach service is unavailable**

A password that could not be checked is never reported as valid. If the lookup fails or times out, `isValid` is `false` and the result has a `BREACH_CHECK_UNAVAILABLE` issue. A server that trusts `isValid` therefore rejects sign-ups and password changes while the service is unreachable.

That is the safe default. If you prefer to keep accepting passwords during an outage, decide it in your own code, where the decision is visible:

```typescript
const result = await validatePassword(password);

const onlyBreachCheckFailed =
  !result.isValid &&
  result.issues.every((issue) => issue.code === "BREACH_CHECK_UNAVAILABLE");

if (onlyBreachCheckFailed) {
  // Length and blocklist checks passed; only the breach lookup could not run.
  // Accept the password, record that the check is pending, and run it again
  // later (for example at the next sign-in).
}
```

If you accept a password this way, do run the check again later. Otherwise an outage is a window in which breached passwords are accepted for good.

#### **HIBP Debouncing (`hibpDebounceMs`)**

`hibpDebounceMs` delays the lookup until calls have stopped for the given time:

```typescript
const result = await validatePassword("mypassword", {
  hibpDebounceMs: 300, // Wait 300ms after the last call before calling HIBP
});
```

- **Default**: Disabled (HIBP calls are immediate). `0` also disables it
- **Must be a finite number of milliseconds from 0 to 2147483647** (the longest timer delay). `NaN`, `Infinity`, negative and larger values are reported as an error
- **It reduces lookups; it does not wait for the user to finish.** A lookup is still sent whenever the user pauses for longer than the delay, including in the middle of typing. Prefer the submit/blur pattern above; use debouncing only if you have a reason to check before submission.
- Only the latest password is checked. A call replaced by a newer call with a different password resolves as invalid with a "superseded" error, so ignore results for input that is no longer current
- Intended for a single input field. On a server, leave it unset, or use one `PasswordValidator` instance per user, because calls to `validatePassword` with the same delay share one debouncer

---

### **Whitespace Handling**

Removes leading/trailing whitespace before the minimum-length and blocklist checks. Enabled by default. NIST permits, but does not require, removing leading and trailing whitespace; set `trimWhitespace: false` to validate the input exactly as given.

```typescript
// Default: Trims whitespace
const result1 = await validatePassword("  mypassword  ");

// Disable trimming
const result2 = await validatePassword("  mypassword  ", {
  trimWhitespace: false,
});
```

- The minimum length and the blocklist check use the trimmed password, so padding does not help reach `minLength`.
- The maximum length applies to the input as given, padding included, so an oversized input is rejected before any further work.
- The HIBP check covers both the trimmed password and the original input (two requests when they differ), because your application may store either one.
- Store and verify the same form consistently: if you rely on trimming, trim at signup and at login.

---

## **Network Access and Privacy**

The only network requests this package makes are to the [Pwned Passwords API from Have I Been Pwned](https://haveibeenpwned.com/API/v3#PwnedPasswords) for breach checks. These checks are enabled by default.

- The package hashes the password locally and sends only the first five hexadecimal characters of the SHA-1 hash to `api.pwnedpasswords.com`. The plaintext password and full hash stay in your application.
- If trimming changes the password, the package checks both the original and trimmed versions in separate requests.
- Each request asks for response padding to make it harder to infer the hash prefix from the response size.
- The package includes no telemetry, analytics or tracking.

For **fully offline validation**, set `hibpCheck: false` in `validatePassword` or `PasswordValidator`. Calling `hibpValidator` directly always performs a network lookup.

---

## **Security Considerations**

- Normalize passwords to UTF-8 before hashing.
- Use local hash databases for HIBP checks in high-security environments.
- Customize blocklists with sensitive or organization-specific terms.
- Implement rate limiting for external API calls.

---

## **Contributing**

We welcome contributions! Fork the repo, create a branch, and submit a pull request.

---

## **License**

This library is released under the [MIT License](LICENSE).
