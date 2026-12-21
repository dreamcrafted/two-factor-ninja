# Two Factor Ninja Core (`@two-factor-ninja/core`)

[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-93c5fd?style=flat-square)](LICENSE)
[![Architecture: Local-Only](https://img.shields.io/badge/Architecture-Local--Only_%C2%B7_Zero_Cloud-7dcea0?style=flat-square)](#architecture)
[![TypeScript: Strict](https://img.shields.io/badge/TypeScript-Strict-3178c6?style=flat-square)](tsconfig.json)
[![Website](https://img.shields.io/badge/Website-twofactorninja.com-111b30?style=flat-square)](https://twofactorninja.com)

Auditable, local-only `AGPL-3.0-only` security core library for [Two Factor Ninja](https://twofactorninja.com).

This repository contains the security-critical parsing, autofill, phishing-guard, delete-safety, Fastmail JMAP client, and Native Messaging protocol modules consumed by the packaged browser extensions and companion apps (which are distributed separately).

## Architecture

![Two Factor Ninja Security Core Architecture](docs/architecture.svg)

- **Local-only processing:** Message parsing, OTP extraction, link validation, and DOM autofill run entirely on the user's device with zero cloud relay servers or telemetry.
- **Phishing & fill safety:** Sender-brand vs. active-hostname verification (`domain-match.ts`) warns on lookalike login pages, while `fill-otp.ts` handles single/multi-box inputs, iframes, and open Shadow DOM safely.
- **Safe cancelable cleanup:** A 5-second cancelable countdown (`delete-delay.ts`) gates single-bubble SMS deletion (`delete-sms.ts` rejects chat/conversation dialogs) and Trash-only Fastmail moves (`fastmail.ts` moves to `role: 'trash'` and never permanently destroys).

## Auditable Modules

| Module | Responsibility |
| --- | --- |
| [`src/extract-code.ts`](src/extract-code.ts) | Keyword-proximity & colon-fallback 4–8 character numeric and alphanumeric OTP extraction (`isOtpCode`, filtering phone numbers and non-OTP tokens) |
| [`src/fill-otp.ts`](src/fill-otp.ts) | Single and multi-box OTP field detection (including open Shadow DOM), React/Vue-safe value setting, and conditional form submit heuristics |
| [`src/delete-sms.ts`](src/delete-sms.ts) | Single incoming SMS bubble matching and strict single-message delete confirmation dialog guard (`confirmsSingleMessageDelete`) |
| [`src/delete-delay.ts`](src/delete-delay.ts) | Default 5-second (`DELETE_DELAY_MS`) cancelable cleanup window constant |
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
