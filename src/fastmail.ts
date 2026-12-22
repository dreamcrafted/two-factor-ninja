import { parseDomain } from './domain-match';
import { extractMagicLink } from './magic-link';

export const DEFAULT_JMAP_SESSION_URL = 'https://api.fastmail.com/jmap/session';
const FASTMAIL_HOSTS = ['fastmail.com', 'fastmailusercontent.com'];
const MAIL_ACCOUNT = 'urn:ietf:params:jmap:mail';
const USING = ['urn:ietf:params:jmap:core', MAIL_ACCOUNT];
const FETCH_TIMEOUT_MS = 15_000;
const MAX_RAW_HTML_BYTES = 262_144;
const MAX_BODY_VALUE_BYTES = 65_536;
const MAX_RETRY_AFTER_MS = 3_600_000;

export interface SyncInboxOptions {
  seenIds?: ReadonlySet<string>;
  sessionUrl?: string;
}

export interface FastmailSession {
  apiUrl: string;
  accountId: string;
  inboxId: string | null;
  trashId: string | null;
}

export interface MailHit {
  id: string;
  sender: string;
  senderEmail?: string;
  preview: string;
  text: string;
  receivedAt: string;
  magicLink: string | null;
  isBulk?: boolean;
}

export interface FastmailErrorOptions {
  retryAfterMs?: number | null;
  preserveSession?: boolean;
}

export class FastmailError extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;
  readonly preserveSession: boolean;

  constructor(
    message: string,
    status: number,
    options: FastmailErrorOptions = {},
  ) {
    super(message);
    this.name = 'FastmailError';
    this.status = status;
    this.retryAfterMs = options.retryAfterMs ?? null;
    this.preserveSession = options.preserveSession ?? false;
  }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Parses an HTTP `Retry-After` header (delta-seconds or HTTP-date) into
 * milliseconds, clamped to `[0, 3_600_000]`. Returns `null` when missing/invalid.
 */
export function parseRetryAfterMs(
  header: string | null | undefined,
  now = Date.now(),
): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (trimmed.length === 0) return null;
  if (/^-\d/.test(trimmed)) return null;
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds) || seconds < 0) return null;
    return Math.min(MAX_RETRY_AFTER_MS, seconds * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isNaN(dateMs)) return null;
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, dateMs - now));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function methodResponses(body: unknown): unknown[][] {
  if (!isRecord(body) || !Array.isArray(body.methodResponses)) return [];
  const responses: unknown[][] = [];
  for (const entry of body.methodResponses) {
    if (Array.isArray(entry)) responses.push(entry);
  }
  return responses;
}

function payloadNamed(
  body: unknown,
  method: string,
): Record<string, unknown> | null {
  for (const entry of methodResponses(body)) {
    if (entry[0] === 'error') {
      const detail = entry[1];
      const type =
        isRecord(detail) && typeof detail.type === 'string'
          ? detail.type
          : 'jmap error';
      throw new FastmailError(type, 0);
    }
    if (entry[0] === method && isRecord(entry[1])) return entry[1];
  }
  return null;
}

function isFastmailHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return FASTMAIL_HOSTS.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

export function normalizeJmapSessionUrl(value?: string | null): string {
  if (value === undefined || value === null) return DEFAULT_JMAP_SESSION_URL;
  const trimmed = value.trim();
  if (trimmed.length === 0) return DEFAULT_JMAP_SESSION_URL;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new FastmailError('unexpected session url (unparseable)', 0);
  }
  const allowed =
    url.protocol === 'https:' &&
    url.username.length === 0 &&
    url.password.length === 0 &&
    url.hostname.replace(/\.$/, '').length > 0;
  if (!allowed) {
    throw new FastmailError(
      `unexpected session url (${url.hostname || url.protocol})`,
      0,
    );
  }
  return url.toString();
}

