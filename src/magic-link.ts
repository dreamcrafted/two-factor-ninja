import { isLocalOrIpHost } from './domain-match';
import { hasOtpField } from './fill-otp';

const NOISE_DOMAINS = [
  'twitter.com',
  'x.com',
  'facebook.com',
  'linkedin.com',
  'instagram.com',
  'youtube.com',
  'fastmailusercontent.com',
  'googleusercontent.com',
] as const;

const NOISE_HOST_PREFIXES = [
  'status.',
  'help.',
  'docs.',
  'blog.',
  'support.',
  'community.',
  'learn.',
  'kb.',
] as const;

const NOISE_PATH =
  /\/(?:unsubscribe(?:[a-z0-9_-]*)|notifications|beacon|mute|actions\/runs|commits?|pulls?|issues|discussions|comments|releases|privacy|terms|support|help|preferences|settings|articles?|blog|docs|faq|guide|changelog|learn|imageproxy|proxy)\b|\.(?:png|jpe?g|gif|svg|css|js|ico|woff2?)$/i;

const NON_TOKEN_QUERY_PARAMS = new Set([
  'ref',
  'return',
  'return_to',
  'redirect',
  'redirect_uri',
  'next',
  'continue',
  'from',
  'source',
  'email_source',
  'ref_campaign',
  'ref_source',
  'lang',
  'locale',
  'hl',
  'tab',
  'view',
  'page',
  'section',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
]);

const DESTRUCTIVE_URL_PATH =
  /\/(?:revoke|deny|reject|block|lock|freeze|suspend|disable|logout|log[-_]?out|sign[-_]?out|signout|cancel|opt[-_]?out|optout|reset(?:[-_]?password)?|password[-_]?reset|forgot[-_]?password|change[-_]?password|delete[-_]?account|deactivate|close[-_]?account|report|flag|abuse|dispute|security[-_]?alert|activity)\b|[?&](?:action|op|intent|mode|type)=(?:revoke|deny|reject|block|lock|logout|signout|cancel|optout|reset|delete|report)\b/i;

const DESTRUCTIVE_TEXT =
  /\b(?:revoke|deny|reject|block|lock(?:\s+(?:my|your|the)?\s*account)?|freeze|suspend|log\s*out|sign\s*out|cancel|opt\s*out|unsubscribe|reset(?:\s+(?:my|your)?\s*password)?|not\s+(?:me|you)|wasn['\u2019]?t\s+(?:me|you)|didn['\u2019]?t\s+(?:request|sign\s*in|authorize)|was\s+not\s+(?:me|you)|review\s+(?:activity|security|devices?|sessions?)|secure\s+(?:my|your)\s+account|report\s+(?:this|suspicious|fraud|phishing)|manage\s+(?:devices?|sessions?|preferences)|track\s+(?:your\s+)?(?:order|shipment|package)|view\s+(?:order|receipt|invoice))\b/i;

const BARE_URL_SECURITY_ALERT_RE =
  /\b(?:if\s+this\s+(?:wasn['\u2019]?t|was\s+not)\s+(?:you|me)|(?:wasn['\u2019]?t|was\s+not)\s+(?:you|me),?\s*(?:let\s+us\s+know|report|tap|click|secure|lock)|we\s+noticed\s+a\s+(?:new\s+)?(?:login|sign[-\s]?in)\b|unrecognized\s+(?:device|login|sign[-\s]?in))\b/i;

const NON_AUTH_CTA_TEXT =
  /\b(?:(?:view|see|check|download|read|review)\s+(?:my\s+|your\s+|the\s+|latest\s+|account\s+)?(?:balance|statements?|bills?|invoices?|receipts?|orders?|payments?|messages?|documents?|details|summary|reports?|billing)|(?:pay|make)\s+(?:my\s+|your\s+|a\s+)?(?:bill|balance|invoice|payment|now)|(?:update|edit|change)\s+(?:my\s+|your\s+)?(?:payment|billing|card|settings|preferences|profile|contact\s+info(?:rmation)?|notifications?)|manage\s+(?:my\s+|your\s+)?(?:account|billing|subscriptions?|payments?|notifications?|settings))\b/i;

const OPEN_REDIRECT_PATH_RE =
  /^\/(?:url|redirect|redir|out|goto|away|exit|leave|external)\b/i;
const OPEN_REDIRECT_PARAMS = [
  'q',
  'url',
  'u',
  'to',
  'dest',
  'target',
  'redirect',
  'redirect_uri',
  'next',
  'continue',
  'return',
  'return_to',
  'r',
] as const;

const AUTH_PATH_TOKEN =
  /^(?:login|signin|sign-in|sign_in|auth|magic|verify|confirm|callback|sso|session|token|one-time|one_time|onetime|email-link|email_link|passwordless)$/i;
const AUTH_PATH_PHRASE =
  /(?:^|[-_.])(?:sign[-_]?in|one[-_]?time|email[-_]?link)(?:$|[-_.])/i;
const AUTH_QUERY_KEY =
  /(?:^|[-_])(?:login|signin|auth|magic|verify|confirm|callback|sso|session|token|code|oobcode|otp|ticket|nonce|sig|signature|one[-_]?time|passwordless)(?:$|[-_])|(?:token|code)$/i;

const NON_TOKEN_QUERY_VALUES =
  /^(?:true|false|yes|no|required|expired|timeout|standard|default|email|password|web|mobile|desktop)$/i;

