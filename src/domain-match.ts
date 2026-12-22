export interface DomainMatchResult {
  status: 'match' | 'neutral' | 'mismatch';
  brand: string | null;
}

interface BrandGroup {
  brand: string;
  domains: readonly string[];
  /** Additional sender/display labels that map to this brand group. */
  labels?: readonly string[];
}

const BRAND_GROUPS: readonly BrandGroup[] = [
  { brand: 'github', domains: ['github.com'] },
  {
    brand: 'google',
    domains: [
      'google.com',
      'youtube.com',
      'gmail.com',
      'withgoogle.com',
      'googleapis.com',
      'google.co.uk',
      'google.ca',
      'google.de',
      'google.fr',
      'google.co.jp',
      'google.com.au',
      'google.co.in',
      'google.com.br',
      'google.es',
      'google.it',
      'google.nl',
      'google.pl',
      'google.ch',
      'google.se',
      'google.be',
      'google.at',
      'google.ie',
      'google.co.nz',
      'google.com.mx',
      'google.com.sg',
      'google.com.hk',
      'google.com.tw',
      'google.co.kr',
    ],
    labels: ['google', 'youtube', 'gmail'],
  },
  { brand: 'slack', domains: ['slack.com'] },
  { brand: 'notion', domains: ['notion.so', 'notion.com'] },
  { brand: 'linear', domains: ['linear.app'] },
  { brand: 'stripe', domains: ['stripe.com'] },
  { brand: 'discord', domains: ['discord.com', 'discordapp.com'] },
  { brand: 'coinbase', domains: ['coinbase.com'] },
  { brand: 'revolut', domains: ['revolut.com'] },
  {
    brand: 'paypal',
    domains: ['paypal.com', 'venmo.com', 'paypal.me'],
    labels: ['paypal'],
  },
  {
    brand: 'venmo',
    domains: ['venmo.com', 'paypal.com'],
    labels: ['venmo'],
  },
  {
    brand: 'amazon',
    domains: [
      'amazon.com',
      'amazon.co.uk',
      'amazon.de',
      'amazon.fr',
      'amazon.ca',
      'amazon.co.jp',
      'amazon.in',
      'amazon.es',
      'amazon.it',
      'amazon.nl',
      'amazon.se',
      'amazon.pl',
      'amazon.sg',
      'amazon.ae',
      'amazon.sa',
      'amazon.eg',
      'amazon.com.au',
      'amazon.com.br',
      'amazon.com.mx',
      'amazon.com.tr',
      'amazon.com.be',
      'amazon.com.sa',
      'amazonaws.com',
      'awsapps.com',
    ],
    labels: ['amazon', 'aws'],
  },
  {
    brand: 'apple',
    domains: ['apple.com', 'icloud.com'],
    labels: ['apple', 'icloud'],
  },
  {
    brand: 'microsoft',
    domains: [
      'microsoft.com',
      'microsoftonline.com',
      'microsoftonline.us',
      'msauth.net',
      'msftauth.net',
      'live.com',
      'office.com',
      'office365.com',
      'office365.us',
      'outlook.com',
      'azure.com',
      'cloud.microsoft',
    ],
    labels: [
      'microsoft',
      'microsoftonline',
      'msauth',
      'msftauth',
      'office',
      'office365',
      'outlook',
      'azure',
      'live',
    ],
  },
  { brand: 'dropbox', domains: ['dropbox.com'] },
  { brand: 'figma', domains: ['figma.com'] },
  { brand: 'vercel', domains: ['vercel.com'] },
  { brand: 'cloudflare', domains: ['cloudflare.com'] },
  {
    brand: 'openai',
    domains: ['openai.com', 'chatgpt.com'],
    labels: ['openai', 'chatgpt'],
  },
  {
    brand: 'anthropic',
    domains: ['anthropic.com', 'claude.ai'],
    labels: ['anthropic', 'claude'],
  },
  { brand: 'gitlab', domains: ['gitlab.com'] },
  {
    brand: 'bitbucket',
    domains: ['bitbucket.org', 'atlassian.com', 'atlassian.net'],
    labels: ['bitbucket', 'atlassian'],
  },
  { brand: 'shopify', domains: ['shopify.com'] },
  {
    brand: 'steam',
    domains: ['steampowered.com', 'steamcommunity.com', 'steamgames.com'],
  },
  { brand: 'reddit', domains: ['reddit.com'] },
  { brand: 'linkedin', domains: ['linkedin.com'] },
  { brand: 'netflix', domains: ['netflix.com'] },
  { brand: 'uber', domains: ['uber.com'] },
  {
    brand: 'airbnb',
    domains: [
      'airbnb.com',
      'airbnb.co.uk',
      'airbnb.ca',
      'airbnb.de',
      'airbnb.fr',
      'airbnb.com.au',
      'airbnb.co.jp',
      'airbnb.es',
      'airbnb.it',
    ],
  },
  {
    brand: 'chase',
    domains: ['chase.com', 'jpmorganchase.com', 'jpmorgan.com'],
  },
  {
    brand: 'amex',
    domains: ['americanexpress.com', 'amex.com'],
    labels: ['amex', 'americanexpress'],
  },
  { brand: 'mercury', domains: ['mercury.com'] },
  { brand: 'brex', domains: ['brex.com'] },
  {
    brand: 'wise',
    domains: ['wise.com', 'transferwise.com'],
    labels: ['wise', 'transferwise'],
  },
  { brand: 'fastmail', domains: ['fastmail.com', 'fastmail.fm'] },
  {
    brand: 'proton',
    domains: ['proton.me', 'protonmail.com', 'proton.ch', 'protonmail.ch'],
    labels: ['proton', 'protonmail'],
  },
  {
    brand: 'x',
    domains: ['x.com', 'twitter.com'],
    labels: ['twitter'],
  },
] as const;

