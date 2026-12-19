import { extractMagicLink } from './magic-link';

const SESSION_URL = 'https://api.fastmail.com/jmap/session';
const FASTMAIL_HOSTS = ['fastmail.com', 'fastmailusercontent.com'];
const MAIL_ACCOUNT = 'urn:ietf:params:jmap:mail';
const USING = ['urn:ietf:params:jmap:core', MAIL_ACCOUNT];
const FETCH_TIMEOUT_MS = 15_000;
const MAX_BODY_VALUE_BYTES = 65_536;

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
}

export class FastmailError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'FastmailError';
    this.status = status;
  }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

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

function fastmailApiUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new FastmailError('unexpected api url (unparseable)', 0);
  }
  const allowed =
    url.protocol === 'https:' &&
    url.username.length === 0 &&
    url.password.length === 0 &&
    isFastmailHost(url.hostname);
  if (!allowed) {
    throw new FastmailError(`unexpected api url (${url.hostname})`, 0);
  }
  return url.toString();
}

export function parseSession(body: unknown): FastmailSession {
  if (!isRecord(body) || typeof body.apiUrl !== 'string') {
    throw new FastmailError('bad session', 0);
  }
  const apiUrl = fastmailApiUrl(body.apiUrl);
  if (!isRecord(body.primaryAccounts)) {
    throw new FastmailError('bad session', 0);
  }
  const accountId = body.primaryAccounts[MAIL_ACCOUNT];
  if (typeof accountId !== 'string') {
    throw new FastmailError('no mail account', 0);
  }
  return { apiUrl, accountId, inboxId: null, trashId: null };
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

/** Linear-time stripping of comments, script, and style blocks (no ReDoS). */
function stripHtmlBlock(
  input: string,
  openToken: string,
  closeToken: string,
): string {
  const lower = input.toLowerCase();
  const out: string[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) {
      out.push(input.slice(cursor));
      break;
    }
    if (openToken.startsWith('<') && openToken !== '<!--') {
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
    const close = lower.indexOf(closeToken, start + openToken.length);
    if (close === -1) break;
    cursor = close + closeToken.length;
  }

  return out.join('');
}

function htmlToText(rawHtml: string): string {
  const bounded = rawHtml.slice(0, MAX_BODY_VALUE_BYTES);
  const withoutComments = stripHtmlBlock(bounded, '<!--', '-->');
  const withoutScripts = stripHtmlBlock(
    withoutComments,
    '<script',
    '</script>',
  );
  const withoutStyles = stripHtmlBlock(withoutScripts, '<style', '</style>');
  // Remove inline phrasing wrappers without inserting spaces so digit-by-digit
  // markup like `<span>1</span><span>2</span>...` stays contiguous.
  const joinedInline = withoutStyles.replace(
    /<\/?(?:span|b|strong|em|i|u|font|small)\b[^>]*>/gi,
    '',
  );
  const stripped = joinedInline.replace(/<[^>]+>/g, ' ');
  return decodeHtml(stripped);
}

function rawParts(
  record: Record<string, unknown>,
  key: 'textBody' | 'htmlBody',
): string[] {
  const values = isRecord(record.bodyValues) ? record.bodyValues : {};
  const parts = record[key];
  if (!Array.isArray(parts)) return [];
  const chunks: string[] = [];
  for (const part of parts) {
    if (!isRecord(part) || typeof part.partId !== 'string') continue;
    const value = values[part.partId];
    if (!isRecord(value) || typeof value.value !== 'string') continue;
    chunks.push(value.value);
  }
  return chunks;
}

function mailHit(value: unknown): MailHit | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  const subject = stringField(value, 'subject');
  const preview = stringField(value, 'preview');
  const plainParts = rawParts(value, 'textBody');
  const rawHtml = rawParts(value, 'htmlBody')
    .join('\n')
    .slice(0, MAX_BODY_VALUE_BYTES);
  const plainBody = plainParts.join('\n').slice(0, MAX_BODY_VALUE_BYTES);
  const text = [subject, preview, plainBody, htmlToText(rawHtml)]
    .join('\n')
    .slice(0, MAIL_TEXT_LIMIT);
  const snippet = (subject.length > 0 ? subject : preview).slice(0, 180);
  const magicLink = extractMagicLink(`${subject}\n${plainBody}`, rawHtml);
  const { sender, senderEmail } = senderInfoOf(value);
  return {
    id: value.id,
    sender,
    ...(senderEmail.length > 0 ? { senderEmail } : {}),
    preview: snippet,
    text,
    receivedAt: stringField(value, 'receivedAt'),
    magicLink,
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
  return (await response.json()) as unknown;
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
  return new FastmailError(reason || fallback, response.status);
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
): Promise<unknown> {
  const apiUrl = fastmailApiUrl(session.apiUrl);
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

async function openSession(
  token: string,
  fetchImpl: FetchLike,
): Promise<FastmailSession> {
  const signal = timeoutSignal();
  const response = await fetchImpl(SESSION_URL, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    throw await failedResponse(response, 'session failed', token);
  }
  return parseSession(await readJson(response));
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

export async function syncInbox(
  token: string,
  session: FastmailSession | null,
  afterIso: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ session: FastmailSession; mail: MailHit[] }> {
  const current = session ?? (await openSession(token, fetchImpl));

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
    );
    inboxId = inboxIdFrom(mailbox);
    if (!inboxId) throw new FastmailError('no inbox', 0);
  }

  const next = { ...current, inboxId };
  const messages = await jmap(
    next,
    token,
    [
      [
        'Email/query',
        {
          accountId: next.accountId,
          filter: { inMailbox: inboxId, after: afterIso },
          sort: [{ property: 'receivedAt', isAscending: false }],
          limit: 8,
        },
        'q',
      ],
      [
        'Email/get',
        {
          accountId: next.accountId,
          '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' },
          properties: [
            'id',
            'subject',
            'preview',
            'from',
            'receivedAt',
            'textBody',
            'htmlBody',
            'bodyValues',
          ],
          fetchTextBodyValues: true,
          fetchHTMLBodyValues: true,
          maxBodyValueBytes: MAX_BODY_VALUE_BYTES,
        },
        'g',
      ],
    ],
    fetchImpl,
  );
  return { session: next, mail: mailFrom(messages) };
}