const AUTH_TEXT =
  /(?:sign\s+in|log\s+in|magic\s+link|verify\s+(?:your\s+)?email|confirm\s+(?:your\s+)?(?:email|sign[-\s]?in|log[-\s]?in)|one-click\s+(?:sign[-\s]?in|log[-\s]?in|login)|complete\s+(?:sign[-\s]?in|log[-\s]?in)|authenticate|enter\s+workspace|\biniciar\s+sesi[óo]n\b|\benlace\s+m[áa]gico\b|\benlace\s+de\s+(?:inicio\s+de\s+sesi[óo]n|acceso|verificaci[óo]n)\b|\bverifica(?:r)?\s+tu\s+correo\b|\bconfirma(?:r)?\s+tu\s+(?:correo|inicio\s+de\s+sesi[óo]n)\b|\bse\s+connecter\b|\blien\s+magique\b|\blien\s+de\s+connexion\b|\bv[ée]rifi(?:er|ez)\s+votre\s+(?:adresse\s+)?e-?mail\b|\bconfirm(?:er|ez)\s+votre\s+(?:adresse\s+)?e-?mail\b|\banmelden\b|\beinloggen\b|\banmeldelink\b|\bbest[äa]tigungslink\b|\be-?mail(?:-adresse)?\s+best[äa]tigen\b|\banmeldung\s+best[äa]tigen\b|\bentrar\b|\bfazer\s+login\b|\blink\s+m[áa]gico\b|\blink\s+de\s+(?:acesso|login)\b|\bverifi(?:car|que)\s+seu\s+e-?mail\b|\bconfirm(?:ar|e)\s+seu\s+e-?mail\b|\baccedi\b|\baccedere\b|\blink\s+magico\b|\blink\s+di\s+accesso\b|\bverifica\s+la\s+tua\s+email\b|\bconferma\s+la\s+tua\s+email\b|\binloggen\b|\bmagische\s+link\b|\binloglink\b|\bbevestig\s+je\s+e-?mail\b|\bverifieer\s+je\s+e-?mail\b|ログイン|サインイン|マジックリンク|ログインリンク|メールアドレスを(?:確認|認証)|로그인|매직\s*링크|로그인\s*링크|이메일\s*(?:인증|확인)|登录|登入|魔法链接|登录链接|登入連結|验证(?:您的)?邮箱|驗證(?:您的)?電子郵件)/i;

const MESSAGE_AUTH_INTENT_RE =
  /(?:\b(?:sign\s*[- ]?in|log\s*[- ]?in|login|magic\s+link|one[-\s]?time\s+(?:link|sign[-\s]?in|log[-\s]?in|login|access)|one[-\s]?click|passwordless|verify\s+(?:your\s+)?(?:email|account|identity|sign[-\s]?in|log[-\s]?in)|confirm\s+(?:your\s+)?(?:email|account|sign[-\s]?in|log[-\s]?in)|authenticate|enter\s+workspace|access\s+your\s+account|iniciar\s+sesi[óo]n|enlace\s+m[áa]gico|enlace\s+de\s+(?:inicio\s+de\s+sesi[óo]n|acceso|verificaci[óo]n)|verifica(?:r)?\s+tu\s+correo|confirma(?:r)?\s+tu\s+(?:correo|inicio\s+de\s+sesi[óo]n)|se\s+connecter|lien\s+magique|lien\s+de\s+connexion|v[ée]rifi(?:er|ez)\s+votre\s+(?:adresse\s+)?e-?mail|confirm(?:er|ez)\s+votre\s+(?:adresse\s+)?e-?mail|anmelden|einloggen|anmeldelink|best[äa]tigungslink|e-?mail(?:-adresse)?\s+best[äa]tigen|anmeldung\s+best[äa]tigen|entrar|fazer\s+login|link\s+m[áa]gico|link\s+de\s+(?:acesso|login)|verifi(?:car|que)\s+seu\s+e-?mail|confirm(?:ar|e)\s+seu\s+e-?mail|accedi|accedere|link\s+magico|link\s+di\s+accesso|verifica\s+la\s+tua\s+email|conferma\s+la\s+tua\s+email|inloggen|magische\s+link|inloglink|bevestig\s+je\s+e-?mail|verifieer\s+je\s+e-?mail)\b|ログイン|サインイン|マジックリンク|ログインリンク|メールアドレスを(?:確認|認証)|로그인|매직\s*링크|로그인\s*링크|이메일\s*(?:인증|확인)|登录|登入|魔法链接|登录链接|登入連結|验证(?:您的)?邮箱|驗證(?:您的)?電子郵件)/i;

const STRONG_MAGIC_LINK_INTENT_RE =
  /(?:\b(?:magic\s+link|one[-\s]?time\s+(?:link|sign[-\s]?in|log[-\s]?in|login|access)|one[-\s]?click\s+(?:sign[-\s]?in|log[-\s]?in|login)|passwordless|verify\s+(?:your\s+)?(?:email|account|identity|sign[-\s]?in|log[-\s]?in)|confirm\s+(?:your\s+)?(?:email|account|sign[-\s]?in|log[-\s]?in)|click\s+(?:the\s+)?(?:button|link)(?:\s+below)?\s+to\s+(?:sign\s*in|log\s*in|verify)|sign\s*in\s+(?:with|using)\s+this\s+(?:link|button)|enter\s+workspace|complete\s+(?:your\s+)?(?:sign[-\s]?in|log[-\s]?in)|enlace\s+m[áa]gico|enlace\s+de\s+(?:inicio\s+de\s+sesi[óo]n|acceso|verificaci[óo]n)|verifica(?:r)?\s+tu\s+correo|confirma(?:r)?\s+tu\s+(?:correo|inicio\s+de\s+sesi[óo]n)|lien\s+magique|lien\s+de\s+connexion|v[ée]rifi(?:er|ez)\s+votre\s+(?:adresse\s+)?e-?mail|confirm(?:er|ez)\s+votre\s+(?:adresse\s+)?e-?mail|anmeldelink|best[äa]tigungslink|e-?mail(?:-adresse)?\s+best[äa]tigen|anmeldung\s+best[äa]tigen|link\s+m[áa]gico|link\s+de\s+(?:acesso|login)|verifi(?:car|que)\s+seu\s+e-?mail|confirm(?:ar|e)\s+seu\s+e-?mail|link\s+magico|link\s+di\s+accesso|verifica\s+la\s+tua\s+email|conferma\s+la\s+tua\s+email|magische\s+link|inloglink|bevestig\s+je\s+e-?mail|verifieer\s+je\s+e-?mail)\b|マジックリンク|ログインリンク|メールアドレスを(?:確認|認証)|매직\s*링크|로그인\s*링크|이메일\s*(?:인증|확인)|魔法链接|登录链接|登入連結|验证(?:您的)?邮箱|驗證(?:您的)?電子郵件)/i;