// Brands whose names are also common English words or payment/store terms and
// should only trigger preview fallback when framed in explicit auth context.
const AMBIGUOUS_PREVIEW_BRANDS = new Set([
  'wise',
  'chase',
  'linear',
  'notion',
  'slack',
  'mercury',
  'steam',
  'apple',
  'discord',
  'stripe',
  'proton',
  'live',
  'office',
  'claude',
  'x',
]);

// Payment / app-store phrases in SMS/email previews that mention Apple/Google
// even when the authenticating service is an unrelated bank or merchant.
const PREVIEW_PAYMENT_STORE_PHRASES =
  /\b(?:apple\s+(?:pay|wallet|store)|google\s+(?:pay|play|wallet)|samsung\s+pay|amazon\s+pay)\b/gi;

// Multi-part public suffixes AND multi-tenant static/app hosting suffixes so
// eTLD+1 extraction isolates tenant subdomains (e.g. evil-phish.github.io ->
// evil-phish.github.io, auth.barclays.co.uk -> barclays.co.uk).
const MULTI_PART_SUFFIXES = new Set([
  // Multi-tenant hosting platforms (must never collapse to parent brand)
  'github.io',
  'vercel.app',
  'notion.site',
  'gitlab.io',
  'bitbucket.io',
  'pages.dev',
  'firebaseapp.com',
  'herokuapp.com',
  'workers.dev',
  'netlify.app',
  'web.app',
  'fly.dev',
  'onrender.com',
  'azurewebsites.net',
  // Multi-part country-code public suffixes
  'co.uk',
  'org.uk',
  'gov.uk',
  'ac.uk',
  'me.uk',
  'net.uk',
  'nhs.uk',
  'mod.uk',
  'police.uk',
  'gc.ca',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'gov.au',
  'co.jp',
  'ne.jp',
  'or.jp',
  'go.jp',
  'ac.jp',
  'co.nz',
  'net.nz',
  'org.nz',
  'govt.nz',
  'com.br',
  'net.br',
  'org.br',
  'gov.br',
  'com.mx',
  'org.mx',
  'gob.mx',
  'co.in',
  'net.in',
  'org.in',
  'gov.in',
  'ac.in',
  'edu.in',
  'co.kr',
  'or.kr',
  'go.kr',
  'com.sg',
  'org.sg',
  'gov.sg',
  'edu.sg',
  'com.hk',
  'org.hk',
  'gov.hk',
  'edu.hk',
  'com.tw',
  'org.tw',
  'gov.tw',
  'edu.tw',
  'co.za',
  'org.za',
  'gov.za',
  'ac.za',
  'co.il',
  'org.il',
  'gov.il',
  'ac.il',
  'co.id',
  'or.id',
  'ac.id',
  'go.id',
  'com.ar',
  'com.tr',
  'org.tr',
  'gov.tr',
  'edu.tr',
  'com.cn',
  'org.cn',
  'net.cn',
  'gov.cn',
  'edu.cn',
  'gouv.fr',
  'asso.fr',
  'com.sa',
  'com.my',
  'com.ph',
  'com.co',
  'com.pl',
  'co.th',
  'com.ua',
  'com.vn',
  'com.pk',
  'com.ng',
  'com.eg',
  'com.pe',
  'com.uy',
  'co.ke',
  'com.bd',
  'com.qa',
  'com.kw',
  'com.bh',
  'com.om',
]);

