# Security Policy

## Supported versions

Security fixes are released for the latest major version.

| Version | Supported |
| ------- | --------- |
| 5.x     | Yes       |
| < 5.0   | No        |

Versions before 4.0.0 contain known security issues that are fixed in 4.0.0, and 4.0.0 accepts `minLength: 0`, which disables the minimum length; that is fixed in 5.0.0. In 5.0.0, a malformed or partial response from the breach service, or `NaN` fuzzy-matching options, can let a password pass a check that did not work; that is fixed in 5.1.0 (see [CHANGELOG.md](CHANGELOG.md)). Please upgrade to the latest 5.x release.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub: go to the repository's **Security** tab and choose **Report a vulnerability**, or use this link:

https://github.com/ypreiser/NIST-password-ts/security/advisories/new

Include, as far as you can:

- the version affected
- what an attacker can do (for example: a password that should be rejected is accepted, or validation can be made to hang)
- a minimal example that reproduces it

## What to expect

- You will get an acknowledgement once the report has been read.
- If the report is confirmed, a fix is prepared privately, released as a new version, and described in the changelog. You will be credited unless you ask not to be.
- If the report is not considered a vulnerability, you will be told why.

## Scope

In scope: anything that makes this library accept a password it is configured to reject, leak a password or more of its hash than the 5-character prefix sent to Have I Been Pwned, or consume unbounded time or memory on untrusted input.

Out of scope: vulnerabilities in the Have I Been Pwned service itself, and issues that only affect the development dependencies of this repository.

## Verifying a release

Releases are published from GitHub Actions with npm provenance. You can check that an installed copy was built from this repository:

```bash
npm audit signatures
```