function fastmailApiUrl(value: string, sessionUrl?: string): string {
  const resolvedSessionUrl = normalizeJmapSessionUrl(sessionUrl);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new FastmailError('unexpected api url (unparseable)', 0);
  }
  const basicOk =
    url.protocol === 'https:' &&
    url.username.length === 0 &&
    url.password.length === 0 &&
    url.hostname.replace(/\.$/, '').length > 0;
  let allowed = false;
  if (basicOk) {
    if (resolvedSessionUrl === DEFAULT_JMAP_SESSION_URL) {
      allowed = isFastmailHost(url.hostname);
    } else {
      const sessionHost = new URL(resolvedSessionUrl).hostname
        .toLowerCase()
        .replace(/\.$/, '');
      const apiHost = url.hostname.toLowerCase().replace(/\.$/, '');
      if (apiHost === sessionHost) {
        allowed = true;
      } else {
        const sessionParsed = parseDomain(sessionHost);
        const apiParsed = parseDomain(apiHost);
        allowed =
          sessionParsed !== null &&
          apiParsed !== null &&
          sessionParsed.suffix.length > 0 &&
          apiParsed.domain === sessionParsed.domain;
      }
    }
  }
  if (!allowed) {
    throw new FastmailError(`unexpected api url (${url.hostname})`, 0);
  }
  return url.toString();
}

export function isMailId(value: string): boolean {
  if (value.length === 0 || value.length > 200) return false;
  if (
    value === '__proto__' ||
    value === 'constructor' ||
    value === 'prototype'
  ) {
    return false;
  }
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 32 || code === 127) return false;
  }
  return true;
}

export function parseSession(
  body: unknown,
  sessionUrl?: string,
): FastmailSession {
  if (!isRecord(body) || typeof body.apiUrl !== 'string') {
    throw new FastmailError('bad session', 0);
  }
  const apiUrl = fastmailApiUrl(body.apiUrl, sessionUrl);
  if (!isRecord(body.primaryAccounts)) {
    throw new FastmailError('bad session', 0);
  }
  const accountId = body.primaryAccounts[MAIL_ACCOUNT];
  if (typeof accountId !== 'string' || !isMailId(accountId)) {
    throw new FastmailError('no mail account', 0);
  }
  return { apiUrl, accountId, inboxId: null, trashId: null };
}

/** Null when that one email was updated. A string is the reason it was not. */
export function emailSetFailure(body: unknown, emailId: string): string | null {
  const payload = payloadNamed(body, 'Email/set');
  if (!payload) return 'mail delete failed';
  if (
    isRecord(payload.notUpdated) &&
    Object.hasOwn(payload.notUpdated, emailId)
  ) {
    const detail = payload.notUpdated[emailId];
    if (
      isRecord(detail) &&
      typeof detail.type === 'string' &&
      detail.type.length > 0
    ) {
      return detail.type.slice(0, 80);
    }
    return 'rejected';
  }
  if (isRecord(payload.updated) && Object.hasOwn(payload.updated, emailId)) {
    return null;
  }
  return 'mail delete failed';
}

