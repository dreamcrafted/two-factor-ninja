interface Span {
  start: number;
  end: number;
}

interface Candidate {
  code: string;
  start: number;
  end: number;
  kind: 'numeric' | 'alnum' | 'spaced';
}

const MAX_KEYWORD_DISTANCE = 48;
const LONE_KEYWORD_DISTANCE = 240;

const ASCII_KEYWORD =
  /\b(?:otp|one[-\s]?time(?:\s+password)?|passcode|verification(?:\s+code)?|security\s+code|login\s+code|sign[-\s]?in\s+code|access\s+code|auth(?:entication)?(?:\s+code)?|confirmation\s+code|pin|2fa|mfa|(?<!area\s)(?<!zip\s)(?<!postal\s)(?<!country\s)(?<!bar\s)(?<!qr\s)(?<!promo\s)(?<!coupon\s)(?<!discount\s)(?<!referral\s)(?<!voucher\s)(?<!gift\s)(?<!invite\s)(?<!error\s)(?<!status\s)(?<!http\s)(?<!exit\s)(?<!return\s)(?<!source\s)(?<!color\s)(?<!hex\s)(?<!sort\s)(?<!swift\s)(?<!product\s)(?<!item\s)(?<!order\s)(?<!tracking\s)(?<!dress\s)(?<!building\s)(?<!door\s)(?<!gate\s)(?<!entry\s)(?<!keypad\s)(?<!lockbox\s)(?<!garage\s)(?<!lobby\s)(?<!alarm\s)(?<!wi-?fi\s)code)\b/gi;

const OTHER_KEYWORD =
  /验证码|驗證碼|校验码|安全码|动态密码|動態密碼|認証番号|認証コード|確認コード|セキュリティコード|ワンタイムパスワード|パスコード|인증번호|인증코드|보안코드|확인코드|일회용\s*비밀번호|код(?:\s+(?:подтверждения|безопасности|доступа|проверки|входа))?|пароль(?:\s+для\s+входа)?|c[óo]digo|codice(?:\s+di\s+(?:verifica|sicurezza|accesso|conferma))?|(?:best[äa]tigungs|sicherheits|verifizierungs|anmelde|zugangs|einmal|pr[üu]f|freischalt|aktivierungs|authentifizierungs)code|einmalpasswort|(?:verificatie|bevestigings|beveiligings|inlog|toegangs)code|kod\s+weryfikacyjny|doğrulama\s+kodu|verifieringskod|bekr[äa]ftelsekod|eng[åa]ngskod/gi;