const GENERIC_EMAIL_DOMAINS = new Set([
  'gmail',
  'googlemail',
  'outlook',
  'hotmail',
  'live',
  'fastmail',
  'proton',
  'protonmail',
  'yahoo',
  'icloud',
  'me',
  'sendgrid',
  'mailgun',
  'amazonses',
  'postmarkapp',
  'postmark',
  'sparkpostmail',
  'mandrillapp',
]);

// Generic infra / TLD-like short domain labels that should not be treated as
// brand identities when derived from short (<4 char) email domains.
const SHORT_DOMAIN_STOPLIST = new Set([
  'com',
  'net',
  'org',
  'gov',
  'edu',
  'mil',
  'int',
  'app',
  'web',
  'dev',
  'api',
  'cdn',
  'dns',
  'vpn',
  'vps',
  'isp',
  'sms',
  'otp',
  'sso',
  'msg',
  'box',
  'hub',
  'lab',
  'inc',
  'llc',
  'ltd',
  'plc',
  'xyz',
  'top',
  'pro',
  'biz',
  'io',
  'co',
  'me',
  'ai',
  'gg',
  'tv',
  'to',
  'cc',
  'pm',
  'us',
  'uk',
  'de',
  'fr',
  'jp',
  'au',
  'ca',
  'eu',
  'my',
  'id',
  'in',
  'kr',
  'cn',
  'sg',
  'hk',
  'tw',
  'nz',
  'za',
  'br',
  'mx',
  'ar',
  'tr',
  'il',
  'sa',
  'ph',
  'th',
  'pl',
  'es',
  'it',
  'nl',
  'ch',
  'se',
  'no',
  'dk',
  'fi',
  'be',
  'at',
  'ie',
]);

// Single-tenant SSO IdP suffixes where `<brand>.<idp>` or `<brand>.<region>.auth0.com`
// legitimately hosts a brand's authentication page.
const SINGLE_TENANT_IDP_SUFFIXES = new Set([
  'okta.com',
  'oktapreview.com',
  'okta-emea.com',
  'onelogin.com',
  'b2clogin.com',
]);
const AUTH0_REGIONS = new Set(['us', 'eu', 'au', 'jp', 'uk', 'ca']);

interface ParsedDomain {
  /** Full eTLD+1 registrable domain, e.g. `barclays.co.uk` or `github.com`. */
  domain: string;
  /** Left-most registrable label, e.g. `barclays` or `github`. */
  label: string;
  /** Public suffix / TLD, e.g. `co.uk` or `com`. */
  suffix: string;
}

const BRAND_BY_NAME = new Map<string, BrandGroup>();
const BRAND_BY_DOMAIN = new Map<string, BrandGroup>();
const BRAND_PATTERNS: { brand: string; pattern: RegExp; ambiguous: boolean }[] =
  [];

export function parseDomain(host: string): ParsedDomain | null {
  const clean = host.trim().toLowerCase().replace(/\.$/, '');
  if (clean.length === 0 || isIpLiteral(clean)) return null;
  const labels = clean.split('.').filter((part) => part.length > 0);
  if (labels.length === 0) return null;
  if (labels.length === 1) {
    const only = labels[0] ?? '';
    return only.length > 0 ? { domain: only, label: only, suffix: '' } : null;
  }
  if (labels.length >= 3) {
    const lastTwo = `${labels[labels.length - 2] ?? ''}.${labels[labels.length - 1] ?? ''}`;
    if (MULTI_PART_SUFFIXES.has(lastTwo)) {
      const reg = labels[labels.length - 3] ?? '';
      return reg.length > 0
        ? { domain: `${reg}.${lastTwo}`, label: reg, suffix: lastTwo }
        : null;
    }
  }
  const suffix = labels[labels.length - 1] ?? '';
  const reg = labels[labels.length - 2] ?? '';
  return reg.length > 0 && suffix.length > 0
    ? { domain: `${reg}.${suffix}`, label: reg, suffix }
    : null;
}