const NEGATIVE_TRANSACTIONAL_INTENT_RE =
  /\b(?:secure\s+message|account\s+inquiry|replied\s+to\s+your\s+(?:comment|post|thread)|workflow\s+run|run\s+failed|statement(?:\s+is)?\s+ready|(?:discharge\s+)?documents?\s+(?:are\s+)?ready|results?\s+(?:are\s+)?ready|monthly\s+(?:statement|bill|billing)|invoice\b|order\s+confirmation|has\s+shipped|shipping\s+update|delivery\s+update|track\s+your\s+(?:order|package|shipment)|weekly\s+digest|daily\s+digest|newsletter|you\s+have\s+a\s+new\s+(?:message|reply|comment|notification))\b/i;

const BARE_URL_RE = /https:\/\/[^\s<>"')\]}]+/gi;

function stripBareUrls(value: string): string {
  return value.replace(BARE_URL_RE, ' ').replace(/\s+/g, ' ').trim();
}

function hasMessageAuthIntent(context: string): boolean {
  if (context.length === 0) return true;
  const prose = stripBareUrls(context);
  if (prose.length === 0) return true;
  if (STRONG_MAGIC_LINK_INTENT_RE.test(prose)) return true;
  if (NEGATIVE_TRANSACTIONAL_INTENT_RE.test(prose)) return false;
  return MESSAGE_AUTH_INTENT_RE.test(prose);
}

// Require explicit auth-specific confirmation text (no bare "Continue").
const CONFIRM_LABEL_RE =
  /^(?:sign\s*in|log\s*in|continue\s+(?:to\s+(?:sign\s*in|log\s*in)|sign\s*in|log\s*in)|verify(?:\s+(?:email|account|sign[- ]?in|log[- ]?in))?|confirm(?:\s+(?:sign[- ]?in|log[- ]?in|email|login))?|complete\s+(?:sign[- ]?in|log[- ]?in)|yes,?\s*(?:sign\s*in|it['\u2019]?s\s+me)|iniciar\s+sesi[óo]n|se\s+connecter|anmelden|einloggen|entrar|fazer\s+login|accedi|inloggen|confirmar(?:\s+(?:inicio\s+de\s+sesi[óo]n|acceso|correo))?|confirmer(?:\s+(?:la\s+connexion|mon\s+e-?mail))?|best[äa]tigen|bevestigen|ログイン|サインイン|로그인|登录|登入)$/i;

// Generic action labels that make a page ambiguous when paired with an auth confirm button.
const AMBIGUOUS_CONFIRM_LABEL_RE =
  /^(?:continue|next|proceed|submit|accept|agree|allow|approve|confirm)$/i;

const NON_BLOCKING_INPUT_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'image',
  'reset',
]);

const MAX_RAW_HTML_CHARS = 262_144;
const MAX_HTML_SCAN_CHARS = 65_536;
const MAX_MAGIC_LINK_LEN = 4096;

export interface MagicAnchorCandidate {
  href: string;
  text: string;
  around?: string;
}

function hasAsciiControlChar(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) return true;
  }
  return false;
}

export function isSafeMagicLink(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_MAGIC_LINK_LEN
  ) {
    return false;
  }
  // Reject embedded CR/LF/TAB or ASCII control chars before WHATWG URL strips them.
  if (hasAsciiControlChar(value)) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (
    url.protocol !== 'https:' ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.hostname.length === 0
  ) {
    return false;
  }
  // Never auto-accept loopback, localhost, RFC1918, ULA, or link-local hosts.
  if (isLocalOrIpHost(url.hostname) || url.hostname === '0.0.0.0') {
    return false;
  }
  return true;
}

export function magicLinkHost(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return '';
  }
}

const NAMED_BASIC_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
};

function decodeBasicEntities(value: string): string {
  return value.replace(
    /&(?:#(\d{1,5})|#x([0-9a-f]{1,4})|([a-z]+));/gi,
    (
      entity,
      dec: string | undefined,
      hex: string | undefined,
      name: string | undefined,
    ) => {
      if (dec !== undefined) {
        const code = Number(dec);
        if (code >= 32 && code <= 126) return String.fromCodePoint(code);
        return entity;
      }
      if (hex !== undefined) {
        const code = Number.parseInt(hex, 16);
        if (code >= 32 && code <= 126) return String.fromCodePoint(code);
        return entity;
      }
      if (name !== undefined) {
        const key = name.toLowerCase();
        if (Object.hasOwn(NAMED_BASIC_ENTITIES, key)) {
          return NAMED_BASIC_ENTITIES[key] ?? entity;
        }
      }
      return entity;
    },
  );
}

function stripTagsWithAlt(value: string): string {
  // Preserve <img alt="Sign in"> labels before stripping HTML tags.
  const withImgAlt = value.replace(
    /<img\b[^>]*\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))[^>]*>/gi,
    (
      _m,
      dq: string | undefined,
      sq: string | undefined,
      uq: string | undefined,
    ) => ` ${dq ?? sq ?? uq ?? ''} `,
  );
  return decodeBasicEntities(
    withImgAlt
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function cleanTrailingPunctuation(url: string): string {
  return url.replace(/[.,;!?)\]}>]+$/, '');
}