export function inboxIdFrom(body: unknown): string | null {
  const payload = payloadNamed(body, 'Mailbox/query');
  if (!payload || !Array.isArray(payload.ids)) return null;
  const first = payload.ids[0] as unknown;
  return typeof first === 'string' && isMailId(first) ? first : null;
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

function senderInfoOf(record: Record<string, unknown>): {
  sender: string;
  senderEmail: string;
} {
  if (!Array.isArray(record.from))
    return { sender: 'Fastmail', senderEmail: '' };
  const first = record.from[0] as unknown;
  if (!isRecord(first)) return { sender: 'Fastmail', senderEmail: '' };
  const name = stringField(first, 'name').trim();
  const email = stringField(first, 'email').trim();
  if (name.length > 0) return { sender: name, senderEmail: email };
  if (email.length > 0) return { sender: email, senderEmail: email };
  return { sender: 'Fastmail', senderEmail: '' };
}

const RECENT_MAIL_MS = 2 * 60 * 1000;
const MAIL_TEXT_LIMIT = 16_000;
const BULK_PRECEDENCE_RE = /\b(?:bulk|list|junk)\b/i;

function hasNonEmptyHeader(
  record: Record<string, unknown>,
  key: string,
): boolean {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0;
}

function isBulkOrListMail(record: Record<string, unknown>): boolean {
  if (hasNonEmptyHeader(record, 'header:List-Unsubscribe')) return true;
  if (hasNonEmptyHeader(record, 'header:List-Unsubscribe-Post')) return true;
  const precedence = record['header:Precedence'];
  return typeof precedence === 'string' && BULK_PRECEDENCE_RE.test(precedence);
}

export function isRecentMail(receivedAt: string, now = Date.now()): boolean {
  const parsed = Date.parse(receivedAt);
  if (Number.isNaN(parsed)) return false;
  return now - parsed <= RECENT_MAIL_MS;
}

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '\u2013',
  mdash: '\u2014',
  minus: '-',
  thinsp: ' ',
  ensp: ' ',
  emsp: ' ',
  hairsp: ' ',
  zwnj: '',
  zwj: '',
  shy: '',
  lrm: '',
  rlm: '',
  hellip: '\u2026',
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  bull: '\u2022',
  middot: '\u00B7',
};

/** Single-pass HTML entity decoder (avoids double-decoding `&amp;lt;`). */
function decodeHtml(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi,
    (
      match,
      dec: string | undefined,
      hex: string | undefined,
      name: string | undefined,
    ) => {
      if (dec !== undefined) {
        const code = Number(dec);
        if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match;
        return String.fromCodePoint(code);
      }
      if (hex !== undefined) {
        const code = Number.parseInt(hex, 16);
        if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match;
        return String.fromCodePoint(code);
      }
      if (name !== undefined) {
        const key = name.toLowerCase();
        if (Object.hasOwn(NAMED_HTML_ENTITIES, key)) {
          return NAMED_HTML_ENTITIES[key] ?? match;
        }
      }
      return match;
    },
  );
}

/** Linear-time stripping of comments, script, and style blocks (no ReDoS, matches `</style >`). */
function stripHtmlBlock(
  input: string,
  openToken: string,
  closeToken: string,
): string {
  const lower = input.toLowerCase();
  const out: string[] = [];
  let cursor = 0;
  const isTagBlock = openToken.startsWith('<') && openToken !== '<!--';
  const closePrefix =
    isTagBlock && closeToken.endsWith('>')
      ? closeToken.slice(0, -1)
      : closeToken;

  while (cursor < input.length) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) {
      out.push(input.slice(cursor));
      break;
    }
    if (isTagBlock) {
      const boundary = lower[start + openToken.length] ?? '';
      if (
        boundary !== ' ' &&
        boundary !== '\t' &&
        boundary !== '\n' &&
        boundary !== '\r' &&
        boundary !== '>' &&
        boundary !== '/'
      ) {
        out.push(input.slice(cursor, start + openToken.length));
        cursor = start + openToken.length;
        continue;
      }
    }
    out.push(input.slice(cursor, start), ' ');
    if (isTagBlock && closeToken.endsWith('>')) {
      let searchPos = start + openToken.length;
      let foundClose = -1;
      while (searchPos < input.length) {
        const candidate = lower.indexOf(closePrefix, searchPos);
        if (candidate === -1) break;
        let after = candidate + closePrefix.length;
        while (after < input.length && /\s/.test(lower[after] ?? '')) {
          after += 1;
        }
        if (lower[after] === '>') {
          foundClose = after + 1;
          break;
        }
        searchPos = candidate + closePrefix.length;
      }
      if (foundClose === -1) break;
      cursor = foundClose;
    } else {
      const close = lower.indexOf(closeToken, start + openToken.length);
      if (close === -1) break;
      cursor = close + closeToken.length;
    }
  }

  return out.join('');
}