for (const group of BRAND_GROUPS) {
  BRAND_BY_NAME.set(group.brand, group);
  for (const domain of group.domains) {
    if (!BRAND_BY_DOMAIN.has(domain)) {
      BRAND_BY_DOMAIN.set(domain, group);
    }
  }
  const tokens = new Set<string>([group.brand, ...(group.labels ?? [])]);
  for (const token of tokens) {
    if (!BRAND_BY_NAME.has(token)) {
      BRAND_BY_NAME.set(token, group);
    }
    // Never add single-character brand tokens (like "x") to free-text patterns.
    if (token.length >= 2) {
      BRAND_PATTERNS.push({
        brand: group.brand,
        pattern: new RegExp(`\\b${token}\\b`, 'i'),
        ambiguous:
          AMBIGUOUS_PREVIEW_BRANDS.has(token) ||
          AMBIGUOUS_PREVIEW_BRANDS.has(group.brand),
      });
    }
  }
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  const c = Number(match[3]);
  const d = Number(match[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return null;
  return [a, b, c, d];
}

function isLocalIpv4(octets: [number, number, number, number]): boolean {
  const [a, b] = octets;
  if (a === 127) return true; // Loopback 127.0.0.0/8
  if (a === 10) return true; // RFC 1918 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918 172.16.0.0/12
  if (a === 192 && b === 168) return true; // RFC 1918 192.168.0.0/16
  if (a === 169 && b === 254) return true; // Link-local 169.254.0.0/16
  return false;
}

function stripIpv6Brackets(host: string): string | null {
  const raw =
    host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (!raw.includes(':')) return null;
  const withoutZone = raw.split('%')[0] ?? '';
  if (!/^[0-9a-f:.]+$/i.test(withoutZone)) return null;
  return withoutZone.toLowerCase();
}

function expandIpv6(raw: string): number[] | null {
  let working = raw;
  const lastColon = working.lastIndexOf(':');
  let embeddedV4: [number, number] | null = null;
  if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
    const v4 = parseIpv4(working.slice(lastColon + 1));
    if (!v4) return null;
    embeddedV4 = [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]];
    working = working.slice(0, lastColon);
  }
  const halves = working.split('::');
  if (halves.length > 2) return null;
  const left = (halves[0] ?? '').split(':').filter((p) => p.length > 0);
  const right =
    halves.length === 2
      ? (halves[1] ?? '').split(':').filter((p) => p.length > 0)
      : [];
  const targetGroups = embeddedV4 ? 6 : 8;
  const parsePart = (part: string): number | null => {
    if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
    return Number.parseInt(part, 16);
  };
  const leftNums: number[] = [];
  for (const part of left) {
    const num = parsePart(part);
    if (num === null) return null;
    leftNums.push(num);
  }
  const rightNums: number[] = [];
  for (const part of right) {
    const num = parsePart(part);
    if (num === null) return null;
    rightNums.push(num);
  }
  let groups: number[];
  if (halves.length === 1) {
    if (leftNums.length !== targetGroups) return null;
    groups = leftNums;
  } else {
    const missing = targetGroups - leftNums.length - rightNums.length;
    if (missing < 1) return null;
    groups = [...leftNums, ...Array<number>(missing).fill(0), ...rightNums];
  }
  if (embeddedV4) {
    groups.push(embeddedV4[0], embeddedV4[1]);
  }
  return groups.length === 8 ? groups : null;
}

function isLocalIpv6(raw: string): boolean {
  const groups = expandIpv6(raw);
  if (!groups) return false;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] =
    groups;
  // Loopback ::1
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0 &&
    g6 === 0 &&
    g7 === 1
  ) {
    return true;
  }
  // IPv4-mapped ::ffff:a.b.c.d
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0xffff
  ) {
    return isLocalIpv4([g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff]);
  }
  // ULA fc00::/7
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((g0 & 0xffc0) === 0xfe80) return true;
  return false;
}

