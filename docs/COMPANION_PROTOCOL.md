# Two Factor Ninja macOS Companion Native Messaging Protocol

**Native Messaging Host Name:** `com.darkfill.companion`

Two Factor Ninja communicates with the native **macOS Menubar Companion** app (and reference stdio hosts) over standard Chrome/Firefox/Zen Native Messaging stdio framing (4-byte little-endian unsigned integer length prefix + UTF-8 JSON object).

- Extension permission: `"nativeMessaging"` in `optional_permissions` (requested only when the user enables **Apple Companion**).
- Source code module: [`src/companion.ts`](../src/companion.ts)

---

## 1. Host -> Extension Messages

### `companion-pong`
Sent immediately when connecting or in response to `companion-ping`.

```json
{
  "type": "companion-pong",
  "version": "1.0.0",
  "platform": "macos",
  "capabilities": ["imessage", "apple-mail"]
}
```

### `companion-code`
Sent when the macOS companion detects an unread verification code from iMessage (`~/Library/Messages/chat.db`) or Apple Mail.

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

- `code`: validated by `isOtpCode` (`4–8` uppercase alphanumeric characters containing at least one digit).
- `sender`: `string <= 80` chars.
- `preview`: `string <= 240` chars.
- `source`: `"imessage"` (mapped to `sms`) or `"apple-mail"` (mapped to `mail`).
- `messageId`: optional identifier `<= 128` chars echoed back in `companion-ack`.

### `companion-magic-link`
Sent when Apple Mail receives a sign-in link (HTTPS only).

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

---

## 2. Extension -> Host Messages

### `companion-ping`
Sent right after `runtime.connectNative('com.darkfill.companion')`.

```json
{
  "type": "companion-ping",
  "extensionVersion": "1.3.11"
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

---

## 3. Native Host Manifest Locations (macOS)

Replace the binary path and Chrome extension ID before installing:

- **Chrome (macOS):** `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.darkfill.companion.json`
- **Firefox / Zen (macOS):**
  - Firefox: `~/Library/Application Support/Mozilla/NativeMessagingHosts/com.darkfill.companion.json`
  - Zen: `~/Library/Application Support/zen/NativeMessagingHosts/com.darkfill.companion.json`

Firefox/Zen manifests use `"allowed_extensions": ["darkfill@localhost", "twofactorninja-pro@dreamcrafted.github.io"]`. Chrome manifests use `"allowed_origins": ["chrome-extension://<EXTENSION_ID>/"]`.
