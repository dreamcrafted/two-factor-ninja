# Two Factor Ninja macOS Companion Native Messaging Protocol

**Host Name:** `com.darkfill.companion`  
**Transport:** Standard Chrome/Firefox/Zen Native Messaging stdio framing (4-byte little-endian `uint32` length prefix + UTF-8 JSON object).  
**Extension Permission:** `"nativeMessaging"` (in `optional_permissions`, requested only when the user enables **Apple Companion**).  
**Validators & Helpers:** [`src/companion.ts`](../src/companion.ts)

All string fields validated by `src/companion.ts` reject ASCII control characters and Unicode bidi override characters. All `receivedAt` fields are optional finite epoch millisecond values in `[0, 4_102_444_800_000]` (capped at `2100-01-01T00:00:00Z`).

## 1. Host -> Extension Messages

### `companion-pong`
Sent in response to `companion-ping`.

```json
{
  "type": "companion-pong",
  "version": "1.0.0",
  "platform": "macos",
  "capabilities": ["imessage", "apple-mail"]
}
```

- `version`: `string <= 40` chars.
- `platform`: `string <= 40` chars.
- `capabilities`: unique array (max 8 items) of `"imessage"` | `"apple-mail"`.

### `companion-code`
Sent when the host detects an unread verification code from iMessage (`~/Library/Messages/chat.db`) or Apple Mail.

```json
{
  "type": "companion-code",
  "code": "482913",
  "sender": "Apple ID",
  "preview": "Your Apple Account verification code is 482913.",
  "source": "imessage",
  "messageId": "chat-row-9421",
  "receivedAt": 1765987200000
}
```

- `code`: validated by `isOtpCode` (`4–8` uppercase `[A-Z0-9]` chars with at least one digit).
- `sender`: `string <= 80` chars.
- `preview`: `string <= 240` chars.
- `source`: `"imessage"` (mapped to `sms`) or `"apple-mail"` (mapped to `mail`).
- `messageId`: optional `string <= 128` chars echoed back in `companion-ack`.
- `receivedAt`: optional epoch ms.

### `companion-magic-link`
Sent when the host detects a sign-in link (HTTPS only).

```json
{
  "type": "companion-magic-link",
  "url": "https://auth.example.com/magic?token=...",
  "sender": "Example",
  "preview": "Click to sign in to Example",
  "source": "apple-mail",
  "receivedAt": 1765987200000
}
```

- `url`: validated by `isSafeMagicLink` (`https:` only, length `<= 4096`, no ASCII control chars, no embedded credentials, rejects localhost/loopback/private/IP hosts and `0.0.0.0`).
- `sender`: `string <= 80` chars.
- `preview`: `string <= 240` chars.
- `source`: `"imessage"` or `"apple-mail"`.
- `receivedAt`: optional epoch ms.

## 2. Extension -> Host Messages

### `companion-ping`
Sent immediately after `runtime.connectNative('com.darkfill.companion')`.

```json
{
  "type": "companion-ping",
  "extensionVersion": "1.3.16"
}
```

### `companion-ack`
Sent when a `companion-code` is accepted by the extension.

```json
{
  "type": "companion-ack",
  "code": "482913",
  "source": "imessage",
  "messageId": "chat-row-9421"
}
```

`messageId` is set to `""` if omitted on the originating `companion-code` event.

## 3. Host Behavior & Helper Functions

- **Framing safety:** Stdio hosts should cap incoming frame sizes (e.g., 1 MiB) and never write non-framed bytes to `stdout`. Malformed JSON frames should be dropped and logged to `stderr`.
- **Disconnect classification:** `classifyNativeDisconnect(message)` maps `"not found"` / `"no such native application"` to `"not-installed"`, and other errors to `"disconnected"`.
- **Status shape:** `isCompanionStatusReply` validates `{ enabled, state, version, capabilities, lastError }` (`lastError <= 200` chars).
- **Manifest generation:** `buildNativeHostManifest(kind, binaryPath, extensionId)` requires an absolute non-UNC `binaryPath` without `..` traversal, a 32-char lowercase `[a-z]` Chrome ID, or an email-style / `{UUID}` Firefox ID.

## 4. Native Host Manifest Locations (macOS)

Replace the binary path and Chrome extension ID before installing:

- **Chrome:** `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.darkfill.companion.json`
- **Firefox:** `~/Library/Application Support/Mozilla/NativeMessagingHosts/com.darkfill.companion.json`
- **Zen:** `~/Library/Application Support/zen/NativeMessagingHosts/com.darkfill.companion.json`

Firefox/Zen manifests use `"allowed_extensions": ["darkfill@localhost", "twofactorninja-pro@dreamcrafted.github.io"]`. Chrome manifests use `"allowed_origins": ["chrome-extension://<EXTENSION_ID>/"]`.