const URL_SPAN = /https?:\/\/[^\s<>"')\]}]+/gi;

// Match real phone numbers (contiguous 10+ digits, international +country,
// parenthesized area code, or 3-3-4 / 4-3-4 hyphenated/dotted/spaced groups)
// using horizontal whitespace only so codes never merge across line breaks.
const PHONE =
  /(?<![A-Za-z0-9])(?:\+\d{1,3}[ .-]?(?:\(\d{2,4}\)|\d{2,4})(?:[ .-]?\d{2,4}){2,3}|\(\d{3}\)[ .-]?\d{3}[ .-]?\d{4}|\d{3}[-. ]\d{3}[-. ]\d{4}|0\d{3}[-. ]\d{3}[-. ]\d{4}|\d{10,})(?!\d)/g;

const LOCAL_PHONE_CONTEXT =
  /\b(?:call|tel(?:ephone)?|phone|dial|fax|hotline|helpline|text|reach|contact)\b[^.\n]{0,16}?(\d{3}[- ]\d{4})(?!\d)/gi;

// Match split numeric codes (3+3, 4+4, 2+2+2, or hyphenated 2-4 + 2-4 not part
// of a longer hyphenated digit chain like ISO dates or SSNs) and plain 4-8 digit
// codes, with strict letter boundaries and horizontal-only `[ -]` separators.
const CANDIDATE =
  /(?<![A-Za-z0-9])(?<!\d-)(\d{3})[- ](\d{3})(?!-\d)(?![A-Za-z0-9])|(?<![A-Za-z0-9])(?<!\d-)(\d{4})[- ](\d{4})(?!-\d)(?![A-Za-z0-9])|(?<![A-Za-z0-9])(?<!\d-)(\d{2})([- ])(\d{2})\6(\d{2})(?!-\d)(?![A-Za-z0-9])|(?<![A-Za-z0-9])(?<!\d-)(\d{2,4})-(\d{2,4})(?!-\d)(?![A-Za-z0-9])|(?<![A-Za-z0-9])(?<!\d-)(\d{4,8})(?!-\d)(?![A-Za-z0-9])/g;

// Match spaced single-digit sequences such as HTML <td>4</td><td>8</td>... -> "4 8 2 9 1 3".
const SPACED_SINGLE_DIGITS =
  /(?<![A-Za-z0-9])(?<!\d-)(\d(?: \d){3,7})(?!-\d)(?![A-Za-z0-9])/g;

const ALNUM_HYPHEN =
  /(?<![-A-Za-z0-9])([A-Z0-9]{2,4})-([A-Z0-9]{2,4})(?![-A-Za-z0-9])/g;
const ALNUM_SPACE =
  /(?<![-A-Za-z0-9])([A-Z0-9]{3,4}) ([A-Z0-9]{3,4})(?![-A-Za-z0-9])/g;
const ALNUM_PLAIN =
  /(?<![A-Za-z0-9]-)(?<![A-Za-z0-9])([A-Z0-9]{4,8})(?!-[A-Za-z0-9])(?![A-Za-z0-9])/g;

const NON_OTP_ALNUM =
  /^(?:\d+(?:AM|PM|MIN|MINS|SEC|SECS|HR|HRS|H|M|S|ST|ND|RD|TH|KB|MB|GB|TB|PX|EM|K|X)|(?:V|VER|Q|FY)\d+)$/;
const TECH_ALNUM =
  /^(?:SHA1|SHA256|SHA512|MD5|AES256|UTF8|UTF16|BASE64|OAUTH2|HTTP2|HTTP3|HTML5|CSS3|MP3|MP4|H264|ISO8601|TLS12|TLS13|IPV4|IPV6|WEB3|3DS|2FA|K8S|I18N|L10N|A11Y|401K|B2B|B2C|P2P)$/;

const CURRENCY_PREFIX_RE = /[$€£¥₹]\s*$/;
const CURRENCY_OR_UNIT_SUFFIX_RE =
  /^\s*(?:%|USD|EUR|GBP|CAD|AUD|JPY|CHF|INR)\b/i;
const RANGE_UNIT_SUFFIX_RE =
  /^\s*(?:minutes?|mins?|seconds?|secs?|hours?|hrs?|days?|weeks?|months?|years?|%|percent|px|em|rem|am|pm)\b/i;
const US_STATE_CODE_SRC =
  '(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)';
const US_STATE_ZIP_BEFORE_RE = new RegExp(`\\b${US_STATE_CODE_SRC}\\s+$`);
const US_STATE_ZIP_COMMA_BEFORE_RE = new RegExp(
  `,\\s*${US_STATE_CODE_SRC}\\s+$`,
  'i',
);
const CORP_SUFFIX_YEAR_RE = /\b(?:inc|llc|ltd|corp|co|gmbh|plc)\.?,?\s*$/i;
const COPYRIGHT_OR_DATE_YEAR_RE =
  /(?:©|\(c\)|copyright|\bin|\bsince|\buntil|\bthrough|\bfrom|\bjan(?:uary)?|\bfeb(?:ruary)?|\bmar(?:ch)?|\bapr(?:il)?|\bmay|\bjune?|\bjuly?|\baug(?:ust)?|\bsep(?:t(?:ember)?)?|\boct(?:ober)?|\bnov(?:ember)?|\bdec(?:ember)?)\s*$/i;
const NUMERIC_DATE_BEFORE_YEAR_RE =
  /(?:\b\d{1,2}[/.-]\d{1,2}[/.-]|\b\d{1,2}\/)$/;
const NUMERIC_DATE_AFTER_YEAR_RE = /^[/.-]\d{1,2}[/.-]\d{1,2}\b/;
const NON_OTP_PREFIX_RE =
  /(?:\b(?:order|invoice|ticket|case|tracking|receipt|ref(?:erence)?(?:\s+(?:id|no|num|number))?|error(?:\s+code)?|status(?:\s+code)?|http(?:\s+status)?|port|ext(?:ension)?|apt|suite|unit|p\.?o\.?\s*box|zip(?:\s+code)?|postal(?:\s+code)?|area(?:\s+code)?|country(?:\s+code)?|promo(?:\s+code)?|coupon(?:\s+code)?|discount(?:\s+code)?|referral(?:\s+code)?|voucher(?:\s+code)?|gift(?:\s+code)?|invite(?:\s+code)?|sort(?:\s+code)?|product(?:\s+code)?|item(?:\s+code)?|(?:door|gate|entry|keypad|lockbox|garage|lobby|alarm|wi-?fi)\s+code|routing(?:\s+number)?|account(?:\s+number)?|total|subtotal|amount|price|balance|fee|cost))\s*(?:(?:#|no\.?|num\.?|id)\s*)?[:=-]?\s*$/i;
const COLON_EXCLUDED_BEFORE_RE =
  /(?:\b(?:zip|postal|area|country|promo|coupon|discount|referral|voucher|gift|invite|error|status|sort|product|item|door|gate|entry|keypad|lockbox|garage|lobby|alarm|wi-?fi)\s+code|\b(?:order|invoice|ticket|case|tracking|receipt|total|subtotal|amount|price|balance|fee|cost|port|time|date|at|https?|mailto|tel|ftp))\s*$/i;
const PROMO_DISCOUNT_BEFORE_RE =
  /\b(?:(?:\d+\s*%|[$€£¥₹]\s*\d+)\s+off\b|off\s+(?:your\s+)?(?:first\s+|next\s+)?(?:order|purchase|cart|booking|subscription|plan)\b|save\s+(?:\d+\s*%|[$€£¥₹]\s*\d+)\b|promo(?:tional)?\s+offer\b|discount\s+on\b)/i;
const PROMO_DISCOUNT_AFTER_RE =
  /\b(?:for\s+(?:\d+\s*%|[$€£¥₹]\s*\d+)\s+off\b|to\s+(?:get|save)\s+(?:\d+\s*%|[$€£¥₹]\s*\d+)\b|off\s+(?:your\s+)?(?:first\s+|next\s+)?(?:order|purchase|cart)\b)/i;
const AUTH_RESET_CONTEXT =
  /\b(?:password\s+reset|reset(?:\s+your)?(?:\s+[a-z0-9.-]+){0,3}\s+password|account\s+recovery|identity\s+verification|verify\s+your\s+(?:account|identity|email|phone))\b/gi;
const IS_YOUR_AFTER_RE = /^[ \t]+is[ \t]+your\b/i;
const IS_YOUR_NON_OTP_RE =
  /^[ \t]+is[ \t]+your[ \t]+(?:new[ \t]+)?(?:order|invoice|ticket|case|tracking|receipt|ref(?:erence)?|account|routing|balance|total|subtotal|amount|price|fee|cost|zip|postal|area|promo|coupon|discount|referral|voucher|gift|invite|confirmation[ \t]+number|phone|member(?:ship)?|customer|policy|claim|room|flight|gate|seat|year)\b/i;
const TRUNCATED_IS_YOUR_END_RE =
  /^(?:[ \t]+is(?:[ \t]+y(?:o(?:u(?:r)?)?)?)?)?(?:\.{1,3}|\u2026)?\s*$/i;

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

function localPhoneSpans(text: string): Span[] {
  const found: Span[] = [];
  for (const match of text.matchAll(LOCAL_PHONE_CONTEXT)) {
    const number = match[1];
    if (!number) continue;
    const end = match.index + match[0].length;
    found.push({ start: end - number.length, end });
  }
  return found;
}

function sameLineBefore(text: string, start: number, maxLen = 40): string {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  return text.slice(Math.max(lineStart, start - maxLen), start);
}

function sameLineAfter(text: string, end: number, maxLen = 24): string {
  const nextNl = text.indexOf('\n', end);
  const lineEnd = nextNl === -1 ? text.length : nextNl;
  return text.slice(end, Math.min(lineEnd, end + maxLen));
}

function isExcludedByContext(
  text: string,
  start: number,
  end: number,
  code: string,
  rawMatch: string,
): boolean {
  const before = sameLineBefore(text, start);
  const after = sameLineAfter(text, end);

  if (CURRENCY_PREFIX_RE.test(before)) return true;
  if (CURRENCY_OR_UNIT_SUFFIX_RE.test(after)) return true;
  if (
    /^\.\d{2}\b/.test(after) &&
    /\b(?:total|subtotal|price|amount|balance|fee|cost|paid|charge)\b/i.test(
      before,
    )
  ) {
    return true;
  }

  // Reject durations, CSS lengths, and ranges such as "3600 seconds" or "10-15 minutes".
  if (
    (rawMatch.includes('-') || /^\d+$/.test(rawMatch)) &&
    RANGE_UNIT_SUFFIX_RE.test(after)
  ) {
    return true;
  }
  if (/^\d{2}-\d{2}$/.test(rawMatch)) {
    // Reject bare 2-digit ranges like "10-15" unless immediately preceded by an
    // explicit OTP keyword/colon on the same line.
    if (!/(?:otp|pin|code|passcode)\s*[:=-]?\s*$/i.test(before)) {
      return true;
    }
  }

  // Reject US state + 5-digit ZIP codes (e.g. "San Francisco, CA 94107").
  if (
    /^\d{5}$/.test(code) &&
    (US_STATE_ZIP_BEFORE_RE.test(before) ||
      US_STATE_ZIP_COMMA_BEFORE_RE.test(before))
  ) {
    return true;
  }

  // Reject copyright / corporate / calendar years (e.g. "© 2026 Linear",
  // "Acme Inc. 2026", "in 2026", "03/21/2027") while still allowing explicit
  // OTPs like "Your PIN is 2026".
  if (
    /^(?:19|20)\d{2}$/.test(code) &&
    (COPYRIGHT_OR_DATE_YEAR_RE.test(before) ||
      CORP_SUFFIX_YEAR_RE.test(before) ||
      NUMERIC_DATE_BEFORE_YEAR_RE.test(before) ||
      NUMERIC_DATE_AFTER_YEAR_RE.test(after))
  ) {
    return true;
  }

  if (NON_OTP_PREFIX_RE.test(before)) return true;

  const promoBefore = sameLineBefore(text, start, 72);
  const promoAfter = sameLineAfter(text, end, 48);
  if (
    PROMO_DISCOUNT_BEFORE_RE.test(promoBefore) ||
    PROMO_DISCOUNT_AFTER_RE.test(promoAfter)
  ) {
    return true;
  }

  return false;
}

function numericCandidates(text: string): Candidate[] {
  const found: Candidate[] = [];
  const usedSpans: Span[] = [];
  for (const match of text.matchAll(CANDIDATE)) {
    const start = match.index;
    const end = start + match[0].length;
    const separated = `${match[1] ?? ''}${match[2] ?? ''}${match[3] ?? ''}${match[4] ?? ''}${match[5] ?? ''}${match[7] ?? ''}${match[8] ?? ''}${match[9] ?? ''}${match[10] ?? ''}`;
    const code = match[11] ?? separated;
    if (code.length < 4 || code.length > 8) continue;
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'numeric' });
    usedSpans.push({ start, end });
  }
  for (const match of text.matchAll(SPACED_SINGLE_DIGITS)) {
    const start = match.index;
    const end = start + match[0].length;
    if (usedSpans.some((span) => start < span.end && end > span.start)) {
      continue;
    }
    const code = (match[1] ?? '').replace(/ /g, '');
    if (code.length < 4 || code.length > 8) continue;
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'spaced' });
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
    if (code.length < 4 || code.length > 8 || !isValidAlnum(code)) continue;
    const start = match.index;
    const end = start + match[0].length;
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'alnum' });
    usedSpans.push({ start, end });
  }
  for (const match of text.matchAll(ALNUM_SPACE)) {
    const left = match[1] ?? '';
    const right = match[2] ?? '';
    const code = `${left}${right}`;
    // Require both halves to contain mixed letters+digits (e.g. "AB34 CD56")
    // so English words like "CODE 1234" or "USE 1234" are never glued together.
    const bothMixed =
      /[A-Z]/.test(left) &&
      /\d/.test(left) &&
      /[A-Z]/.test(right) &&
      /\d/.test(right);
    if (
      !bothMixed ||
      code.length < 6 ||
      code.length > 8 ||
      !isValidAlnum(code)
    ) {
      continue;
    }
    const start = match.index;
    const end = start + match[0].length;
    if (usedSpans.some((span) => start < span.end && end > span.start)) {
      continue;
    }
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'alnum' });
    usedSpans.push({ start, end });
  }
  for (const match of text.matchAll(ALNUM_PLAIN)) {
    const code = match[1] ?? '';
    if (code.length < 4 || code.length > 8 || !isValidAlnum(code)) continue;
    const start = match.index;
    const end = start + match[0].length;
    if (usedSpans.some((span) => start >= span.start && end <= span.end)) {
      continue;
    }
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'alnum' });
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
  urlSpans: readonly Span[] = [],
): string | null {
  if (found.length === 0) return null;
  const keywords = [
    ...spans(text, ASCII_KEYWORD),
    ...spans(text, OTHER_KEYWORD),
  ].filter((kw) => !urlSpans.some((u) => kw.start < u.end && kw.end > u.start));
  if (keywords.length === 0) return null;

  const isSingleCandidate = found.length === 1;
  let best: {
    code: string;
    distance: number;
    after: boolean;
    numeric: boolean;
  } | null = null;

  for (const candidate of found) {
    const limit =
      candidate.kind === 'numeric' && isSingleCandidate
        ? LONE_KEYWORD_DISTANCE
        : MAX_KEYWORD_DISTANCE;
    for (const keyword of keywords) {
      const distance = gap(
        candidate.start,
        candidate.end,
        keyword.start,
        keyword.end,
      );
      if (distance > limit) continue;
      const after = candidate.start >= keyword.end;
      const numeric = candidate.kind !== 'alnum';
      if (
        best === null ||
        distance < best.distance ||
        (distance === best.distance && numeric && !best.numeric) ||
        (distance === best.distance &&
          numeric === best.numeric &&
          after &&
          !best.after)
      ) {
        best = { code: candidate.code, distance, after, numeric };
      }
    }
  }
  return best?.code ?? null;
}

