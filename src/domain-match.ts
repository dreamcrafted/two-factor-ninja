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

const BRAND_HOST_ALIASES: Record<string, readonly string[]> = {
  google: ['google', 'youtube', 'gmail', 'accounts'],
  microsoft: ['microsoft', 'live', 'office', 'office365', 'outlook', 'azure'],
  apple: ['apple', 'icloud'],
  amazon: ['amazon', 'aws'],
  amex: ['americanexpress', 'amex'],
  proton: ['proton', 'protonmail'],
  openai: ['openai', 'chatgpt'],
  anthropic: ['anthropic', 'claude'],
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

function isLocalOrIpHost(host: string): boolean {
  if (host.length === 0 || host === 'localhost') return true;
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
}

function detectBrand(sender: string, preview: string): string | null {
  const senderLower = sender.toLowerCase();
  const previewLower = preview.toLowerCase();

  for (const brand of KNOWN_BRANDS) {
    const pattern = new RegExp(`\\b${brand}\\b`, 'i');
    if (pattern.test(senderLower)) return brand;
  }

  const emailMatch = /@([a-z0-9.-]+)/i.exec(senderLower);
  if (emailMatch?.[1]) {
    const labels = emailMatch[1].split('.').filter((part) => part.length > 0);
    const base = labels.length >= 2 ? labels[labels.length - 2] : labels[0];
    if (base && !GENERIC_EMAIL_DOMAINS.has(base)) {
      if (KNOWN_BRANDS.some((brand) => brand === base)) return base;
      if (base.length >= 4) return base;
    }
  }

  for (const brand of KNOWN_BRANDS) {
    const pattern = new RegExp(`\\b${brand}\\b`, 'i');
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

  const labels = normalizedHost.split('.').filter((part) => part.length > 0);
  const aliases = BRAND_HOST_ALIASES[brand] ?? [brand];
  const matches = labels.some((label) =>
    aliases.some((alias) => label === alias || label.includes(alias)),
  );
  return {
    status: matches ? 'match' : 'mismatch',
    brand,
  };
}
