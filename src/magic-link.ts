import { hasOtpField } from './fill-otp';

const NOISE_DOMAINS = [
  'twitter.com',
  'x.com',
  'facebook.com',
  'linkedin.com',
  'instagram.com',
  'youtube.com',
] as const;

const NOISE_PATH =
  /\/(?:unsubscribe|privacy|terms|support|help|preferences|settings)\b|\.(?:png|jpe?g|gif|svg|css|js|ico|woff2?)$/i;

const AUTH_URL =
  /(?:login|signin|sign-in|sign_in|auth|magic|verify|confirm|callback|sso|session|token|one[-_]?time|email[-_]?link|passwordless)/i;

const AUTH_TEXT =
  /(?:sign\s+in|log\s+in|magic\s+link|verify\s+your\s+email|confirm\s+your\s+email|one-click|continue\s+to)/i;

const BARE_URL_RE = /https:\/\/[^\s<>"')]+/gi;

const CONFIRM_LABEL_RE =
  /^(?:sign\s*in|log\s*in|continue|verify(?:\s+(?:email|account|sign[- ]?in))?|confirm(?:\s+(?:sign[- ]?in|log[- ]?in|email))?|complete\s+(?:sign[- ]?in|log[- ]?in)|yes,?\s*(?:sign\s*in|continue|it'?s\s+me))$/i;

const BLOCKING_INPUT_TYPES = new Set([
  '',
  'text',
  'email',
  'password',
  'tel',
  'number',
  'search',
  'url',
]);

const MAX_HTML_SCAN_CHARS = 65_536;

export interface MagicAnchorCandidate {
  href: string;
  text: string;
  around?: string;
}

export function isSafeMagicLink(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.username.length === 0 &&
    url.password.length === 0 &&
    url.hostname.length > 0
  );
}

export function magicLinkHost(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return '';
  }
}

function decodeBasicEntities(value: string): string {
  return value.replace(
    /&(?:amp|quot|lt|gt|apos|#39);/gi,
    (entity) =>
      ({
        '&amp;': '&',
        '&quot;': '"',
        '&#39;': "'",
        '&apos;': "'",
        '&lt;': '<',
        '&gt;': '>',
      })[entity.toLowerCase()] ?? entity,
  );
}

function stripTags(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTrailingPunctuation(url: string): string {
  return url.replace(/[.,;!?]+$/, '');
}

function isNoiseUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('status.')) return true;
  if (
    NOISE_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    )
  ) {
    return true;
  }
  return NOISE_PATH.test(parsed.pathname);
}

/**
 * Scores a candidate magic link:
 * 0 = reject, 1 = context-only, 2 = anchor label auth intent,
 * 3 = auth URL with token/query, 4 = auth URL + anchor label auth intent.
 */
function scoreAuthCandidate(
  rawUrl: string,
  anchorText: string,
  aroundText: string,
): number {
  if (!isSafeMagicLink(rawUrl)) return 0;
  const parsed = new URL(rawUrl);
  if (isNoiseUrl(parsed)) return 0;

  const pathAndQuery = `${parsed.pathname}${parsed.search}`;
  let hasAuthUrl = false;
  if (AUTH_URL.test(pathAndQuery)) {
    if (parsed.search.length >= 2) {
      hasAuthUrl = true;
    } else {
      const segments = parsed.pathname.split('/').filter((s) => s.length > 0);
      if (segments.some((segment) => segment.length >= 10)) {
        hasAuthUrl = true;
      }
    }
  }
  const hasAnchorText = AUTH_TEXT.test(anchorText);
  if (hasAuthUrl && hasAnchorText) return 4;
  if (hasAuthUrl) return 3;
  if (hasAnchorText) return 2;
  if (AUTH_TEXT.test(aroundText)) return 1;
  return 0;
}

interface ParsedHtmlAnchor {
  href: string;
  text: string;
  around: string;
}

/**
 * Linear-time O(N) HTML anchor scanner that avoids ReDoS on unclosed `<a` tags
 * and strictly parses the `href` attribute (ignoring `data-href` etc.) with
 * matching quote delimiters.
 */