function isOpenRedirect(parsed: URL): boolean {
  if (!OPEN_REDIRECT_PATH_RE.test(parsed.pathname)) return false;
  for (const param of OPEN_REDIRECT_PARAMS) {
    const val = parsed.searchParams.get(param);
    if (!val || !/^https?:\/\//i.test(val.trim())) continue;
    try {
      const target = new URL(val.trim());
      if (target.hostname.toLowerCase() !== parsed.hostname.toLowerCase()) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isNoiseUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (NOISE_HOST_PREFIXES.some((prefix) => host.startsWith(prefix))) {
    return true;
  }
  if (
    NOISE_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    )
  ) {
    return true;
  }
  if (NOISE_PATH.test(parsed.pathname)) return true;
  if (DESTRUCTIVE_URL_PATH.test(`${parsed.pathname}${parsed.search}`)) {
    return true;
  }
  if (/%2f/i.test(parsed.pathname)) {
    try {
      const decodedPath = decodeURIComponent(parsed.pathname);
      if (
        NOISE_PATH.test(decodedPath) ||
        DESTRUCTIVE_URL_PATH.test(decodedPath)
      ) {
        return true;
      }
    } catch {
      // Malformed percent-encoding; skip decoded path checks.
    }
  }
  if (isOpenRedirect(parsed)) return true;
  return false;
}

const PASCAL_OR_CAMEL_WORD_RE = /^[a-z]*(?:[A-Z][a-z]{2,})*$/;
const STATIC_DOC_EXT_RE = /\.(?:html?|aspx?|php|jsp|cfm)$/i;
const ENCODED_URL_CHARS_RE = /%(?:2f|3f|3d)/i;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRIVIAL_REPEAT_RE = /^(.{1,3})\1{3,}$/;
const UNIFORM_ALPHA_TOKEN_RE = /^(?:[a-z]{18,}|[A-Z]{18,})$/;
const VOWEL_RE = /[aeiou]/gi;

/** Computes Shannon entropy (bits per character) of a string. */
export function shannonEntropy(value: string): number {
  if (value.length === 0) return 0;
  const counts = new Map<string, number>();
  let total = 0;
  for (const ch of value) {
    total += 1;
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / total;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function vowelRatio(value: string): number {
  if (value.length === 0) return 0;
  const matches = value.match(VOWEL_RE);
  return (matches ? matches.length : 0) / value.length;
}

function countCaseTransitions(value: string): number {
  let transitions = 0;
  let prevCase: 'lower' | 'upper' | null = null;
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    const isLower = code >= 97 && code <= 122;
    const isUpper = code >= 65 && code <= 90;
    if (!isLower && !isUpper) {
      prevCase = null;
      continue;
    }
    const currCase = isLower ? 'lower' : 'upper';
    if (prevCase !== null && prevCase !== currCase) {
      transitions += 1;
    }
    prevCase = currCase;
  }
  return transitions;
}

function looksLikeOpaqueToken(raw: string, minLen: number): boolean {
  const value = raw.trim();
  if (value.length < minLen) return false;
  if (STATIC_DOC_EXT_RE.test(value) && !ENCODED_URL_CHARS_RE.test(value)) {
    return false;
  }
  if (TRIVIAL_REPEAT_RE.test(value)) return false;
  const entropy = shannonEntropy(value);
  if (entropy < 1.8) return false;
  if (value.length >= 12 && ENCODED_URL_CHARS_RE.test(value)) return true;
  if (UUID_RE.test(value)) return true;
  const minSinglePart = Math.min(minLen, 8);
  let mixedMultiParts = 0;
  for (const part of value.split('-')) {
    if (part.length === 0) continue;
    if (/[a-z]/i.test(part) && /\d/.test(part)) {
      if (part.length >= minSinglePart) return true;
      if (part.length >= 4) mixedMultiParts += 1;
    }
  }
  if (mixedMultiParts >= 2) return true;
  if (/^\d{16,}$/.test(value)) return entropy >= 2.2;
  if (
    value.length >= 16 &&
    !PASCAL_OR_CAMEL_WORD_RE.test(value) &&
    countCaseTransitions(value) >= 4
  ) {
    return entropy >= 2.6;
  }
  if (value.length >= 12 && /(?:~~|==)$/.test(value)) return entropy >= 2.2;
  if (
    UNIFORM_ALPHA_TOKEN_RE.test(value) &&
    entropy >= 3.5 &&
    vowelRatio(value) < 0.22
  ) {
    return true;
  }
  return false;
}

function hasOpaqueUrlPayload(parsed: URL): boolean {
  for (const [key, value] of parsed.searchParams) {
    const lower = key.toLowerCase();
    if (
      !lower.startsWith('utm_') &&
      !NON_TOKEN_QUERY_PARAMS.has(lower) &&
      looksLikeOpaqueToken(value, 6)
    ) {
      return true;
    }
  }
  for (const segment of parsed.pathname.split('/')) {
    if (segment.length > 0 && looksLikeOpaqueToken(segment, 10)) {
      return true;
    }
  }
  if (parsed.hash.length > 1) {
    const fragment = parsed.hash.slice(1);
    if (looksLikeOpaqueToken(fragment, 12)) return true;
    if (fragment.includes('=')) {
      const qIndex = fragment.indexOf('?');
      const params = new URLSearchParams(
        qIndex >= 0 ? fragment.slice(qIndex + 1) : fragment,
      );
      for (const [key, value] of params) {
        const lower = key.toLowerCase();
        if (
          !lower.startsWith('utm_') &&
          !NON_TOKEN_QUERY_PARAMS.has(lower) &&
          looksLikeOpaqueToken(value, 6)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasAuthTokenQueryParam(parsed: URL): boolean {
  for (const [key, value] of parsed.searchParams) {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || NON_TOKEN_QUERY_PARAMS.has(lower)) {
      continue;
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) continue;
    if (looksLikeOpaqueToken(trimmed, 6)) return true;
    if (
      AUTH_QUERY_KEY.test(key) &&
      trimmed.length >= 6 &&
      !NON_TOKEN_QUERY_VALUES.test(trimmed) &&
      !/^https?:\/\//i.test(trimmed)
    ) {
      return true;
    }
  }
  return false;
}

function hasAuthUrlPathOrQuery(parsed: URL): boolean {
  for (const segment of parsed.pathname.split('/')) {
    if (segment.length === 0) continue;
    if (
      segment.includes(':') ||
      segment.includes('=') ||
      /%2f/i.test(segment)
    ) {
      continue;
    }
    if (AUTH_PATH_TOKEN.test(segment) || AUTH_PATH_PHRASE.test(segment)) {
      return true;
    }
    for (const token of segment.split(/[-_.]/)) {
      if (token.length > 0 && AUTH_PATH_TOKEN.test(token)) return true;
    }
  }
  if (hasAuthTokenQueryParam(parsed)) {
    for (const [key] of parsed.searchParams) {
      if (AUTH_QUERY_KEY.test(key)) return true;
    }
  }
  return false;
}

/**
 * Scores a candidate magic link:
 * 0 = reject, 1 = context-only (never returned), 2 = anchor label auth intent + opaque URL payload,
 * 3 = auth URL with token/query, 4 = auth URL + anchor label auth intent.
 */
function scoreAuthCandidate(
  rawUrl: string,
  anchorText: string,
  aroundText: string,
  allowUrlOnly = true,
): number {
  if (!isSafeMagicLink(rawUrl)) return 0;
  const parsed = new URL(rawUrl);
  if (isNoiseUrl(parsed)) return 0;

  if (
    anchorText.length > 0 &&
    (DESTRUCTIVE_TEXT.test(anchorText) || NON_AUTH_CTA_TEXT.test(anchorText))
  ) {
    return 0;
  }
  if (
    anchorText.length === 0 &&
    BARE_URL_SECURITY_ALERT_RE.test(aroundText) &&
    !STRONG_MAGIC_LINK_INTENT_RE.test(aroundText)
  ) {
    return 0;
  }

  let hasAuthUrl = false;
  if (hasAuthUrlPathOrQuery(parsed)) {
    if (hasOpaqueUrlPayload(parsed) || hasAuthTokenQueryParam(parsed)) {
      hasAuthUrl = true;
    }
  }
  const hasAnchorText = AUTH_TEXT.test(anchorText);
  const hasAroundIntent =
    AUTH_TEXT.test(aroundText) &&
    (STRONG_MAGIC_LINK_INTENT_RE.test(aroundText) ||
      !NEGATIVE_TRANSACTIONAL_INTENT_RE.test(aroundText));
  if (hasAuthUrl && hasAnchorText) return 4;
  if (hasAuthUrl && (allowUrlOnly || hasAroundIntent)) return 3;
  if (hasAnchorText && hasOpaqueUrlPayload(parsed)) return 2;
  if (AUTH_TEXT.test(aroundText)) return 1;
  return 0;
}

interface ParsedHtmlAnchor {
  href: string;
  text: string;
  around: string;
}

function stripHtmlCommentsLinear(input: string): string {
  const out: string[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    const start = input.indexOf('<!--', cursor);
    if (start === -1) {
      out.push(input.slice(cursor));
      break;
    }
    out.push(input.slice(cursor, start), ' ');
    const close = input.indexOf('-->', start + 4);
    if (close === -1) break;
    cursor = close + 3;
  }

  return out.join('');
}

function stripBlockTagLinear(
  input: string,
  tagName: 'style' | 'script',
): string {
  const lower = input.toLowerCase();
  const openToken = `<${tagName}`;
  const closePrefix = `</${tagName}`;
  const out: string[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) {
      out.push(input.slice(cursor));
      break;
    }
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
    out.push(input.slice(cursor, start), ' ');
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
  }

  return out.join('');
}

function findTagCloseQuoteAware(html: string, start: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

/**
 * Linear-time O(N) HTML anchor scanner that avoids ReDoS on unclosed `<a` tags,
 * strips `<style>`/`<script>` before slicing, handles `>` inside quoted attrs,
 * supports quoted and unquoted `href`, and preserves `<img alt>` labels.
 */
function scanHtmlAnchors(rawHtml: string): ParsedHtmlAnchor[] {
  const bounded = rawHtml.slice(0, MAX_RAW_HTML_CHARS);
  const cleaned = stripBlockTagLinear(
    stripBlockTagLinear(stripHtmlCommentsLinear(bounded), 'style'),
    'script',
  );
  const html = cleaned.slice(0, MAX_HTML_SCAN_CHARS);
  const lower = html.toLowerCase();
  const results: ParsedHtmlAnchor[] = [];
  let cursor = 0;

  while (cursor < html.length) {
    const open = lower.indexOf('<a', cursor);
    if (open === -1) break;
    const afterTag = lower[open + 2] ?? '';
    if (
      afterTag !== ' ' &&
      afterTag !== '\t' &&
      afterTag !== '\n' &&
      afterTag !== '\r' &&
      afterTag !== '>'
    ) {
      cursor = open + 2;
      continue;
    }
    const tagEnd = findTagCloseQuoteAware(html, open + 2);
    if (tagEnd === -1) break;
    const close = lower.indexOf('</a>', tagEnd + 1);
    const bodyEnd = close === -1 ? Math.min(html.length, tagEnd + 512) : close;
    const nextCursor = close === -1 ? tagEnd + 1 : close + 4;

    const attrs = html.slice(open + 2, tagEnd);
    const hrefMatch =
      /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+))/i.exec(attrs);
    const rawHref = (
      hrefMatch?.[1] ??
      hrefMatch?.[2] ??
      hrefMatch?.[3] ??
      ''
    ).trim();
    if (/^https:\/\//i.test(rawHref)) {
      const href = decodeBasicEntities(rawHref);
      const text = stripTagsWithAlt(html.slice(tagEnd + 1, bodyEnd));
      const around = stripTagsWithAlt(
        html.slice(
          Math.max(0, open - 100),
          Math.min(html.length, nextCursor + 100),
        ),
      );
      results.push({ href, text, around });
    }
    cursor = nextCursor;
  }

  return results;
}

export function extractMagicLink(text: string, html = ''): string | null {
  let bestHref: string | null = null;
  let bestScore = 0;

  const visibleHtml =
    html.length > 0
      ? stripTagsWithAlt(
          stripBlockTagLinear(
            stripBlockTagLinear(
              stripHtmlCommentsLinear(html.slice(0, MAX_RAW_HTML_CHARS)),
              'style',
            ),
            'script',
          ),
        )
      : '';
  const messageContext = `${text}\n${visibleHtml}`.trim();
  const hasMessageIntent = hasMessageAuthIntent(messageContext);

  if (html.length > 0) {
    for (const anchor of scanHtmlAnchors(html)) {
      const score = scoreAuthCandidate(
        anchor.href,
        anchor.text,
        anchor.around,
        hasMessageIntent,
      );
      if (score >= 2 && score > bestScore) {
        bestScore = score;
        bestHref = anchor.href;
        if (bestScore === 4) return bestHref;
      }
    }
  }

  const boundedText = text.slice(0, MAX_HTML_SCAN_CHARS);
  for (const match of boundedText.matchAll(BARE_URL_RE)) {
    const candidate = cleanTrailingPunctuation(match[0]);
    const idx = match.index;
    const beforeUrl = boundedText.slice(Math.max(0, idx - 100), idx);
    const afterUrl = boundedText.slice(
      idx + match[0].length,
      idx + match[0].length + 100,
    );
    const around = `${beforeUrl} ${afterUrl}`.replace(/\s+/g, ' ').trim();
    const score = scoreAuthCandidate(candidate, '', around, hasMessageIntent);
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestHref = candidate;
      if (bestScore >= 3) return bestHref;
    }
  }

  return bestHref;
}

export function extractMagicLinkFromAnchors(
  anchors: readonly MagicAnchorCandidate[],
  fallbackText = '',
  options: { fromDom?: boolean } = {},
): string | null {
  let bestHref: string | null = null;
  let bestScore = 0;
  const trimmedFallback = fallbackText.trim();
  const hasMessageIntent = hasMessageAuthIntent(trimmedFallback);
  for (const anchor of anchors) {
    const trimmed = anchor.href.trim();
    const href = options.fromDom ? trimmed : decodeBasicEntities(trimmed);
    const score = scoreAuthCandidate(
      href,
      anchor.text,
      anchor.around ?? '',
      hasMessageIntent,
    );
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestHref = href;
      if (bestScore === 4) return bestHref;
    }
  }
  if (bestHref && bestScore >= 3) return bestHref;
  if (fallbackText.length > 0) {
    const fromText = extractMagicLink(fallbackText);
    if (fromText) {
      // Only prefer fallbackText when it beats our best anchor score.
      const textScore = scoreAuthCandidate(fromText, '', '', hasMessageIntent);
      if (textScore > bestScore) return fromText;
    }
  }
  return bestHref;
}

function anchorTextFromDom(anchor: Element): string {
  const direct = (anchor.textContent || '').replace(/\s+/g, ' ').trim();
  if (direct.length > 0) return direct;
  const imgAlts: string[] = [];
  for (const img of anchor.querySelectorAll('img[alt]')) {
    const alt = (img.getAttribute('alt') ?? '').replace(/\s+/g, ' ').trim();
    if (alt.length > 0) imgAlts.push(alt);
  }
  if (imgAlts.length > 0) return imgAlts.join(' ');
  return (
    anchor.getAttribute('aria-label') ??
    anchor.getAttribute('title') ??
    ''
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function collectAnchorsAndTextFromNode(
  root: ParentNode,
  out: MagicAnchorCandidate[],
  textChunks: string[],
  depth = 0,
): void {
  if (depth > 2) return;
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = (anchor.getAttribute('href') ?? '').trim();
    if (!/^https:\/\//i.test(href)) continue;
    const text = anchorTextFromDom(anchor);
    const around = (anchor.parentElement?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
    out.push({ href, text, around });
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      const shadowText = (el.shadowRoot.textContent || '').trim();
      if (shadowText.length > 0) textChunks.push(shadowText);
      collectAnchorsAndTextFromNode(el.shadowRoot, out, textChunks, depth + 1);
    }
    if (el.tagName === 'IFRAME') {
      try {
        const frameDoc = (el as HTMLIFrameElement).contentDocument;
        if (frameDoc) {
          const docNode = frameDoc as {
            body?: { textContent?: string | null } | null;
            documentElement?: { textContent?: string | null } | null;
          };
          const frameText = (
            docNode.body?.textContent ??
            docNode.documentElement?.textContent ??
            ''
          ).trim();
          if (frameText.length > 0) textChunks.push(frameText);
          collectAnchorsAndTextFromNode(frameDoc, out, textChunks, depth + 1);
        }
      } catch {
        // Cross-origin iframes cannot be read directly.
      }
    }
  }
}

export function extractMagicLinkFromRoot(
  root: ParentNode,
  fallbackText = '',
): string | null {
  const anchors: MagicAnchorCandidate[] = [];
  const nestedText: string[] = [];
  collectAnchorsAndTextFromNode(root, anchors, nestedText);
  const rootText =
    fallbackText.length > 0
      ? fallbackText
      : ((root as { textContent?: string | null }).textContent ?? '');
  const combinedFallback = [rootText, ...nestedText]
    .filter((chunk) => chunk.length > 0)
    .join('\n');
  return extractMagicLinkFromAnchors(anchors, combinedFallback, {
    fromDom: true,
  });
}

function isControlVisible(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  if (typeof view.getComputedStyle === 'function') {
    const style = view.getComputedStyle(element);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse'
    ) {
      return false;
    }
  }
  const rects = Array.from(element.getClientRects());
  for (const rect of rects) {
    if (rect.width > 0 && rect.height > 0) return true;
  }
  return false;
}

function isControlDisabled(element: HTMLElement): boolean {
  if (element.getAttribute('aria-disabled') === 'true') return true;
  if (
    typeof element.hasAttribute === 'function' &&
    element.hasAttribute('disabled')
  ) {
    return true;
  }
  return Boolean((element as { disabled?: boolean }).disabled);
}

function controlLabel(element: HTMLElement): string {
  const value = (element as { value?: unknown }).value;
  const raw =
    (typeof element.innerText === 'string' && element.innerText.trim()) ||
    element.textContent ||
    (typeof value === 'string' ? value : '') ||
    (element.getAttribute('aria-label') ?? '');
  return raw.replace(/\s+/g, ' ').trim();
}

function isBlockingInput(element: HTMLElement): boolean {
  if (isControlDisabled(element) || !isControlVisible(element)) return false;
  const rawTag = (element as { tagName?: unknown }).tagName;
  const tag = typeof rawTag === 'string' ? rawTag.toUpperCase() : '';
  if (tag === 'SELECT' || tag === 'TEXTAREA') return true;
  const ce = (element.getAttribute('contenteditable') ?? '').toLowerCase();
  if (
    ce === 'true' ||
    ce === 'plaintext-only' ||
    (typeof element.hasAttribute === 'function' &&
      element.hasAttribute('contenteditable') &&
      ce !== 'false')
  ) {
    return true;
  }
  if (tag !== '' && tag !== 'INPUT') return false;
  const typeProp = (element as { type?: unknown }).type;
  const rawType = (
    typeof typeProp === 'string'
      ? typeProp
      : (element.getAttribute('type') ?? '')
  ).toLowerCase();
  return !NON_BLOCKING_INPUT_TYPES.has(rawType);
}

function inspectConfirmTree(
  root: ParentNode,
  out: HTMLElement[],
  state: { ambiguousCount: number },
): { blocked: boolean } {
  for (const input of root.querySelectorAll(
    'input, textarea, select, [contenteditable]',
  )) {
    if (
      typeof HTMLElement !== 'undefined' &&
      input instanceof HTMLElement &&
      isBlockingInput(input)
    ) {
      return { blocked: true };
    }
  }
  // Keep explicit password selector fallback for minimal non-DOM unit test stubs.
  for (const input of root.querySelectorAll('input[type="password"]')) {
    if (
      typeof HTMLElement !== 'undefined' &&
      input instanceof HTMLElement &&
      isControlVisible(input) &&
      !isControlDisabled(input)
    ) {
      return { blocked: true };
    }
  }
  const selector = 'button, input[type="submit"], a[role="button"]';
  for (const candidate of root.querySelectorAll(selector)) {
    if (
      typeof HTMLElement !== 'undefined' &&
      candidate instanceof HTMLElement
    ) {
      if (!isControlVisible(candidate) || isControlDisabled(candidate)) {
        continue;
      }
      const label = controlLabel(candidate);
      if (label.length === 0) continue;
      if (CONFIRM_LABEL_RE.test(label)) {
        out.push(candidate);
      } else if (AMBIGUOUS_CONFIRM_LABEL_RE.test(label)) {
        state.ambiguousCount += 1;
      }
    }
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      if (inspectConfirmTree(el.shadowRoot, out, state).blocked) {
        return { blocked: true };
      }
    }
  }
  return { blocked: false };
}

export function findMagicConfirmButton(doc: Document): HTMLElement | null {
  if (typeof HTMLInputElement !== 'undefined' && hasOtpField(doc)) {
    return null;
  }
  const matches: HTMLElement[] = [];
  const state = { ambiguousCount: 0 };
  if (inspectConfirmTree(doc, matches, state).blocked) {
    return null;
  }
  if (matches.length !== 1 || state.ambiguousCount > 0) {
    return null;
  }
  return matches[0] ?? null;
}

export function submitMagicLinkPage(doc: Document): {
  clicked: boolean;
  label: string;
} {
  const button = findMagicConfirmButton(doc);
  if (!button) return { clicked: false, label: '' };
  const label = controlLabel(button);
  button.click();
  return { clicked: true, label };
}

const MAGIC_WAIT_SENT_RE =
  /\b(?:(?:we(?:'ve|\s+have)?|just)\s+(?:sent|emailed)\s+(?:you\s+)?(?:an?\s+email\s+with\s+)?(?:a|the)\s+(?:[\w-]+\s+){0,3}link|(?:sign[-\s]?in|log[-\s]?in|login|magic|verification|confirmation|temporary|one[-\s]?time)\s+link\s+(?:was\s+|has\s+been\s+)?sent\b|sent\s+(?:you\s+)?a\s+(?:[\w-]+\s+){0,3}link\s+to\b)/i;

const MAGIC_WAIT_CLICK_RE =
  /\b(?:click|open|follow|tap)\s+(?:the|that|it)\b[^.!?\n]{0,80}\b(?:email|inbox|sign\s*in|log\s*in|login|continue|verify)\b/i;

const MAGIC_WAIT_INBOX_RE = /\bcheck\s+your\s+(?:email|inbox)\b/i;

const MAGIC_WAIT_LINK_CUE_RE =
  /\b(?:magic\s+link|(?:sign[-\s]?in|log[-\s]?in|login|verification|confirmation|one[-\s]?time)\s+link|link\s+(?:we\s+sent|sent\s+to|in\s+your\s+(?:email|inbox)|to\s+(?:sign\s*in|log\s*in|login|continue|verify)))\b/i;

export function isMagicLinkWaitText(text: string): boolean {
  const normalized = text
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (normalized.length < 12 || normalized.length > 2_400) return false;
  if (MAGIC_WAIT_SENT_RE.test(normalized)) {
    return /\b(?:email|inbox|sign[-\s]?in|log[-\s]?in|login|magic|verify|verification|click|open|continue)\b/i.test(
      normalized,
    );
  }
  if (MAGIC_WAIT_CLICK_RE.test(normalized) && /\blink\b/i.test(normalized)) {
    return true;
  }
  if (
    MAGIC_WAIT_INBOX_RE.test(normalized) &&
    MAGIC_WAIT_LINK_CUE_RE.test(normalized)
  ) {
    return true;
  }
  return false;
}

const MAGIC_WAIT_PRIMARY_SELECTOR =
  'h1, h2, h3, h4, [role="heading"], [role="status"], [role="alert"], [role="dialog"], dialog, p';
const MAGIC_WAIT_FALLBACK_SELECTOR = 'div, span';

function hasVisiblePasswordInTree(root: ParentNode, depth = 0): boolean {
  if (depth > 3) return false;
  for (const input of root.querySelectorAll('input[type="password"]')) {
    if (
      typeof HTMLElement !== 'undefined' &&
      input instanceof HTMLElement &&
      isControlVisible(input) &&
      !isControlDisabled(input)
    ) {
      return true;
    }
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot && hasVisiblePasswordInTree(el.shadowRoot, depth + 1)) {
      return true;
    }
  }
  return false;
}

function findWaitPromptAnchorInRoot(
  root: ParentNode,
  depth = 0,
): HTMLElement | null {
  if (depth > 3) return null;

  const inspectNodes = (
    nodes: Iterable<Element>,
    leafOnly: boolean,
  ): HTMLElement | null => {
    const entries: { text: string; node: Element }[] = [];
    let inspected = 0;
    for (const node of nodes) {
      if (inspected >= 200) break;
      if (leafOnly) {
        const childCount = (node as { children?: { length?: number } }).children
          ?.length;
        if (typeof childCount === 'number' && childCount > 0) continue;
      }
      inspected += 1;
      if (
        typeof HTMLElement !== 'undefined' &&
        node instanceof HTMLElement &&
        !isControlVisible(node)
      ) {
        continue;
      }
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length === 0 || text.length > 500) continue;
      if (isMagicLinkWaitText(text)) {
        return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement
          ? node
          : null;
      }
      entries.push({ text, node });
      // Check sliding window of recent chunks so portals appended late in body match.
      if (entries.length >= 2) {
        const recentEntries = entries.slice(-4);
        const recent = recentEntries.map((e) => e.text).join(' ');
        if (recent.length <= 2_000 && isMagicLinkWaitText(recent)) {
          const anchor = recentEntries[recentEntries.length - 1]?.node;
          return typeof HTMLElement !== 'undefined' &&
            anchor instanceof HTMLElement
            ? anchor
            : null;
        }
      }
    }
    if (entries.length > 0) {
      const joined = entries
        .map((e) => e.text)
        .join(' ')
        .slice(0, 2_000);
      if (isMagicLinkWaitText(joined)) {
        const anchor = entries[entries.length - 1]?.node;
        return typeof HTMLElement !== 'undefined' &&
          anchor instanceof HTMLElement
          ? anchor
          : null;
      }
    }
    return null;
  };

  const primary = inspectNodes(
    root.querySelectorAll(MAGIC_WAIT_PRIMARY_SELECTOR),
    false,
  );
  if (primary) return primary;

  const fallback = inspectNodes(
    root.querySelectorAll(MAGIC_WAIT_FALLBACK_SELECTOR),
    true,
  );
  if (fallback) return fallback;

  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      const nested = findWaitPromptAnchorInRoot(el.shadowRoot, depth + 1);
      if (nested) return nested;
    }
  }
  return null;
}

/**
 * Returns the DOM element displaying a post-submit "check your email — we sent
 * a sign-in link" screen, or `null` when no wait prompt is visible or a
 * password field is present.
 */
export function findMagicLinkWaitAnchor(doc: Document): HTMLElement | null {
  if (hasVisiblePasswordInTree(doc)) return null;
  return findWaitPromptAnchorInRoot(doc);
}

/**
 * Detects post-submit "check your email — we sent a sign-in link" screens so
 * the extension can burst-poll email/watcher tabs even when no OTP input exists.
 */
export function hasMagicLinkWaitPrompt(doc: Document): boolean {
  return findMagicLinkWaitAnchor(doc) !== null;
}