const INLINE_TAG = '(?:span|b|strong|em|i|u|font|small)';
const SINGLE_CHAR_CELL_RUN_RE = new RegExp(
  `(?:<(?:td|th)\\b[^<>]*>\\s*(?:<${INLINE_TAG}\\b[^<>]*>\\s*[A-Za-z0-9-]\\s*<\\/${INLINE_TAG}>|[A-Za-z0-9-])\\s*<\\/(?:td|th)>\\s*){2,}`,
  'gi',
);
const SINGLE_CHAR_CELL_RE = new RegExp(
  `<(?:td|th)\\b[^<>]*>\\s*(?:<${INLINE_TAG}\\b[^<>]*>\\s*([A-Za-z0-9-])\\s*<\\/${INLINE_TAG}>|([A-Za-z0-9-]))\\s*<\\/(?:td|th)>`,
  'gi',
);
const SINGLE_CHAR_INLINE_RUN_RE =
  /(?:<(?:span|b|strong|em|i|u|font|small)\b[^>]*>\s*[A-Za-z0-9-]\s*<\/(?:span|b|strong|em|i|u|font|small)>\s*){2,}/gi;
const SINGLE_CHAR_INLINE_TAG_RE =
  /<(?:span|b|strong|em|i|u|font|small)\b[^>]*>\s*([A-Za-z0-9-])\s*<\/(?:span|b|strong|em|i|u|font|small)>/gi;

