export interface DomainMatchResult {
  status: 'match' | 'neutral' | 'mismatch';
  brand: string | null;
}

const KNOWN_BRANDS = [
  'github',
  'google',
  'slack',
  'notion',
  'linear',
  'stripe',
  'discord',
  'coinbase',
  'revolut',
  'paypal',
  'venmo',
  'amazon',
  'apple',
  'microsoft',
  'dropbox',
  'figma',
  'vercel',
  'cloudflare',
  'openai',
  'anthropic',
  'gitlab',
  'bitbucket',
  'shopify',
  'steam',
  'reddit',
  'linkedin',
  'netflix',
  'uber',
  'airbnb',
  'chase',
  'amex',
  'mercury',
  'brex',
  'wise',
  'fastmail',
  'proton',
] as const;

const KNOWN_BRAND_PATTERNS = KNOWN_BRANDS.map((brand) => ({
  brand,
  pattern: new RegExp(`\\b${brand}\\b`, 'i'),
}));

const BRAND_HOST_ALIASES: Readonly<Record<string, readonly string[]>> = {
  google: ['google', 'youtube', 'gmail', 'withgoogle', 'googleapis'],
  microsoft: ['microsoft', 'live', 'office', 'office365', 'outlook', 'azure'],
  apple: ['apple', 'icloud'],
  amazon: ['amazon', 'aws'],
  amex: ['americanexpress', 'amex'],
  proton: ['proton', 'protonmail'],
  openai: ['openai', 'chatgpt'],
  anthropic: ['anthropic', 'claude'],
  paypal: ['paypal', 'venmo'],
  venmo: ['venmo', 'paypal'],
  revolut: ['revolut'],
};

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

// Common multi-part public suffixes so eTLD+1 extraction picks the registrable
// brand label (e.g. barclays.co.uk -> barclays, impots.gouv.fr -> impots).
const MULTI_PART_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'gov.uk',
  'ac.uk',
  'me.uk',
  'net.uk',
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
  'co.kr',
  'or.kr',
  'go.kr',
  'com.sg',
  'com.hk',
  'com.tw',
  'co.za',
  'co.il',
  'co.id',
  'com.ar',
  'com.tr',
  'com.cn',
  'gouv.fr',
  'asso.fr',
]);

function isLocalOrIpHost(host: string): boolean {
  if (
    host.length === 0 ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    host === '[::1]'
  ) {
    return true;
  }
  if (host.startsWith('[') && host.endsWith(']')) {
    return /^[0-9a-f:]+$/i.test(host.slice(1, -1));
  }
  if (host.includes(':')) {
    return /^[0-9a-f:]+$/i.test(host);
  }
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
}

/**
 * Returns the registrable domain label (eTLD+1 left-most label) for a hostname.
 * Example: `login.github.evil.com` -> `evil`, `auth.barclays.co.uk` -> `barclays`.
 */
function registrableLabel(host: string): string | null {
  const labels = host
    .toLowerCase()
    .replace(/\.$/, '')
    .split('.')
    .filter((part) => part.length > 0);
  if (labels.length === 0) return null;
  if (labels.length === 1) return labels[0] ?? null;
  if (labels.length >= 3) {
    const lastTwo = `${labels[labels.length - 2] ?? ''}.${labels[labels.length - 1] ?? ''}`;
    if (MULTI_PART_SUFFIXES.has(lastTwo)) {
      return labels[labels.length - 3] ?? null;
    }
  }
  return labels[labels.length - 2] ?? null;
}

function detectBrand(sender: string, preview: string): string | null {
  const senderLower = sender.toLowerCase();
  const previewLower = preview.toLowerCase();

  // Check explicit sender display name (stripping any embedded email address
  // first so generic email providers like me@fastmail.com or noreply@gmail.com
  // don't hijack brand detection before checking the message preview).
  const emailMatch = /@([a-z0-9.-]+)/i.exec(senderLower);
  const senderWithoutEmail = senderLower
    .replace(/\S+@\S+/g, ' ')
    .replace(/[<>]/g, ' ');

  for (const { brand, pattern } of KNOWN_BRAND_PATTERNS) {
    if (pattern.test(senderWithoutEmail)) return brand;
  }

  if (emailMatch?.[1]) {
    const base = registrableLabel(emailMatch[1]);
    if (base && !GENERIC_EMAIL_DOMAINS.has(base)) {
      if (KNOWN_BRANDS.some((brand) => brand === base)) return base;
      if (base.length >= 4) return base;
    }
  }

  for (const { brand, pattern } of KNOWN_BRAND_PATTERNS) {
    if (pattern.test(previewLower)) return brand;
  }

  return null;
}

export function matchSenderToHost(
  sender: string,
  preview: string,
  pageHost: string,
): DomainMatchResult {
  const normalizedHost = pageHost.trim().toLowerCase().replace(/\.$/, '');
  const brand = detectBrand(sender, preview);
  if (isLocalOrIpHost(normalizedHost)) {
    return { status: 'neutral', brand };
  }
  if (!brand) {
    return { status: 'neutral', brand: null };
  }

  const registrable = registrableLabel(normalizedHost);
  if (!registrable) {
    return { status: 'mismatch', brand };
  }
  const aliases = Object.hasOwn(BRAND_HOST_ALIASES, brand)
    ? (BRAND_HOST_ALIASES[brand] ?? [brand])
    : [brand];
  const matches = aliases.some((alias) => registrable === alias);
  return {
    status: matches ? 'match' : 'mismatch',
    brand,
  };
}