function scanHtmlAnchors(rawHtml: string): ParsedHtmlAnchor[] {
  const html = rawHtml.slice(0, MAX_HTML_SCAN_CHARS);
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
    const tagEnd = html.indexOf('>', open + 2);
    if (tagEnd === -1) break;
    const close = lower.indexOf('</a>', tagEnd + 1);
    const bodyEnd = close === -1 ? Math.min(html.length, tagEnd + 512) : close;
    const nextCursor = close === -1 ? tagEnd + 1 : close + 4;

    const attrs = html.slice(open + 2, tagEnd);
    const hrefMatch = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const rawHref = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? '').trim();
    if (/^https:\/\//i.test(rawHref)) {
      const href = decodeBasicEntities(rawHref);
      const text = stripTags(html.slice(tagEnd + 1, bodyEnd));
      const around = stripTags(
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

  if (html.length > 0) {
    for (const anchor of scanHtmlAnchors(html)) {
      const score = scoreAuthCandidate(anchor.href, anchor.text, anchor.around);
      if (score > bestScore) {
        bestScore = score;
        bestHref = anchor.href;
        if (bestScore === 4) return bestHref;
      }
    }
    if (bestHref) return bestHref;
  }

  const boundedText = text.slice(0, MAX_HTML_SCAN_CHARS);
  for (const match of boundedText.matchAll(BARE_URL_RE)) {
    const candidate = cleanTrailingPunctuation(match[0]);
    const idx = match.index;
    const around = boundedText
      .slice(Math.max(0, idx - 100), idx + match[0].length + 100)
      .replace(/\s+/g, ' ');
    const score = scoreAuthCandidate(candidate, '', around);
    if (score > bestScore) {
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
  for (const anchor of anchors) {
    const trimmed = anchor.href.trim();
    const href = options.fromDom ? trimmed : decodeBasicEntities(trimmed);
    const score = scoreAuthCandidate(href, anchor.text, anchor.around ?? '');
    if (score > bestScore) {
      bestScore = score;
      bestHref = href;
      if (bestScore === 4) return bestHref;
    }
  }
  if (bestHref) return bestHref;
  return fallbackText.length > 0 ? extractMagicLink(fallbackText) : null;
}

function collectAnchorsFromNode(
  root: ParentNode,
  out: MagicAnchorCandidate[],
  depth = 0,
): void {
  if (depth > 2) return;
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = (anchor.getAttribute('href') ?? '').trim();
    if (!/^https:\/\//i.test(href)) continue;
    const text = anchor.textContent.replace(/\s+/g, ' ').trim();
    const around = (anchor.parentElement?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
    out.push({ href, text, around });
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      collectAnchorsFromNode(el.shadowRoot, out, depth + 1);
    }
    if (el.tagName === 'IFRAME') {
      try {
        const frameDoc = (el as HTMLIFrameElement).contentDocument;
        if (frameDoc) collectAnchorsFromNode(frameDoc, out, depth + 1);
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
  collectAnchorsFromNode(root, anchors);
  const combinedFallback =
    fallbackText.length > 0
      ? fallbackText
      : ((root as { textContent?: string | null }).textContent ?? '');
  return extractMagicLinkFromAnchors(anchors, combinedFallback, {
    fromDom: true,
  });
}

function isControlVisible(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  if (typeof view.getComputedStyle === 'function') {
    const style = view.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
  }
  return element.getClientRects().length > 0;
}

function isControlDisabled(element: HTMLElement): boolean {
  if (element.getAttribute('aria-disabled') === 'true') return true;
  if (element.hasAttribute('disabled')) return true;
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
  const typeProp = (element as { type?: unknown }).type;
  const rawType = (
    typeof typeProp === 'string'
      ? typeProp
      : (element.getAttribute('type') ?? '')
  ).toLowerCase();
  return BLOCKING_INPUT_TYPES.has(rawType);
}

function inspectConfirmTree(
  root: ParentNode,
  out: HTMLElement[],
): { blocked: boolean } {
  for (const input of root.querySelectorAll('input, textarea')) {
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
      if (label.length > 0 && CONFIRM_LABEL_RE.test(label)) {
        out.push(candidate);
      }
    }
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      if (inspectConfirmTree(el.shadowRoot, out).blocked) {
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
  if (inspectConfirmTree(doc, matches).blocked) {
    return null;
  }
  return matches.length === 1 ? (matches[0] ?? null) : null;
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
  /\b(?:(?:we(?:'ve|\s+have)?|just)\s+(?:sent|emailed)\s+(?:you\s+)?(?:a|the)\s+(?:[\w-]+\s+){0,2}link|(?:sign[-\s]?in|log[-\s]?in|login|magic|verification|confirmation|temporary|one[-\s]?time)\s+link\s+(?:was|has\s+been)\s+sent|sent\s+(?:you\s+)?a\s+(?:[\w-]+\s+){0,2}link\s+to\b)/i;

const MAGIC_WAIT_CLICK_RE =
  /\b(?:click|open|follow|tap)\s+(?:the|that|it)\b[^.!?\n]{0,80}\b(?:email|inbox|sign\s*in|log\s*in|login|continue|verify)\b/i;

const MAGIC_WAIT_INBOX_RE = /\bcheck\s+your\s+(?:email|inbox)\b/i;

const MAGIC_WAIT_LINK_CUE_RE =
  /\b(?:magic\s+link|(?:sign[-\s]?in|log[-\s]?in|login|verification|confirmation|one[-\s]?time)\s+link|link\s+(?:we\s+sent|sent\s+to|in\s+your\s+(?:email|inbox)|to\s+(?:sign\s*in|log\s*in|login|continue|verify)))\b/i;

export function isMagicLinkWaitText(text: string): boolean {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length < 12 || normalized.length > 2_400) return false;
  if (MAGIC_WAIT_SENT_RE.test(normalized)) {
    return /\b(?:email|inbox|sign\s*in|log\s*in|login|magic|verify|verification|click|open|continue)\b/i.test(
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

const MAGIC_WAIT_SELECTOR =
  'h1, h2, h3, [role="heading"], [role="status"], [role="alert"], p';

/**
 * Detects post-submit "check your email — we sent a sign-in link" screens so
 * the extension can burst-poll email/watcher tabs even when no OTP input exists.
 */
export function hasMagicLinkWaitPrompt(doc: Document): boolean {
  for (const input of doc.querySelectorAll('input[type="password"]')) {
    if (
      typeof HTMLElement !== 'undefined' &&
      input instanceof HTMLElement &&
      isControlVisible(input) &&
      !isControlDisabled(input)
    ) {
      return false;
    }
  }
  const chunks: string[] = [];
  let totalChars = 0;
  let inspected = 0;
  for (const node of doc.querySelectorAll(MAGIC_WAIT_SELECTOR)) {
    if (inspected >= 30 || totalChars >= 2_000) break;
    inspected += 1;
    if (
      typeof HTMLElement !== 'undefined' &&
      node instanceof HTMLElement &&
      !isControlVisible(node)
    ) {
      continue;
    }
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length === 0 || text.length > 400) continue;
    if (isMagicLinkWaitText(text)) return true;
    chunks.push(text);
    totalChars += text.length + 1;
  }
  if (chunks.length === 0) return false;
  return isMagicLinkWaitText(chunks.join(' '));
}