function collapseTextWhitespace(value: string): string {
  return value
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripHtmlNoise(rawHtml: string): string {
  const bounded = rawHtml.slice(0, MAX_RAW_HTML_BYTES);
  const withoutComments = stripHtmlBlock(bounded, '<!--', '-->');
  const withoutScripts = stripHtmlBlock(
    withoutComments,
    '<script',
    '</script>',
  );
  return stripHtmlBlock(withoutScripts, '<style', '</style>');
}

function htmlToTextFromCleaned(cleanedHtml: string): string {
  // Join pretty-printed single-character <td>/<th> runs (including cells
  // wrapped in a single inline tag) before stripping tags or breaking lines.
  const joinedCellRuns = cleanedHtml.replace(SINGLE_CHAR_CELL_RUN_RE, (run) => {
    const chars: string[] = [];
    for (const m of run.matchAll(SINGLE_CHAR_CELL_RE)) {
      const ch = m[1] ?? m[2];
      if (ch) chars.push(ch);
    }
    return ` ${chars.join('')} `;
  });

  // Preserve line breaks on block boundaries so codes on one line never glue
  // with footer years on the next line.
  const withBreaks = joinedCellRuns.replace(
    /<(?:br\b[^>]*\/?|\/(?:p|div|tr|li|h[1-6]|section|article|header|footer|table)\b[^>]*)>/gi,
    '\n',
  );

  // Glue adjacent inline tags ONLY when they wrap single-character runs
  // (e.g. `<span>1</span><span>2</span>...`), while separating normal words
  // (`<span>Your</span><span>code</span><span>482913</span>`) with spaces.
  const joinedSingleCharRuns = withBreaks.replace(
    SINGLE_CHAR_INLINE_RUN_RE,
    (run) => {
      const chars: string[] = [];
      for (const m of run.matchAll(SINGLE_CHAR_INLINE_TAG_RE)) {
        if (m[1]) chars.push(m[1]);
      }
      return ` ${chars.join('')} `;
    },
  );

  const stripped = joinedSingleCharRuns.replace(/<[^>]+>/g, ' ');
  return collapseTextWhitespace(decodeHtml(stripped));
}

function isHtmlPartType(part: Record<string, unknown>): boolean {
  return (
    typeof part.type === 'string' &&
    /^(?:text\/html|application\/xhtml)/i.test(part.type.trim())
  );
}

function rawParts(
  record: Record<string, unknown>,
  key: 'textBody' | 'htmlBody',
): { partId: string; type?: string; value: string }[] {
  const values = isRecord(record.bodyValues) ? record.bodyValues : {};
  const parts = record[key];
  if (!Array.isArray(parts)) return [];
  const chunks: { partId: string; type?: string; value: string }[] = [];
  for (const part of parts) {
    if (!isRecord(part) || typeof part.partId !== 'string') continue;
    const value = values[part.partId];
    if (!isRecord(value) || typeof value.value !== 'string') continue;
    chunks.push({
      partId: part.partId,
      ...(typeof part.type === 'string' ? { type: part.type } : {}),
      value: value.value,
    });
  }
  return chunks;
}

function normalizeForDedup(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function mailHit(value: unknown): MailHit | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !isMailId(value.id)) {
    return null;
  }
  const subject = collapseTextWhitespace(stringField(value, 'subject'));
  const preview = collapseTextWhitespace(stringField(value, 'preview'));
  const htmlEntries = rawParts(value, 'htmlBody');
  const htmlPartIds = new Set(htmlEntries.map((entry) => entry.partId));
  const htmlParts = htmlEntries.map((entry) => entry.value);
  const plainParts: string[] = [];
  for (const entry of rawParts(value, 'textBody')) {
    if (htmlPartIds.has(entry.partId)) continue;
    if (isHtmlPartType(entry)) {
      htmlPartIds.add(entry.partId);
      htmlParts.push(entry.value);
      continue;
    }
    plainParts.push(entry.value);
  }
  const cleanedHtml = stripHtmlNoise(htmlParts.join('\n')).slice(
    0,
    MAX_BODY_VALUE_BYTES,
  );
  const plainBody = collapseTextWhitespace(
    plainParts.join('\n').slice(0, MAX_BODY_VALUE_BYTES),
  );
  const htmlText = htmlToTextFromCleaned(cleanedHtml);

  // Build deduplicated body text (collapsing whitespace BEFORE slicing to MAIL_TEXT_LIMIT)
  // so mailNotice does not repeat identical preview + plainBody + htmlText copies.
  const parts: string[] = [];
  if (subject.length > 0) parts.push(subject);

  const plainNorm = normalizeForDedup(plainBody);
  const htmlNorm = normalizeForDedup(htmlText);
  const previewNorm = normalizeForDedup(preview);

  const previewAlreadyCovered =
    previewNorm.length === 0 ||
    (plainNorm.length > 0 && plainNorm.includes(previewNorm)) ||
    (htmlNorm.length > 0 && htmlNorm.includes(previewNorm)) ||
    (subject.length > 0 && normalizeForDedup(subject) === previewNorm);

  if (!previewAlreadyCovered) {
    parts.push(preview);
  }
  if (plainBody.length > 0) {
    parts.push(plainBody);
  }
  if (htmlText.length > 0 && htmlNorm !== plainNorm) {
    parts.push(htmlText);
  }

  const text = parts.join('\n').slice(0, MAIL_TEXT_LIMIT);
  const snippet = (subject.length > 0 ? subject : preview).slice(0, 180);
  const isBulk = isBulkOrListMail(value);
  const magicLink = isBulk
    ? null
    : extractMagicLink(`${subject}\n${plainBody}`, cleanedHtml);
  const { sender, senderEmail } = senderInfoOf(value);
  return {
    id: value.id,
    sender,
    ...(senderEmail.length > 0 ? { senderEmail } : {}),
    preview: snippet,
    text,
    receivedAt: stringField(value, 'receivedAt'),
    magicLink,
    ...(isBulk ? { isBulk: true } : {}),
  };
}

const NOTICE_MAX = 240;

/** Subject plus the start of the body, for the on-page toast. */
export function mailNotice(hit: Pick<MailHit, 'preview' | 'text'>): string {
  const subject = hit.preview.replace(/\s+/g, ' ').trim();
  const flat = hit.text.replace(/\s+/g, ' ').trim();
  let rest = flat;
  if (
    subject.length > 0 &&
    rest.toLowerCase().startsWith(subject.toLowerCase())
  ) {
    rest = rest.slice(subject.length).trim();
  }
  const combined = [subject, rest].filter((part) => part.length > 0).join('\n');
  if (combined.length <= NOTICE_MAX) return combined;
  return `${combined.slice(0, NOTICE_MAX - 1).trimEnd()}\u2026`;
}

