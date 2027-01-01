# Two Factor Ninja Core (`@two-factor-ninja/core`)

[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-93c5fd?style=flat-square)](LICENSE)
[![Architecture: Local-Only](https://img.shields.io/badge/Architecture-Local--Only_%C2%B7_Zero_Cloud-7dcea0?style=flat-square)](#architecture)
[![TypeScript: Strict](https://img.shields.io/badge/TypeScript-Strict-3178c6?style=flat-square)](tsconfig.json)
[![Website](https://img.shields.io/badge/Website-twofactorninja.com-111b30?style=flat-square)](https://twofactorninja.com)

Auditable, local-only `AGPL-3.0-only` security core library for [Two Factor Ninja](https://twofactorninja.com). Contains the parsing, autofill, phishing-guard, delete-safety, Fastmail JMAP client, and Native Messaging protocol modules consumed by the packaged browser extensions and companion apps (distributed separately).

## Architecture

![Two Factor Ninja Security Core Architecture](docs/architecture.svg)

- **Local-only processing:** OTP extraction, link validation, domain checks, and DOM autofill run entirely on-device with zero cloud relay servers or telemetry.
- **Phishing & fill safety:** Sender-brand vs. active-hostname checks (`domain-match.ts`) warn on lookalike pages; `fill-otp.ts` handles single/multi-box inputs, iframes, and open Shadow DOM.
- **Safe cancelable cleanup:** A 5-second cancelable countdown (`delete-delay.ts`) gates SMS cleanup (`delete-sms.ts` tries single-bubble delete first, rejecting chat/conversation dialogs, with an incoming-only recoverable 30-day Trash fallback) and Trash-only Fastmail moves (`fastmail.ts` moves to `role: 'trash'` and never permanently destroys).

## Modules

Public API modules are re-exported from [`src/index.ts`](src/index.ts):

| Module | Responsibility |
| --- | --- |
| [`src/extract-code.ts`](src/extract-code.ts) | 4–8 char numeric/alphanumeric OTP extraction (`extractCode`, `explainCode`, `isOtpCode`), filtering phones, dates/years, currency, and non-OTP tokens |
| [`src/fill-otp.ts`](src/fill-otp.ts) | Single and multi-box OTP detection/filling incl. open Shadow DOM (`fillOtp`, `fillOtpAsync`, `hasOtpField`, `findOtpAnchorElements`, `shouldRequestSubmit`) |
| [`src/delete-sms.ts`](src/delete-sms.ts) | Single incoming SMS bubble matching and strict delete/Trash dialog guards (`confirmsSingleMessageDelete`, `canTrashIncomingOnlyThread`, `confirmsRecoverableChatTrash`) |
| [`src/delete-delay.ts`](src/delete-delay.ts) | Default 5-second (`DELETE_DELAY_MS = 5_000`) cancelable cleanup window constant |
| [`src/domain-match.ts`](src/domain-match.ts) | Domain parsing, local/IP host checks (`isIpLiteral`, `isLocalOrIpHost`), and sender-to-host phishing warnings (`matchSenderToHost`) |
| [`src/magic-link.ts`](src/magic-link.ts) | `https:`-only magic-link validation (`isSafeMagicLink`, max 4096 chars, rejects control chars, credentials, and local/IP hosts), extraction, and confirmation heuristics |
| [`src/fastmail.ts`](src/fastmail.ts) | JMAP session/inbox sync (`DEFAULT_JMAP_SESSION_URL`, `normalizeJmapSessionUrl`, `openSession`, `syncInbox`, `trashEmail`), HTTPS host allowlisting (`fastmail.com` / `fastmailusercontent.com` for default Fastmail session, same registrable domain for custom HTTPS JMAP sessions), token scrubbing, and `isMailId` guard |
| [`src/companion.ts`](src/companion.ts) | Native Messaging (`com.darkfill.companion`) message validators, disconnect classifier, and manifest builder (`buildNativeHostManifest`) |
| [`docs/COMPANION_PROTOCOL.md`](docs/COMPANION_PROTOCOL.md) | Native Messaging stdio protocol specification for the macOS Companion |

Internal shared helpers (not re-exported from `src/index.ts`):
- [`src/dom-utils.ts`](src/dom-utils.ts) — Safe root/Shadow DOM traversal, `isInert`, `isVisible`, `isElementDisabled`, and `deepActive`.
- [`src/html-utils.ts`](src/html-utils.ts) — `isRecord`, ASCII/bidi control-character checks, single-pass HTML entity decoding, and linear-time comment/`<script>`/`<style>` stripping.

## Verify Locally

```bash
npm install
npm run typecheck
npm run lint
npm test
```

`npm test` bundles all 8 public modules (including `delete-delay.ts`) into `dist-test/*.mjs` with `esbuild` and runs `node --test` across `test/*.test.mjs` (using shared fixtures in `test/helpers/dom-stub.mjs` and `test/helpers/jmap.mjs`).

## License & Commercial Dual-Licensing

Licensed under **`AGPL-3.0-only`** — see [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
Commercial dual-licensing inquiries: `strange.zoo7196@fastmail.com`.
