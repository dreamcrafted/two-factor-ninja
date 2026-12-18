# Two Factor Ninja Core (`@two-factor-ninja/core`)

Auditable, local-only `AGPL-3.0-only` security core library for [Two Factor Ninja](https://twofactorninja.com).

This repository contains the security-critical parsing, autofill, phishing-guard, delete-safety, Fastmail JMAP client, and Native Messaging protocol modules consumed by the packaged browser extensions and companion apps (which are distributed separately).

## Auditable Modules

| Module | Responsibility |
| --- | --- |
| [`src/extract-code.ts`](src/extract-code.ts) | Keyword-proximity & colon-fallback 4–8 character numeric and alphanumeric OTP extraction (`isOtpCode`, filtering phone numbers and non-OTP tokens) |
| [`src/fill-otp.ts`](src/fill-otp.ts) | Single and multi-box OTP field detection (including open Shadow DOM), React/Vue-safe value setting, and conditional form submit heuristics |
| [`src/delete-sms.ts`](src/delete-sms.ts) | Single incoming SMS bubble matching and strict single-message delete confirmation dialog guard (`confirmsSingleMessageDelete`) |
| [`src/delete-delay.ts`](src/delete-delay.ts) | Default 10-second (`DELETE_DELAY_MS`) cancelable cleanup window constant |
| [`src/domain-match.ts`](src/domain-match.ts) | Sender-brand vs. active-hostname confidence check for cross-domain mismatch warnings |
| [`src/magic-link.ts`](src/magic-link.ts) | `https:`-only magic sign-in link validation (`isSafeMagicLink`), extraction, and anti-danger-button confirmation heuristics |
| [`src/fastmail.ts`](src/fastmail.ts) | Fastmail JMAP session & inbox sync (`fastmailApiUrl` HTTPS host allowlist for `fastmail.com` / `fastmailusercontent.com`), token scrubbing, and Trash-only move (`role: 'trash'`) |
| [`src/companion.ts`](src/companion.ts) | Native Messaging (`com.darkfill.companion`) message validators and manifest helpers |
| [`docs/COMPANION_PROTOCOL.md`](docs/COMPANION_PROTOCOL.md) | Native Messaging stdio protocol specification for the macOS Companion |

## Verify Locally

```bash
npm install
npm run typecheck
npm run lint
npm test
```

## License & Commercial Dual-Licensing

Licensed under **`AGPL-3.0-only`** — see [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
For commercial dual-licensing inquiries, contact `strange.zoo7196@fastmail.com`.
