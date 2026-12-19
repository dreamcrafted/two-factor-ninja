interface Span {
  start: number;
  end: number;
}

interface Candidate {
  code: string;
  start: number;
  end: number;
}

const MAX_KEYWORD_DISTANCE = 48;
const LONE_KEYWORD_DISTANCE = 240;

const ASCII_KEYWORD =
  /\b(?:otp|one[-\s]?time(?:\s+password)?|passcode|verification(?:\s+code)?|security\s+code|login\s+code|sign[-\s]?in\s+code|access\s+code|auth(?:entication)?(?:\s+code)?|confirmation\s+code|pin|2fa|mfa|(?<!area\s)(?<!zip\s)(?<!postal\s)(?<!country\s)(?<!bar\s)code)\b/gi;

const OTHER_KEYWORD =
  /验证码|驗證碼|校验码|認証番号|ワンタイムパスワード|código|codigo/gi;

// Match real phone numbers (contiguous 10+ digits, international +country,
// parenthesized area code, or 3-3-4 / 3-4-4 hyphenated/dotted groups) without
// swallowing sentence periods (". ") or unrelated 5-8 digit OTPs separated by
// spaces/newlines.
const PHONE =
  /(?<!\d)(?:\+\d{1,3}[\s.-]?(?:\(\d{2,4}\)|\d{2,4})(?:[\s.-]?\d{2,4}){2,3}|\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}|\d{3}[-.]\d{3}[-.]\d{4}|\d{10,})(?!\d)/g;

// Match split numeric codes (3+3, 4+4, or hyphenated 2-4 + 2-4 not part of a
// longer hyphenated chain like ISO dates or SSNs) and plain 4-8 digit codes.
const CANDIDATE =
  /(?<!\d)(?<!\d-)(\d{3})[-\s](\d{3})(?![-\d])|(?<!\d)(?<!\d-)(\d{4})[-\s](\d{4})(?![-\d])|(?<!\d)(?<!\d-)(\d{2,4})-(\d{2,4})(?![-\d])|(?<!\d)(?<!\d-)(\d{4,8})(?![-\d])(?!\d)/g;

const ALNUM_HYPHEN =
  /(?<![-A-Za-z0-9])([A-Z0-9]{3,4})-([A-Z0-9]{3,4})(?![-A-Za-z0-9])/g;
const ALNUM_PLAIN = /(?<![A-Za-z0-9])([A-Z0-9]{5,8})(?![A-Za-z0-9])/g;

const NON_OTP_ALNUM =
  /^\d+(?:AM|PM|MIN|MINS|SEC|SECS|HR|HRS|H|M|S|ST|ND|RD|TH)$/;
const TECH_ALNUM =
  /^(?:SHA256|SHA512|UTF8|UTF16|BASE64|OAUTH2|HTTP2|HTML5|MP4|ISO8601|TLS13|IPV4|IPV6|WEB3|3DS|2FA)$/;

export function isOtpCode(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Z0-9]{4,8}$/.test(value) &&
    /\d/.test(value)
  );
}

function spans(text: string, pattern: RegExp): Span[] {
  const found: Span[] = [];
  for (const match of text.matchAll(pattern)) {
    found.push({ start: match.index, end: match.index + match[0].length });
  }
  return found;
}

function candidates(text: string): Candidate[] {
  const found: Candidate[] = [];
  for (const match of text.matchAll(CANDIDATE)) {
    const start = match.index;
    const separated = `${match[1] ?? ''}${match[2] ?? ''}${match[3] ?? ''}${match[4] ?? ''}${match[5] ?? ''}${match[6] ?? ''}`;
    const code = match[7] ?? separated;
    if (code.length < 4 || code.length > 8) continue;
    found.push({ code, start, end: start + match[0].length });
  }
  return found;
}

