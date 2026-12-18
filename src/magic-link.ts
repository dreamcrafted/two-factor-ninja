import { hasOtpField } from './fill-otp';

const NOISE_URL =
  /unsubscribe|privacy|terms|support|help|preferences|settings|status\.|twitter\.com|x\.com|facebook\.com|linkedin\.com|instagram\.com|youtube\.com|\.(?:png|jpe?g|gif|svg|css|js|ico|woff2?)(?:\?|$)/i;

const AUTH_URL =
  /(?:login|signin|sign-in|sign_in|auth|magic|verify|confirm|callback|sso|session|token|one[-_]?time|email[-_]?link|passwordless)/i;

const AUTH_TEXT =
  /(?:sign\s+in|log\s+in|magic\s+link|verify\s+your\s+email|confirm\s+your\s+email|one-click|continue\s+to)/i;

const ANCHOR_RE =
  /<a\b[^>]*href=["'](https:\/\/[^"'\s>]+)["'][^>]*>([\s\S]*?)<\/a>/gi;

const BARE_URL_RE = /https:\/\/[^\s<>"')]+/gi;

const CONFIRM_LABEL_RE =
  /^(?:sign\s*in|log\s*in|continue|verify(?:\s+(?:email|account|sign[- ]?in))?|confirm(?:\s+(?:sign[- ]?in|log[- ]?in|email))?|complete\s+(?:sign[- ]?in|log[- ]?in)|yes,?\s*(?:sign\s*in|continue|it'?s\s+me))$/i;

const DANGER_LABEL_RE =
  /\b(?:cancel|deny|reject|decline|back|resend|delete|remove|logout|sign\s*out|unsubscribe|report)\b/i;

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
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

function stripTags(value: string): string {
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTrailingPunctuation(url: string): string {
  return url.replace(/[.,;!?]+$/, '');
}

function isAuthCandidate(rawUrl: string, contextText: string): boolean {
  if (!isSafeMagicLink(rawUrl)) return false;
  if (NOISE_URL.test(rawUrl)) return false;
  const parsed = new URL(rawUrl);
  const pathAndQuery = `${parsed.pathname}${parsed.search}`;
  if (AUTH_URL.test(pathAndQuery)) {
    if (parsed.search.length >= 2) return true;
    const segments = parsed.pathname.split('/').filter((s) => s.length > 0);
    if (segments.some((segment) => segment.length >= 10)) return true;
  }
  return AUTH_TEXT.test(contextText);
}

export function extractMagicLink(text: string, html = ''): string | null {
  if (html.length > 0) {
    for (const match of html.matchAll(ANCHOR_RE)) {
      const href = cleanTrailingPunctuation(
        decodeBasicEntities(match[1] ?? ''),
      );
      const anchorText = stripTags(match[2] ?? '');
      const idx = match.index;
      const around = stripTags(
        html.slice(Math.max(0, idx - 100), idx + match[0].length + 100),
      );
      if (isAuthCandidate(href, `${anchorText} ${around}`)) {
        return href;
      }
    }
  }

  for (const match of text.matchAll(BARE_URL_RE)) {
    const candidate = cleanTrailingPunctuation(match[0]);
    const idx = match.index;
    const around = text
      .slice(Math.max(0, idx - 100), idx + match[0].length + 100)
      .replace(/\s+/g, ' ');
    if (isAuthCandidate(candidate, around)) {
      return candidate;
    }
  }

  return null;
}

export function extractMagicLinkFromAnchors(
  anchors: readonly MagicAnchorCandidate[],
  fallbackText = '',
): string | null {
  for (const anchor of anchors) {
    const href = cleanTrailingPunctuation(decodeBasicEntities(anchor.href));
    const context = `${anchor.text} ${anchor.around ?? ''}`.trim();
    if (isAuthCandidate(href, context)) return href;
  }
  return fallbackText.length > 0 ? extractMagicLink(fallbackText) : null;
}

function collectAnchorsFromNode(
  root: ParentNode,
  out: MagicAnchorCandidate[],
  depth = 0,
): void {
  if (depth > 2) return;
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href') ?? '';
    if (!href.startsWith('https://')) continue;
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
  return extractMagicLinkFromAnchors(anchors, combinedFallback);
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

function hasVisiblePasswordInput(root: ParentNode): boolean {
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
    if (el.shadowRoot && hasVisiblePasswordInput(el.shadowRoot)) return true;
  }
  return false;
}

function collectConfirmControls(root: ParentNode, out: HTMLElement[]): void {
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
      if (
        label.length > 0 &&
        !DANGER_LABEL_RE.test(label) &&
        CONFIRM_LABEL_RE.test(label)
      ) {
        out.push(candidate);
      }
    }
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) collectConfirmControls(el.shadowRoot, out);
  }
}

export function findMagicConfirmButton(doc: Document): HTMLElement | null {
  if (typeof HTMLInputElement !== 'undefined' && hasOtpField(doc)) {
    return null;
  }
  if (hasVisiblePasswordInput(doc)) {
    return null;
  }
  const matches: HTMLElement[] = [];
  collectConfirmControls(doc, matches);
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