// Keeps the original add-on's "Acme: 445566" behavior for short texts that
// never say "code" but still put a single numeric OTP after a non-URL, non-time colon.
function colonFallback(text: string, found: Candidate[]): string | null {
  const plainNumeric = found.filter((c) => c.kind === 'numeric');
  if (text.length > 120 || plainNumeric.length !== 1) return null;
  const only = plainNumeric[0];
  if (!only) return null;

  let searchFrom = only.start - 1;
  while (searchFrom >= 0) {
    const colon = text.lastIndexOf(':', searchFrom);
    if (colon === -1 || only.start - colon > 30) return null;
    // Skip timestamp colons like "10:30".
    const prev = text[colon - 1] ?? '';
    const next = text[colon + 1] ?? '';
    if (/\d/.test(prev) && /\d/.test(next)) {
      searchFrom = colon - 1;
      continue;
    }
    const between = text.slice(colon + 1, only.start);
    // Reject sentence boundaries or currency symbols between colon and number.
    if (/[.!?$€£¥₹]/.test(between)) return null;
    const beforeColon = sameLineBefore(text, colon, 32);
    if (COLON_EXCLUDED_BEFORE_RE.test(beforeColon)) return null;
    return only.code;
  }
  return null;
}

function truncatedAuthFallback(
  text: string,
  found: Candidate[],
  urlSpans: readonly Span[],
): string | null {
  const plainNumeric = found.filter((c) => c.kind === 'numeric');
  if (plainNumeric.length !== 1) return null;
  const only = plainNumeric[0];
  if (!only) return null;

  const contexts = spans(text, AUTH_RESET_CONTEXT).filter(
    (ctx) => !urlSpans.some((u) => ctx.start < u.end && ctx.end > u.start),
  );
  if (contexts.length === 0) return null;

  const after = text.slice(only.end);
  if (IS_YOUR_AFTER_RE.test(after) && !IS_YOUR_NON_OTP_RE.test(after)) {
    return only.code;
  }
  if (TRUNCATED_IS_YOUR_END_RE.test(after)) {
    const before = sameLineBefore(text, only.start, 40);
    const atSentenceStart =
      before.trim().length === 0 || /[.!?]\s*$/.test(before);
    const nearContext = contexts.some(
      (ctx) => only.start >= ctx.end && only.start - ctx.end <= 80,
    );
    if (atSentenceStart && nearContext) {
      return only.code;
    }
  }
  return null;
}