function isValidAlnum(code: string): boolean {
  if (!/[A-Z]/.test(code) || !/\d/.test(code)) return false;
  if (NON_OTP_ALNUM.test(code) || TECH_ALNUM.test(code)) return false;
  return true;
}

function alnumCandidates(text: string): Candidate[] {
  const found: Candidate[] = [];
  const usedSpans: Span[] = [];
  for (const match of text.matchAll(ALNUM_HYPHEN)) {
    const code = `${match[1] ?? ''}${match[2] ?? ''}`;
    if (code.length < 6 || code.length > 8 || !isValidAlnum(code)) continue;
    const start = match.index;
    const end = start + match[0].length;
    found.push({ code, start, end });
    usedSpans.push({ start, end });
  }
  for (const match of text.matchAll(ALNUM_PLAIN)) {
    const code = match[1] ?? '';
    if (code.length < 5 || code.length > 8 || !isValidAlnum(code)) continue;
    const start = match.index;
    const end = start + match[0].length;
    if (usedSpans.some((span) => start >= span.start && end <= span.end)) {
      continue;
    }
    found.push({ code, start, end });
  }
  return found;
}

function gap(
  start: number,
  end: number,
  otherStart: number,
  otherEnd: number,
): number {
  if (end < otherStart) return otherStart - end;
  if (otherEnd < start) return start - otherEnd;
  return 0;
}

function closestCode(
  text: string,
  found: Candidate[],
  maxDistance?: number,
): string | null {
  const keywords = [
    ...spans(text, ASCII_KEYWORD),
    ...spans(text, OTHER_KEYWORD),
  ];
  const limit =
    maxDistance ??
    (found.length === 1 ? LONE_KEYWORD_DISTANCE : MAX_KEYWORD_DISTANCE);
  let best: { code: string; distance: number; after: boolean } | null = null;
  for (const candidate of found) {
    for (const keyword of keywords) {
      const distance = gap(
        candidate.start,
        candidate.end,
        keyword.start,
        keyword.end,
      );
      if (distance > limit) continue;
      const after = candidate.start >= keyword.end;
      if (
        best === null ||
        distance < best.distance ||
        (distance === best.distance && after && !best.after)
      ) {
        best = { code: candidate.code, distance, after };
      }
    }
  }
  return best?.code ?? null;
}

// Keeps the original add-on's "Acme: 445566" behavior for short texts that
// never say "code" but still put a single number after a colon.
function colonFallback(text: string, found: Candidate[]): string | null {
  if (text.length > 120 || found.length !== 1) return null;
  const only = found[0];
  if (!only) return null;
  const colon = text.lastIndexOf(':', only.start);
  if (colon === -1 || only.start - colon > 30) return null;
  return only.code;
}

export function explainCode(text: string): {
  code: string | null;
  candidates: string[];
} {
  // Collapse horizontal whitespace while preserving line breaks during phone
  // detection so a code on line 1 never merges with a year/number on line 2.
  const linePreserved = text
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
  if (!linePreserved) return { code: null, candidates: [] };
  const phones = spans(linePreserved, PHONE);
  const notInPhone = (candidate: Candidate): boolean =>
    !phones.some(
      (phone) => candidate.start < phone.end && candidate.end > phone.start,
    );
  const numeric = candidates(linePreserved).filter(notInPhone);
  const alnum = alnumCandidates(linePreserved).filter(notInPhone);
  const unique: string[] = [];
  for (const candidate of [...numeric, ...alnum]) {
    if (!unique.includes(candidate.code)) unique.push(candidate.code);
  }
  const numericMatch =
    closestCode(linePreserved, numeric) ??
    colonFallback(linePreserved.replace(/\n+/g, ' '), numeric);
  const code =
    numericMatch ?? closestCode(linePreserved, alnum, MAX_KEYWORD_DISTANCE);
  return {
    code,
    candidates: unique,
  };
}

export function extractCode(text: string): string | null {
  return explainCode(text).code;
}