export function mailFrom(body: unknown): MailHit[] {
  const payload = payloadNamed(body, 'Email/get');
  if (!payload || !Array.isArray(payload.list)) return [];
  const hits: MailHit[] = [];
  for (const item of payload.list) {
    const hit = mailHit(item);
    if (hit) hits.push(hit);
  }
  // Preserve Email/query sort order (RFC 8620 §5.1 does not guarantee Email/get list ordering).
  const queryPayload = payloadNamed(body, 'Email/query');
  if (queryPayload && Array.isArray(queryPayload.ids)) {
    const order = new Map<string, number>();
    queryPayload.ids.forEach((id, index) => {
      if (typeof id === 'string') order.set(id, index);
    });
    if (order.size > 0) {
      hits.sort(
        (left, right) =>
          (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(right.id) ?? Number.MAX_SAFE_INTEGER),
      );
    }
  }
  return hits;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new FastmailError('invalid json response', response.status, {
      preserveSession: response.status >= 500 || response.status === 200,
    });
  }
}

function scrubErrorReason(raw: string, token: string): string {
  let clean = raw.trim().replace(/\s+/g, ' ');
  if (token.length > 0) {
    clean = clean.split(token).join('token');
    const encoded = encodeURIComponent(token);
    if (encoded !== token) clean = clean.split(encoded).join('token');
  }
  clean = clean.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]');
  return clean.slice(0, 120);
}

async function failedResponse(
  response: Response,
  fallback: string,
  token: string,
): Promise<FastmailError> {
  let reason = '';
  try {
    const text = await response.text();
    reason = scrubErrorReason(text.slice(0, 2048), token);
  } catch {
    reason = '';
  }
  const isRateLimited = response.status === 429 || response.status === 503;
  const retryAfterMs = isRateLimited
    ? parseRetryAfterMs(response.headers.get('retry-after'))
    : null;
  return new FastmailError(reason || fallback, response.status, {
    retryAfterMs,
    preserveSession: isRateLimited,
  });
}

function timeoutSignal(): AbortSignal | undefined {
  if (
    typeof AbortSignal !== 'undefined' &&
    typeof AbortSignal.timeout === 'function'
  ) {
    return AbortSignal.timeout(FETCH_TIMEOUT_MS);
  }
  return undefined;
}

async function jmap(
  session: FastmailSession,
  token: string,
  methodCalls: unknown[],
  fetchImpl: FetchLike,
  sessionUrl?: string,
): Promise<unknown> {
  const apiUrl = fastmailApiUrl(session.apiUrl, sessionUrl);
  const signal = timeoutSignal();
  const response = await fetchImpl(apiUrl, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ using: USING, methodCalls }),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw await failedResponse(response, 'jmap failed', token);
  return readJson(response);
}

export async function openSession(
  token: string,
  fetchImpl: FetchLike,
  sessionUrl?: string,
): Promise<FastmailSession> {
  const resolvedSessionUrl = normalizeJmapSessionUrl(sessionUrl);
  const signal = timeoutSignal();
  const response = await fetchImpl(resolvedSessionUrl, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    throw await failedResponse(response, 'session failed', token);
  }
  return parseSession(await readJson(response), resolvedSessionUrl);
}

/** Moves one email to Trash. The inbox copy is removed. Trash can restore it. */
export async function trashEmail(
  token: string,
  session: FastmailSession | null,
  emailId: string,
  fetchImpl: FetchLike = fetch,
): Promise<FastmailSession> {
  if (!isMailId(emailId)) throw new FastmailError('bad message id', 0);
  let current = session ?? (await openSession(token, fetchImpl));
  let trashId = current.trashId;
  if (!trashId) {
    const mailbox = await jmap(
      current,
      token,
      [
        [
          'Mailbox/query',
          {
            accountId: current.accountId,
            filter: { role: 'trash' },
            limit: 1,
          },
          'trash',
        ],
      ],
      fetchImpl,
    );
    trashId = inboxIdFrom(mailbox);
    if (!trashId) throw new FastmailError('no trash', 0);
    current = { ...current, trashId };
  }
  const result = await jmap(
    current,
    token,
    [
      [
        'Email/set',
        {
          accountId: current.accountId,
          update: {
            [emailId]: { mailboxIds: { [trashId]: true } },
          },
        },
        'del',
      ],
    ],
    fetchImpl,
  );
  const failure = emailSetFailure(result, emailId);
  if (failure) throw new FastmailError(failure, 0);
  return current;
}

