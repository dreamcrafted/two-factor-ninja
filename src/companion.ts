import { isOtpCode } from './extract-code';
import { isSafeMagicLink } from './magic-link';

export const COMPANION_HOST_NAME = 'com.darkfill.companion';

export type CompanionSource = 'imessage' | 'apple-mail';

export type CompanionConnectionState =
  | 'disabled'
  | 'permission-needed'
  | 'connecting'
  | 'connected'
  | 'not-installed'
  | 'disconnected';

export interface CompanionCodeEvent {
  type: 'companion-code';
  code: string;
  sender: string;
  preview: string;
  source: CompanionSource;
  messageId?: string;
  receivedAt?: number;
}

export interface CompanionMagicLinkEvent {
  type: 'companion-magic-link';
  url: string;
  sender: string;
  preview: string;
  source: CompanionSource;
  receivedAt?: number;
}

export interface CompanionPongEvent {
  type: 'companion-pong';
  version: string;
  platform: string;
  capabilities: CompanionSource[];
}

export interface CompanionStatusReply {
  enabled: boolean;
  state: CompanionConnectionState;
  version: string;
  capabilities: CompanionSource[];
  lastError: string;
}

// Year 2100-01-01T00:00:00Z in epoch ms; rejects arbitrary non-epoch numbers like 1e300.
const MAX_EPOCH_MS = 4_102_444_800_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasControlChars(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (
      code < 32 ||
      code === 127 ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      code === 0x200e ||
      code === 0x200f
    ) {
      return true;
    }
  }
  return false;
}

function isCleanBoundedString(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' && value.length <= max && !hasControlChars(value)
  );
}

function isValidReceivedAt(value: unknown): value is number | undefined {
  return (
    value === undefined ||
    (typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= MAX_EPOCH_MS)
  );
}

function isUniqueCapabilities(value: unknown): value is CompanionSource[] {
  if (!Array.isArray(value) || value.length > 8) return false;
  const seen = new Set<string>();
  for (const item of value) {
    if (!isCompanionSource(item) || seen.has(item)) return false;
    seen.add(item);
  }
  return true;
}

export function isCompanionSource(value: unknown): value is CompanionSource {
  return value === 'imessage' || value === 'apple-mail';
}

export function isCompanionCodeEvent(
  value: unknown,
): value is CompanionCodeEvent {
  if (!isRecord(value) || value.type !== 'companion-code') return false;
  if (!isOtpCode(value.code)) return false;
  if (
    !isCleanBoundedString(value.sender, 80) ||
    !isCleanBoundedString(value.preview, 240)
  ) {
    return false;
  }
  if (!isCompanionSource(value.source)) return false;
  if (
    value.messageId !== undefined &&
    !isCleanBoundedString(value.messageId, 128)
  ) {
    return false;
  }
  return isValidReceivedAt(value.receivedAt);
}

export function isCompanionMagicLinkEvent(
  value: unknown,
): value is CompanionMagicLinkEvent {
  if (!isRecord(value) || value.type !== 'companion-magic-link') return false;
  if (!isSafeMagicLink(value.url)) return false;
  if (
    !isCleanBoundedString(value.sender, 80) ||
    !isCleanBoundedString(value.preview, 240)
  ) {
    return false;
  }
  if (!isCompanionSource(value.source)) return false;
  return isValidReceivedAt(value.receivedAt);
}

export function isCompanionPongEvent(
  value: unknown,
): value is CompanionPongEvent {
  if (!isRecord(value) || value.type !== 'companion-pong') return false;
  if (
    !isCleanBoundedString(value.version, 40) ||
    !isCleanBoundedString(value.platform, 40)
  ) {
    return false;
  }
  return isUniqueCapabilities(value.capabilities);
}

const VALID_CONNECTION_STATES = new Set<CompanionConnectionState>([
  'disabled',
  'permission-needed',
  'connecting',
  'connected',
  'not-installed',
  'disconnected',
]);

export function isCompanionStatusReply(
  value: unknown,
): value is CompanionStatusReply {
  if (!isRecord(value)) return false;
  if (typeof value.enabled !== 'boolean') return false;
  if (
    typeof value.state !== 'string' ||
    !VALID_CONNECTION_STATES.has(value.state as CompanionConnectionState)
  ) {
    return false;
  }
  if (
    !isCleanBoundedString(value.version, 40) ||
    !isCleanBoundedString(value.lastError, 200)
  ) {
    return false;
  }
  return isUniqueCapabilities(value.capabilities);
}

export function companionToCodeSource(source: CompanionSource): 'sms' | 'mail' {
  return source === 'imessage' ? 'sms' : 'mail';
}

export function classifyNativeDisconnect(
  message: string,
): 'not-installed' | 'disconnected' {
  const lower = message.toLowerCase();
  if (
    lower.includes('not found') ||
    lower.includes('no such native application')
  ) {
    return 'not-installed';
  }
  return 'disconnected';
}

function isAbsolutePath(value: string): boolean {
  if (value.length === 0 || hasControlChars(value)) return false;
  // Reject UNC network paths (//host/share or \\host\share) and `..` traversal.
  if (value.startsWith('//') || value.startsWith('\\\\')) return false;
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(value)) return false;
  return value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value);
}

const FIREFOX_EMAIL_ID_RE =
  /^[a-zA-Z0-9][a-zA-Z0-9._-]*@[a-zA-Z0-9][a-zA-Z0-9.-]*$/;
const FIREFOX_UUID_ID_RE =
  /^\{[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\}$/;

export function buildNativeHostManifest(
  kind: 'chrome' | 'firefox',
  binaryPath: string,
  extensionId: string,
): Record<string, unknown> {
  if (!isAbsolutePath(binaryPath)) {
    throw new Error('Native host binaryPath must be an absolute path');
  }
  if (kind === 'chrome') {
    if (!/^[a-z]{32}$/.test(extensionId)) {
      throw new Error('Invalid Chrome extension ID');
    }
  } else if (
    extensionId.length === 0 ||
    extensionId.length > 128 ||
    /\s/.test(extensionId) ||
    hasControlChars(extensionId) ||
    (!FIREFOX_EMAIL_ID_RE.test(extensionId) &&
      !FIREFOX_UUID_ID_RE.test(extensionId))
  ) {
    throw new Error('Invalid Firefox extension ID');
  }
  const base = {
    name: COMPANION_HOST_NAME,
    description: 'Two Factor Ninja Apple Companion native messaging host',
    path: binaryPath,
    type: 'stdio',
  };
  if (kind === 'chrome') {
    return {
      ...base,
      allowed_origins: [`chrome-extension://${extensionId}/`],
    };
  }
  return {
    ...base,
    allowed_extensions: [extensionId],
  };
}