export function isIpLiteral(host: string): boolean {
  if (parseIpv4(host) !== null) return true;
  const v6 = stripIpv6Brackets(host);
  return v6 !== null && expandIpv6(v6) !== null;
}

export function isLocalOrIpHost(host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/\.$/, '');
  if (
    clean.length === 0 ||
    clean === 'localhost' ||
    clean.endsWith('.localhost')
  ) {
    return true;
  }
  const v4 = parseIpv4(clean);
  if (v4 !== null) return isLocalIpv4(v4);
  const v6 = stripIpv6Brackets(clean);
  if (v6 !== null) return isLocalIpv6(v6);
  return false;
}

function extractSenderEmailHost(senderLower: string): string | null {
  // Prefer the LAST angle-bracketed email address (`Display <real@domain>`) so
  // a spoofed email in the display name (`support@evil.com <noreply@bank.co.uk>`)
  // cannot hijack domain extraction.
  let lastAngle: string | null = null;
  for (const match of senderLower.matchAll(/<[^<>\s@]+@([a-z0-9.-]+)>/g)) {
    if (match[1]) lastAngle = match[1];
  }
  if (lastAngle) return lastAngle;
  let lastBare: string | null = null;
  for (const match of senderLower.matchAll(/[^\s<>@]+@([a-z0-9.-]+)/g)) {
    if (match[1]) lastBare = match[1];
  }
  return lastBare;
}

interface SenderIdentity {
  brand: string;
  group: BrandGroup | null;
  /** Exact eTLD+1 from the sender's email header when not a known brand group. */
  exactDomain: string | null;
}

function matchesAmbiguousPreviewBrand(
  previewClean: string,
  tokenPattern: RegExp,
): boolean {
  const source = tokenPattern.source;
  // Leading brand prefix: "Wise: 123456..." or "Chase - your code"
  if (
    new RegExp(`^\\s*${source}\\s*[:\\-\u2013\u2014]`, 'i').test(previewClean)
  ) {
    return true;
  }
  // Framed in auth context: "Your Chase code", "Sign in to Linear", "Apple ID verification"
  const afterAuth = new RegExp(
    `(?:your|for|from|sign[-\\s]?in\\s+to|log[-\\s]?in\\s+to|login\\s+to|welcome\\s+to)\\s+${source}\\b`,
    'i',
  );
  const beforeAuth = new RegExp(
    `${source}\\s+(?:verification|security|login|sign[-\\s]?in|confirmation|one[-\\s]?time|access|auth(?:entication)?|2fa|mfa|otp|passcode|pin|code|account|id|bank|workspace|app)\\b`,
    'i',
  );
  return afterAuth.test(previewClean) || beforeAuth.test(previewClean);
}

function detectIdentity(
  sender: string,
  preview: string,
): SenderIdentity | null {
  const senderLower = sender.toLowerCase();
  const previewLower = preview.toLowerCase();

  const emailHost = extractSenderEmailHost(senderLower);
  const senderWithoutEmail = senderLower
    .replace(/<[^<>]*@[^<>]*>/g, ' ')
    .replace(/\S+@\S+/g, ' ')
    .replace(/[<>]/g, ' ');

  for (const { brand, pattern, ambiguous } of BRAND_PATTERNS) {
    if (!ambiguous && pattern.test(senderWithoutEmail)) {
      const group = BRAND_BY_NAME.get(brand) ?? null;
      return { brand, group, exactDomain: null };
    }
  }

  if (emailHost) {
    const parsed = parseDomain(emailHost);
    if (parsed) {
      const knownByDomain = BRAND_BY_DOMAIN.get(parsed.domain);
      if (knownByDomain && !GENERIC_EMAIL_DOMAINS.has(parsed.label)) {
        return {
          brand: knownByDomain.brand,
          group: knownByDomain,
          exactDomain: parsed.domain,
        };
      }
      if (
        !GENERIC_EMAIL_DOMAINS.has(parsed.label) &&
        !SHORT_DOMAIN_STOPLIST.has(parsed.label) &&
        parsed.suffix.length > 0
      ) {
        return {
          brand: parsed.label,
          group: null,
          exactDomain: parsed.domain,
        };
      }
    }
  }

  for (const { brand, pattern, ambiguous } of BRAND_PATTERNS) {
    if (ambiguous && pattern.test(senderWithoutEmail)) {
      const group = BRAND_BY_NAME.get(brand) ?? null;
      return { brand, group, exactDomain: null };
    }
  }

  const previewClean = previewLower.replace(PREVIEW_PAYMENT_STORE_PHRASES, ' ');
  for (const { brand, pattern, ambiguous } of BRAND_PATTERNS) {
    if (!pattern.test(previewClean)) continue;
    if (ambiguous && !matchesAmbiguousPreviewBrand(previewClean, pattern)) {
      continue;
    }
    const group = BRAND_BY_NAME.get(brand) ?? null;
    return { brand, group, exactDomain: null };
  }

  return null;
}