const EMAIL_GET_PROPERTIES = [
  'id',
  'subject',
  'preview',
  'from',
  'receivedAt',
  'textBody',
  'htmlBody',
  'bodyValues',
  'header:List-Unsubscribe',
  'header:List-Unsubscribe-Post',
  'header:Precedence',
];

function queryIdsFrom(body: unknown): string[] {
  const payload = payloadNamed(body, 'Email/query');
  if (!payload || !Array.isArray(payload.ids)) return [];
  const ids: string[] = [];
  for (const id of payload.ids) {
    if (typeof id === 'string' && isMailId(id)) ids.push(id);
  }
  return ids;
}

export async function syncInbox(
  token: string,
  session: FastmailSession | null,
  afterIso: string,
  fetchImpl: FetchLike = fetch,
  options: SyncInboxOptions = {},
): Promise<{
  session: FastmailSession;
  mail: MailHit[];
  queriedCount?: number;
}> {
  const { seenIds, sessionUrl } = options;
  const current = session ?? (await openSession(token, fetchImpl, sessionUrl));

  let inboxId = current.inboxId;
  if (!inboxId) {
    const mailbox = await jmap(
      current,
      token,
      [
        [
          'Mailbox/query',
          {
            accountId: current.accountId,
            filter: { role: 'inbox' },
            limit: 1,
          },
          'mb',
        ],
      ],
      fetchImpl,
      sessionUrl,
    );
    inboxId = inboxIdFrom(mailbox);
    if (!inboxId) throw new FastmailError('no inbox', 0);
  }

  const next = { ...current, inboxId };
  const queryCall: unknown[] = [
    'Email/query',
    {
      accountId: next.accountId,
      filter: { inMailbox: inboxId, after: afterIso },
      sort: [{ property: 'receivedAt', isAscending: false }],
      limit: 16,
    },
    'q',
  ];

  if (seenIds !== undefined) {
    const queryResult = await jmap(
      next,
      token,
      [queryCall],
      fetchImpl,
      sessionUrl,
    );
    const ids = queryIdsFrom(queryResult);
    const unseenIds = ids.filter((id) => !seenIds.has(id));
    if (unseenIds.length === 0) {
      return { session: next, mail: [], queriedCount: ids.length };
    }
    const messages = await jmap(
      next,
      token,
      [
        [
          'Email/get',
          {
            accountId: next.accountId,
            ids: unseenIds,
            properties: EMAIL_GET_PROPERTIES,
            fetchTextBodyValues: true,
            fetchHTMLBodyValues: true,
            maxBodyValueBytes: MAX_BODY_VALUE_BYTES,
          },
          'g',
        ],
      ],
      fetchImpl,
      sessionUrl,
    );
    const mail = mailFrom(messages);
    const order = new Map<string, number>();
    unseenIds.forEach((id, index) => order.set(id, index));
    mail.sort(
      (left, right) =>
        (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(right.id) ?? Number.MAX_SAFE_INTEGER),
    );
    return { session: next, mail, queriedCount: ids.length };
  }

  const messages = await jmap(
    next,
    token,
    [
      queryCall,
      [
        'Email/get',
        {
          accountId: next.accountId,
          '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' },
          properties: EMAIL_GET_PROPERTIES,
          fetchTextBodyValues: true,
          fetchHTMLBodyValues: true,
          maxBodyValueBytes: MAX_BODY_VALUE_BYTES,
        },
        'g',
      ],
    ],
    fetchImpl,
    sessionUrl,
  );
  return { session: next, mail: mailFrom(messages) };
}
