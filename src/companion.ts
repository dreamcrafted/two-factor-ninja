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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBoundedString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max;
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
    !isBoundedString(value.sender, 80) ||
    !isBoundedString(value.preview, 240)
  ) {
    return false;
  }
  if (!isCompanionSource(value.source)) return false;
  if (value.messageId !== undefined && !isBoundedString(value.messageId, 128)) {
    return false;
  }
  return (
    value.receivedAt === undefined ||
    (typeof value.receivedAt === 'number' &&
      Number.isFinite(value.receivedAt) &&
      value.receivedAt >= 0)
  );
}

export function isCompanionMagicLinkEvent(
  value: unknown,
): value is CompanionMagicLinkEvent {
  if (!isRecord(value) || value.type !== 'companion-magic-link') return false;
  if (!isSafeMagicLink(value.url)) return false;
  if (
    !isBoundedString(value.sender, 80) ||
    !isBoundedString(value.preview, 240)
  ) {
    return false;
  }
  if (!isCompanionSource(value.source)) return false;
  return (
    value.receivedAt === undefined ||
    (typeof value.receivedAt === 'number' &&
      Number.isFinite(value.receivedAt) &&
      value.receivedAt >= 0)
  );
}

export function isCompanionPongEvent(
  value: unknown,
): value is CompanionPongEvent {
  if (!isRecord(value) || value.type !== 'companion-pong') return false;
  if (
    !isBoundedString(value.version, 40) ||
    !isBoundedString(value.platform, 40)
  ) {
    return false;
  }
  return (
    Array.isArray(value.capabilities) &&
    value.capabilities.length <= 8 &&
    value.capabilities.every((item) => isCompanionSource(item))
  );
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
    !isBoundedString(value.version, 40) ||
    !isBoundedString(value.lastError, 200)
  ) {
    return false;
  }
  return (
    Array.isArray(value.capabilities) &&
    value.capabilities.length <= 8 &&
    value.capabilities.every((item) => isCompanionSource(item))
  );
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
    lower.includes('no such native application') ||
    lower.includes('specified native messaging host')
  ) {
    return 'not-installed';
  }
  return 'disconnected';
}

export function buildNativeHostManifest(
  kind: 'chrome' | 'firefox',
  binaryPath: string,
  extensionId: string,
): Record<string, unknown> {
  const base = {
    name: COMPANION_HOST_NAME,
    description: 'Darkfill Apple Companion native messaging host',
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