function extractSsoTenant(normalizedHost: string): string | null {
  const labels = normalizedHost.split('.').filter((part) => part.length > 0);
  if (labels.length === 3) {
    const suffix = `${labels[1] ?? ''}.${labels[2] ?? ''}`;
    if (SINGLE_TENANT_IDP_SUFFIXES.has(suffix) || suffix === 'auth0.com') {
      return labels[0] ?? null;
    }
  }
  if (labels.length === 4) {
    const region = labels[1] ?? '';
    const suffix = `${labels[2] ?? ''}.${labels[3] ?? ''}`;
    if (suffix === 'auth0.com' && AUTH0_REGIONS.has(region)) {
      return labels[0] ?? null;
    }
  }
  return null;
}

function candidateLabelsForIdentity(identity: SenderIdentity): Set<string> {
  const labels = new Set<string>([identity.brand]);
  if (identity.group) {
    for (const domain of identity.group.domains) {
      const parsed = parseDomain(domain);
      if (parsed) labels.add(parsed.label);
    }
    for (const label of identity.group.labels ?? []) {
      labels.add(label);
    }
  }
  return labels;
}

export function matchSenderToHost(
  sender: string,
  preview: string,
  pageHost: string,
): DomainMatchResult {
  const normalizedHost = pageHost.trim().toLowerCase().replace(/\.$/, '');
  const identity = detectIdentity(sender, preview);
  const brand = identity?.brand ?? null;

  if (isLocalOrIpHost(normalizedHost)) {
    return { status: 'neutral', brand };
  }
  if (!identity) {
    return { status: 'neutral', brand: null };
  }

  const pageParsed = parseDomain(normalizedHost);
  if (!pageParsed) {
    // Public IP literals or malformed hosts must fail closed against known brands.
    return { status: 'mismatch', brand };
  }

  // 1. Exact eTLD+1 match against sender's email domain (e.g. barclays.co.uk ->
  //    online.barclays.co.uk, acme.test -> auth.acme.test, ibm.com -> login.ibm.com).
  if (identity.exactDomain && pageParsed.domain === identity.exactDomain) {
    return { status: 'match', brand };
  }

  // 2. Canonical brand domain group match (full eTLD+1, never TLD-stripped so
  //    github.ru / paypal.xyz / evil.github.io all fail closed as mismatch).
  if (identity.group) {
    if (identity.group.domains.includes(pageParsed.domain)) {
      return { status: 'match', brand };
    }
    // RFC 2606 `.test` reserved TLD support for hermetic local testing when
    // sender had no conflicting non-`.test` email domain.
    if (
      pageParsed.suffix === 'test' &&
      (!identity.exactDomain || identity.exactDomain.endsWith('.test'))
    ) {
      const groupLabels = candidateLabelsForIdentity(identity);
      if (groupLabels.has(pageParsed.label)) {
        return { status: 'match', brand };
      }
    }
  }

  // 3. Corporate SSO IdP tenant subdomains (`<brand>.okta.com`, `<brand>.*.auth0.com`, etc.).
  const ssoTenant = extractSsoTenant(normalizedHost);
  if (ssoTenant) {
    const validLabels = candidateLabelsForIdentity(identity);
    if (validLabels.has(ssoTenant)) {
      return { status: 'match', brand };
    }
  }

  return { status: 'mismatch', brand };
}