export function explainCode(text: string): {
  code: string | null;
  candidates: string[];
} {
  // Strip invisible zero-width characters & soft hyphens, normalize Unicode
  // dashes and thin spaces, and collapse horizontal whitespace while preserving
  // line breaks so a code on line 1 never merges with a year/number on line 2.
  const linePreserved = text
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
  if (!linePreserved) return { code: null, candidates: [] };

  const urlSpans = spans(linePreserved, URL_SPAN);
  const excludedSpans = [
    ...urlSpans,
    ...spans(linePreserved, PHONE),
    ...localPhoneSpans(linePreserved),
  ];
  const notExcluded = (candidate: Candidate): boolean =>
    !excludedSpans.some(
      (span) => candidate.start < span.end && candidate.end > span.start,
    );

  const numeric = numericCandidates(linePreserved).filter(notExcluded);
  const alnum = alnumCandidates(linePreserved).filter(notExcluded);
  const all = [...numeric, ...alnum];

  const unique: string[] = [];
  for (const candidate of all) {
    if (!unique.includes(candidate.code)) unique.push(candidate.code);
  }

  const code =
    closestCode(linePreserved, all, urlSpans) ??
    colonFallback(linePreserved, numeric) ??
    truncatedAuthFallback(linePreserved, numeric, urlSpans);
  return {
    code,
    candidates: unique,
  };
}

export function extractCode(text: string): string | null {
  return explainCode(text).code;
}
