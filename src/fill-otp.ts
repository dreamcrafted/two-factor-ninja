import { isOtpCode } from './extract-code';

const HARD_REJECT =
  /\b(cvv|cvc|csc|card\s*(?:number|no|num|code|security|cvv|cvc|expir\w*|holder|name)|credit\s+card|debit\s+card|payment\s+card|expir(?:y|ation)\s*(?:date|month|year)?|cc\s+exp|exp\s*(?:date|month|year)|zip(?:\s+code)?|postal(?:\s+code)?|ssn|social\s+security|routing(?:\s+number)?|account\s+number|promo(?:\s+code)?|coupon(?:\s+code)?|discount(?:\s+code)?|referral(?:\s+code)?|voucher(?:\s+code)?|po\s+box)\b/i;
const CONTACT_REJECT = /\b(phone|mobile|tel(?:ephone)?|email)\b/i;
const FIELD_HINT =
  /\b(otp|one[-\s]?time|passcode|verification|verify|2fa|mfa|pin|auth(?:entication)?)\b|\bcode\b/i;
const STRONG_OTP_HINT =
  /\b(otp|one[-\s]?time|passcode|verification\s+code|security\s+code|login\s+code|sign[-\s]?in\s+code|auth(?:entication)?\s+code|2fa|mfa|sms\s+code|confirm(?:ation)?\s+code)\b/i;
const DIGIT_BOX_HINT =
  /\b(digit|char|otp|one[-\s]?time|passcode|verification(?:\s+code)?|security\s+code|2fa|mfa|pin|auth(?:entication)?\s+code)\b|\bcode\b/i;
const AUTHENTICATOR_APP_REJECT =
  /\b(authenticator\s+(?:app|code|device|token)|authentication\s+app|(?:google|microsoft)\s+authenticator|(?:from|in|open|check)\s+(?:your\s+|an?\s+)?authenticator|authy|duo\s+mobile|totp|time[-\s]?based\s+one[-\s]?time|code\s+generator)\b/i;
const DELIVERED_CHANNEL_HINT =
  /\b(sms|text\s+message|e-?mail|inbox|phone\s+number|mobile\s+number|sent\s+(?:to|via))\b/i;
const ACTIVE_DELIVERED_PROMPT =
  /\b(?:(?:we(?:'ve|\s+have)?\s+)?sent\s+(?:a\s+|an\s+|your\s+)?(?:[\w-]+\s+){0,3}(?:code|otp|passcode|pin)\s+(?:to|via)|(?:code|otp|passcode|pin)\s+(?:was\s+|has\s+been\s+)?sent\s+(?:to|via)|enter\s+(?:the\s+|your\s+)?(?:[\w-]+\s+){0,3}(?:code|otp|passcode|pin)\s+(?:we\s+)?sent\s+(?:to|via)|check\s+your\s+(?:e-?mail|inbox|text\s+messages?|sms)|sms\s+(?:verification\s+)?code|e-?mail\s+(?:verification\s+)?code)\b/i;
const ALTERNATIVE_METHOD_HINT =
  /^(?:or|alternatively)\b|\b(?:instead|another\s+way|other\s+way|different\s+(?:method|way)|prefer\s+to\s+use|switch\s+to)\b/i;
const PROMPT_SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'MATH',
  'IFRAME',
  'BUTTON',
  'A',
  'SELECT',
  'OPTION',
  'OPTGROUP',
  'INPUT',
  'TEXTAREA',
  'NAV',
  'FOOTER',
  'ASIDE',
]);
const PROMPT_SKIP_ROLES = new Set([
  'button',
  'link',
  'tab',
  'menuitem',
  'option',
  'radio',
  'switch',
  'navigation',
]);
const PROMPT_INLINE_TAGS = new Set([
  'SPAN',
  'STRONG',
  'B',
  'EM',
  'I',
  'SMALL',
  'MARK',
  'CODE',
  'KBD',
  'SAMP',
  'SUB',
  'SUP',
  'ABBR',
  'CITE',
  'Q',
  'TIME',
  'DATA',
  'BDI',
  'BDO',
  'WBR',
  'U',
  'S',
  'DEL',
  'INS',
  'FONT',
]);
const MAX_CONTEXT_CHARS = 1500;
const SUBMIT_REJECT_LABEL =
  /\b(re-?send|send\s+(?:again|a?\s*new\s+code)|new\s+code|request\s+(?:a?\s*new\s+code|again)|another\s+way|other\s+way|different\s+(?:method|way)|use\s+backup|switch\s+method|cancel|back|close|dismiss|skip|log\s*out|sign\s*out|help|need\s+help|trouble)\b/i;
const CTA_CONFIRM_LABEL =
  /^(?:verify(?:\s+(?:code|account|now|email|phone))?|submit(?:\s+code)?|confirm(?:\s+(?:code|sign[- ]?in|log[- ]?in))?|continue|next|sign\s*in|log\s*in|authenticate|unlock|validate)$/i;

type OtpField = HTMLInputElement | HTMLTextAreaElement;

function normalizeFieldTokens(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getRootNodeSafe(element: Element): Node | null {
  if (typeof element.getRootNode === 'function') {
    return element.getRootNode();
  }
  return null;
}

function shadowHostOf(node: Node | null): Element | null {
  if (!node) return null;
  if (typeof ShadowRoot !== 'undefined' && node instanceof ShadowRoot) {
    return node.host;
  }
  if ('host' in node) {
    const host = (node as { host?: unknown }).host;
    if (typeof Element !== 'undefined' && host instanceof Element) {
      return host;
    }
  }
  return null;
}

function elementByIdInRoot(element: Element, id: string): Element | null {
  const root = getRootNodeSafe(element);
  if (
    root &&
    'getElementById' in root &&
    typeof (root as Document | ShadowRoot).getElementById === 'function'
  ) {
    const local = (root as Document | ShadowRoot).getElementById(id);
    if (local) return local;
  }
  return element.ownerDocument.getElementById(id);
}

function elementAttrParts(element: Element): string[] {
  return [
    element.getAttribute('name') ?? '',
    element.id,
    element.getAttribute('placeholder') ?? '',
    element.getAttribute('aria-label') ?? '',
    element.getAttribute('autocomplete') ?? '',
    element.getAttribute('data-testid') ?? '',
  ];
}

function fieldText(element: OtpField): string {
  const parts = elementAttrParts(element);
  const labels = element.labels;
  if (labels) {
    for (const label of labels) parts.push(label.textContent);
  }
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) {
      if (!id) continue;
      parts.push(elementByIdInRoot(element, id)?.textContent ?? '');
    }
  }
  // Include host attributes when the input is wrapped inside a Shadow DOM
  // custom element (e.g. <sl-input aria-label="Digit 1">).
  const host = shadowHostOf(getRootNodeSafe(element));
  if (host) {
    parts.push(...elementAttrParts(host));
  }
  return normalizeFieldTokens(parts.join(' '));
}

function containerText(scope: ParentNode): string {
  if (typeof Element === 'undefined' || !(scope instanceof Element)) return '';
  const parts = [
    scope.id,
    scope.getAttribute('aria-label') ?? '',
    scope.getAttribute('data-testid') ?? '',
  ];
  const labelledBy = scope.getAttribute('aria-labelledby');
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) {
      if (!id) continue;
      parts.push(elementByIdInRoot(scope, id)?.textContent ?? '');
    }
  }
  return normalizeFieldTokens(parts.join(' '));
}

function isOneTime(element: HTMLElement): boolean {
  const attr = element.getAttribute('autocomplete');
  if (attr?.trim().toLowerCase().split(/\s+/).includes('one-time-code')) {
    return true;
  }
  const host = shadowHostOf(getRootNodeSafe(element));
  const hostAttr = host?.getAttribute('autocomplete') ?? '';
  return (
    hostAttr.length > 0 &&
    hostAttr.trim().toLowerCase().split(/\s+/).includes('one-time-code')
  );
}

function isTextLike(element: HTMLInputElement): boolean {
  const type = element.type.toLowerCase();
  return (
    type === 'text' ||
    type === 'tel' ||
    type === 'number' ||
    type === 'password' ||
    type === ''
  );
}

function isInert(element: Element): boolean {
  let current: Element | null = element;
  while (current) {
    if (
      (typeof current.hasAttribute === 'function' &&
        current.hasAttribute('inert')) ||
      (current as { inert?: boolean }).inert === true
    ) {
      return true;
    }
    const parent: Element | null =
      (current as { parentElement?: Element | null }).parentElement ?? null;
    if (parent) {
      current = parent;
    } else {
      current = shadowHostOf(getRootNodeSafe(current));
    }
  }
  return false;
}

function isVisible(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  if (isInert(element)) return false;
  const style = view.getComputedStyle(element);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.visibility === 'collapse'
  ) {
    return false;
  }
  const rects = Array.from(element.getClientRects());
  for (const rect of rects) {
    if (rect.width > 0 && rect.height > 0) return true;
  }
  return false;
}

function isElementDisabled(element: HTMLElement): boolean {
  if ((element as { disabled?: boolean }).disabled) return true;
  if (
    typeof element.hasAttribute === 'function' &&
    element.hasAttribute('disabled')
  ) {
    return true;
  }
  if (element.getAttribute('aria-disabled') === 'true') return true;
  if (typeof element.matches === 'function') {
    try {
      if (element.matches(':disabled')) return true;
    } catch {
      // Ignore selector engine limitations in test stubs.
    }
  }
  return false;
}

function elementTagName(element: Element): string {
  const raw = (element as { tagName?: unknown }).tagName;
  return typeof raw === 'string' ? raw.toUpperCase() : '';
}

function isPromptElementHidden(element: Element): boolean {
  if (element.getAttribute('aria-hidden') === 'true') return true;
  if (
    typeof (element as { hasAttribute?: unknown }).hasAttribute ===
      'function' &&
    element.hasAttribute('hidden')
  ) {
    return true;
  }
  if (isInert(element)) return true;
  const view = (element as { ownerDocument?: Document | null }).ownerDocument
    ?.defaultView;
  let display = '';
  if (view && typeof view.getComputedStyle === 'function') {
    const style = view.getComputedStyle(element);
    display = style.display;
    if (
      display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse'
    ) {
      return true;
    }
  }
  if (
    display !== 'contents' &&
    typeof (element as { getClientRects?: unknown }).getClientRects ===
      'function'
  ) {
    const rects = Array.from(element.getClientRects());
    if (rects.every((rect) => rect.width <= 0 || rect.height <= 0)) {
      return true;
    }
  }
  return false;
}

function isChoiceControlLabel(element: Element, target: OtpField): boolean {
  if (elementTagName(element) !== 'LABEL') return false;
  const control = (element as { control?: unknown }).control;
  if (control instanceof HTMLInputElement && control !== target) {
    const type = control.type.toLowerCase();
    if (type === 'radio' || type === 'checkbox') return true;
  }
  const forId = element.getAttribute('for');
  if (forId) {
    const linked = elementByIdInRoot(element, forId);
    if (linked instanceof HTMLInputElement && linked !== target) {
      const type = linked.type.toLowerCase();
      if (type === 'radio' || type === 'checkbox') return true;
    }
  }
  if (
    typeof (element as { querySelectorAll?: unknown }).querySelectorAll ===
    'function'
  ) {
    for (const candidate of element.querySelectorAll('input')) {
      if (candidate instanceof HTMLInputElement && candidate !== target) {
        const type = candidate.type.toLowerCase();
        if (type === 'radio' || type === 'checkbox') return true;
      }
    }
  }
  return false;
}

function shouldSkipPromptElement(element: Element, target: OtpField): boolean {
  if (element === target) return true;
  if (
    (typeof HTMLButtonElement !== 'undefined' &&
      element instanceof HTMLButtonElement) ||
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  ) {
    return true;
  }
  const tag = elementTagName(element);
  if (PROMPT_SKIP_TAGS.has(tag)) return true;
  const role = (element.getAttribute('role') ?? '').trim().toLowerCase();
  if (PROMPT_SKIP_ROLES.has(role)) return true;
  if (isPromptElementHidden(element)) return true;
  if (isChoiceControlLabel(element, target)) return true;
  return false;
}

function collectInlineText(
  element: Element,
  target: OtpField,
  out: string[],
  budget: { chars: number },
  depth = 0,
): void {
  if (budget.chars <= 0 || depth > 8) return;
  if (shouldSkipPromptElement(element, target)) return;
  const shadow = (element as { shadowRoot?: ShadowRoot | null }).shadowRoot;
  const container = shadow ?? element;
  const childNodes = (container as { childNodes?: ArrayLike<Node> }).childNodes;
  if (childNodes && childNodes.length > 0) {
    for (const child of Array.from(childNodes)) {
      if (budget.chars <= 0) break;
      if (child.nodeType === 3) {
        const txt = (child.nodeValue ?? '').trim();
        if (txt) {
          out.push(txt);
          budget.chars -= txt.length;
        }
      } else if (child instanceof Element) {
        collectInlineText(child, target, out, budget, depth + 1);
      }
    }
    return;
  }
  const children = (container as { children?: ArrayLike<Element> }).children;
  if (children && children.length > 0) {
    for (const child of Array.from(children)) {
      if (budget.chars <= 0) break;
      collectInlineText(child, target, out, budget, depth + 1);
    }
    return;
  }
  const txt = (element.textContent || '').replace(/\s+/g, ' ').trim();
  if (txt) {
    out.push(txt);
    budget.chars -= txt.length;
  }
}

function collectPromptSegments(
  element: Element,
  target: OtpField,
  segments: string[],
  budget: { chars: number },
  depth = 0,
): void {
  if (budget.chars <= 0 || depth > 12) return;
  if (shouldSkipPromptElement(element, target)) return;
  const shadow = (element as { shadowRoot?: ShadowRoot | null }).shadowRoot;
  const container = shadow ?? element;
  const childNodes = (container as { childNodes?: ArrayLike<Node> }).childNodes;
  if (childNodes && childNodes.length > 0) {
    const inlineParts: string[] = [];
    const flush = (): void => {
      if (inlineParts.length === 0) return;
      const joined = inlineParts.join(' ').replace(/\s+/g, ' ').trim();
      inlineParts.length = 0;
      if (joined) segments.push(joined);
    };
    for (const child of Array.from(childNodes)) {
      if (budget.chars <= 0) break;
      if (child.nodeType === 3) {
        const txt = (child.nodeValue ?? '').trim();
        if (txt) {
          inlineParts.push(txt);
          budget.chars -= txt.length;
        }
      } else if (child instanceof Element) {
        if (shouldSkipPromptElement(child, target)) continue;
        const tag = elementTagName(child);
        if (PROMPT_INLINE_TAGS.has(tag)) {
          collectInlineText(child, target, inlineParts, budget, depth + 1);
        } else {
          flush();
          collectPromptSegments(child, target, segments, budget, depth + 1);
        }
      }
    }
    flush();
    return;
  }
  const children = (container as { children?: ArrayLike<Element> }).children;
  if (children && children.length > 0) {
    for (const child of Array.from(children)) {
      if (budget.chars <= 0) break;
      collectPromptSegments(child, target, segments, budget, depth + 1);
    }
    return;
  }
  const txt = (element.textContent || '').replace(/\s+/g, ' ').trim();
  if (txt) {
    segments.push(txt);
    budget.chars -= txt.length;
  }
}

function isAuthenticatorAppPromptSegment(segment: string): boolean {
  const normalized = normalizeFieldTokens(segment);
  if (!AUTHENTICATOR_APP_REJECT.test(normalized)) return false;
  if (DELIVERED_CHANNEL_HINT.test(normalized)) return false;
  if (ALTERNATIVE_METHOD_HINT.test(normalized)) return false;
  return true;
}

function describedByTexts(element: OtpField): string[] {
  const out: string[] = [];
  const describedBy = element.getAttribute('aria-describedby');
  if (!describedBy) return out;
  for (const id of describedBy.split(/\s+/)) {
    if (!id) continue;
    const node = elementByIdInRoot(element, id);
    if (!node || isPromptElementHidden(node)) continue;
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) out.push(text);
  }
  return out;
}

function isAuthenticatorAppFieldText(element: OtpField): boolean {
  const text = fieldText(element);
  if (isAuthenticatorAppPromptSegment(text)) return true;
  for (const desc of describedByTexts(element)) {
    if (isAuthenticatorAppPromptSegment(desc)) return true;
  }
  return false;
}

function isDialogScope(element: Element): boolean {
  if (elementTagName(element) === 'DIALOG') return true;
  const role = (element.getAttribute('role') ?? '').trim().toLowerCase();
  return role === 'dialog' || role === 'alertdialog';
}

function countVisibleForms(scope: Element): number {
  if (
    typeof (scope as { querySelectorAll?: unknown }).querySelectorAll !==
    'function'
  ) {
    return 0;
  }
  let count = 0;
  for (const el of scope.querySelectorAll('form')) {
    if (!isPromptElementHidden(el)) {
      count += 1;
      if (count > 1) return count;
    }
  }
  return count;
}

function hasAuthenticatorAppContext(element: OtpField): boolean {
  const doc = element.ownerDocument;
  const scopes: Element[] = [];
  const form = (element as { form?: unknown }).form;
  if (typeof Element !== 'undefined' && form instanceof Element) {
    scopes.push(form);
  }
  for (const scope of ancestorScopes(element, 6)) {
    if (typeof Element !== 'undefined' && scope instanceof Element) {
      if (!scopes.includes(scope)) scopes.push(scope);
    }
  }

  for (const scope of scopes) {
    if (scope === doc.documentElement) break;
    if (scope !== form && countVisibleForms(scope) > 1) break;

    const budget = { chars: MAX_CONTEXT_CHARS };
    const segments: string[] = [];
    collectPromptSegments(scope, element, segments, budget);
    const exceededBudget = budget.chars <= 0;

    if (scope === doc.body && exceededBudget) break;

    let hasDeliveredPrompt = false;
    let hasAuthenticatorPrompt = false;
    for (const segment of segments) {
      const normalized = normalizeFieldTokens(segment);
      if (ACTIVE_DELIVERED_PROMPT.test(normalized)) {
        hasDeliveredPrompt = true;
      }
      if (isAuthenticatorAppPromptSegment(segment)) {
        hasAuthenticatorPrompt = true;
      }
    }
    if (scope !== doc.body) {
      const labelText = containerText(scope);
      if (labelText && isAuthenticatorAppPromptSegment(labelText)) {
        hasAuthenticatorPrompt = true;
      }
    }

    if (hasDeliveredPrompt) return false;
    if (hasAuthenticatorPrompt) return true;
    if (isDialogScope(scope) || exceededBudget) break;
  }
  return false;
}

function isRejected(element: OtpField): boolean {
  if (isAuthenticatorAppFieldText(element)) return true;
  if (isOneTime(element)) return false;
  const text = fieldText(element);
  if (HARD_REJECT.test(text)) return true;
  if (CONTACT_REJECT.test(text) && !FIELD_HINT.test(text)) return true;
  return false;
}

function isNumeric(element: HTMLInputElement): boolean {
  return (
    element.inputMode === 'numeric' ||
    element.inputMode === 'decimal' ||
    element.type === 'tel' ||
    element.type === 'number'
  );
}

function hasStandalonePasswordWord(text: string): boolean {
  return /\bpassword\b/i.test(text.replace(/one[-\s]?time\s+password/gi, ''));
}

function hasPasswordManagerAutocomplete(element: HTMLElement): boolean {
  const hasPmToken = (attr: string | null): boolean => {
    if (!attr) return false;
    const tokens = attr.trim().toLowerCase().split(/\s+/);
    return (
      tokens.includes('current-password') || tokens.includes('new-password')
    );
  };
  if (hasPmToken(element.getAttribute('autocomplete'))) return true;
  const host = shadowHostOf(getRootNodeSafe(element));
  return hasPmToken(host?.getAttribute('autocomplete') ?? null);
}

function isAllowedPasswordOtp(
  element: HTMLInputElement,
  text: string,
  forDigitBox: boolean,
): boolean {
  if (element.type.toLowerCase() !== 'password') return true;
  if (isOneTime(element)) return true;
  if (hasPasswordManagerAutocomplete(element)) return false;
  if (forDigitBox && element.maxLength === 1) return true;
  if (hasStandalonePasswordWord(text)) return false;
  if (STRONG_OTP_HINT.test(text)) return true;
  if (forDigitBox) {
    return (
      isCompactWidth(element) &&
      (isNumeric(element) || DIGIT_BOX_HINT.test(text))
    );
  }
  const maxLen = element.maxLength;
  return (
    isNumeric(element) && FIELD_HINT.test(text) && maxLen >= 4 && maxLen <= 8
  );
}

function isWholeField(
  element: OtpField,
  allowNumberType = true,
  isFocused = false,
): boolean {
  if (
    element.readOnly ||
    element.disabled ||
    isRejected(element) ||
    !isVisible(element)
  ) {
    return false;
  }
  const text = fieldText(element);
  if (element instanceof HTMLInputElement) {
    if (!isTextLike(element)) return false;
    if (!allowNumberType && element.type.toLowerCase() === 'number') {
      return false;
    }
    if (!isAllowedPasswordOtp(element, text, false)) return false;
  }
  let matched = isOneTime(element);
  if (!matched) {
    const strongHint = STRONG_OTP_HINT.test(text);
    const hinted = FIELD_HINT.test(text);
    const maxLen = element.maxLength;
    const notTooShort = maxLen < 0 || maxLen >= 4;
    if (strongHint && notTooShort) {
      matched = true;
    } else if (isFocused && hinted && notTooShort) {
      matched = true;
    } else {
      const shortStrict = maxLen >= 4 && maxLen <= 8;
      const shortHinted = maxLen >= 4 && maxLen <= 10;
      const numeric = element instanceof HTMLInputElement && isNumeric(element);
      matched =
        (hinted && (shortHinted || numeric)) || (shortStrict && numeric);
    }
  }
  if (!matched) return false;
  return !hasAuthenticatorAppContext(element);
}

function isCompactWidth(element: HTMLInputElement): boolean {
  const rects = element.getClientRects();
  const rect = rects[0];
  return rect !== undefined && rect.width > 0 && rect.width <= 84;
}

function isDigitBoxBase(
  element: HTMLInputElement,
  allowNumberType = true,
): boolean {
  if (element.readOnly || element.disabled) return false;
  if (
    !isTextLike(element) ||
    (!allowNumberType && element.type.toLowerCase() === 'number') ||
    isRejected(element)
  ) {
    return false;
  }
  const text = fieldText(element);
  if (!isAllowedPasswordOtp(element, text, true)) return false;
  return isVisible(element);
}

function isDigitBox(
  element: HTMLInputElement,
  allowNumberType = true,
): boolean {
  return element.maxLength === 1 && isDigitBoxBase(element, allowNumberType);
}

function isLooseDigitBox(
  element: HTMLInputElement,
  allowNumberType = true,
): boolean {
  if (element.maxLength > 8) return false;
  if (!isDigitBoxBase(element, allowNumberType)) return false;
  return element.maxLength === 1 || isCompactWidth(element);
}

function isPasteLeadBox(
  element: HTMLInputElement,
  groupLength: number,
  allowNumberType: boolean,
): boolean {
  return (
    element.maxLength >= 4 &&
    element.maxLength <= 8 &&
    element.maxLength >= groupLength &&
    isDigitBoxBase(element, allowNumberType)
  );
}

function parentContainer(node: Node | null): ParentNode | null {
  const host = shadowHostOf(node);
  if (host) return host;
  const parent = node?.parentNode ?? null;
  if (!parent) return null;
  if (
    (typeof Element !== 'undefined' && parent instanceof Element) ||
    shadowHostOf(parent) !== null
  ) {
    return parent;
  }
  return null;
}

function ancestorScopes(input: OtpField, maxDepth = 5): ParentNode[] {
  const scopes: ParentNode[] = [];
  let current: Node | null = input;
  for (let depth = 0; depth < maxDepth; depth += 1) {
    const parent = parentContainer(current);
    if (!parent) break;
    scopes.push(parent);
    current = parent;
  }
  return scopes;
}

function queryInputsDeep(
  scope: ParentNode,
  out: HTMLInputElement[] = [],
  depth = 0,
): HTMLInputElement[] {
  if (depth > 3) return out;
  for (const candidate of scope.querySelectorAll('input')) {
    if (candidate instanceof HTMLInputElement) {
      out.push(candidate);
    }
  }
  for (const el of scope.querySelectorAll('*')) {
    if (el.shadowRoot) {
      queryInputsDeep(el.shadowRoot, out, depth + 1);
    }
  }
  return out;
}

function digitGroup(
  input: HTMLInputElement,
  allowNumberType = true,
): HTMLInputElement[] | null {
  const scopes = ancestorScopes(input, 5);
  if (isDigitBox(input, allowNumberType)) {
    for (const scope of scopes) {
      if (scope === input.ownerDocument.documentElement) break;
      const boxes = queryInputsDeep(scope).filter((candidate) =>
        isDigitBox(candidate, allowNumberType),
      );
      if (boxes.length >= 4 && boxes.length <= 8 && boxes.includes(input)) {
        return hasAuthenticatorAppContext(input) ? null : boxes;
      }
    }
  }
  if (!isDigitBoxBase(input, allowNumberType) || input.maxLength > 8) {
    return null;
  }
  for (const scope of scopes) {
    if (scope === input.ownerDocument.documentElement) break;
    const visibleInputs = queryInputsDeep(scope).filter(
      (candidate) =>
        !candidate.disabled &&
        !candidate.readOnly &&
        isVisible(candidate) &&
        candidate.type.toLowerCase() !== 'hidden',
    );
    if (
      visibleInputs.length < 4 ||
      visibleInputs.length > 8 ||
      !visibleInputs.includes(input)
    ) {
      continue;
    }

    // Paste-friendly pattern: boxes[1..n-1] all have maxLength === 1 while
    // box[0] has maxLength === 4..8 to accept full-code paste (e.g. Venmo).
    const first = visibleInputs[0];
    const singleCharCount = visibleInputs.filter(
      (candidate) => candidate.maxLength === 1,
    ).length;
    const isPasteFriendly =
      first !== undefined &&
      singleCharCount === visibleInputs.length - 1 &&
      first.maxLength !== 1 &&
      isPasteLeadBox(first, visibleInputs.length, allowNumberType) &&
      visibleInputs
        .slice(1)
        .every((candidate) => isDigitBox(candidate, allowNumberType));
    if (isPasteFriendly) {
      return hasAuthenticatorAppContext(input) ? null : visibleInputs;
    }

    // Otherwise EVERY box in a loose digit group must be single-char or compact-width.
    if (
      !visibleInputs.every((candidate) =>
        isLooseDigitBox(candidate, allowNumberType),
      )
    ) {
      continue;
    }

    const hasExplicitHint =
      FIELD_HINT.test(containerText(scope)) ||
      visibleInputs.some(
        (candidate) =>
          isOneTime(candidate) ||
          STRONG_OTP_HINT.test(fieldText(candidate)) ||
          DIGIT_BOX_HINT.test(fieldText(candidate)),
      );
    const hasNumberType = visibleInputs.some(
      (candidate) => candidate.type.toLowerCase() === 'number',
    );
    if (hasNumberType) {
      // Compact type="number" groups (e.g. cart quantities) require an explicit OTP/PIN cue.
      if (hasExplicitHint) {
        return hasAuthenticatorAppContext(input) ? null : visibleInputs;
      }
      continue;
    }
    if (hasExplicitHint) {
      return hasAuthenticatorAppContext(input) ? null : visibleInputs;
    }
  }
  return null;
}

function walkFields(
  node: ParentNode,
  visit: (element: OtpField) => boolean | undefined,
): boolean {
  for (const element of node.querySelectorAll('input, textarea')) {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      if (visit(element) === true) return true;
    }
  }
  for (const element of node.querySelectorAll('*')) {
    if (element.shadowRoot && walkFields(element.shadowRoot, visit)) {
      return true;
    }
  }
  return false;
}

function deepActive(doc: Document): Element | null {
  let current: Element | null = doc.activeElement;
  while (current?.shadowRoot?.activeElement) {
    current = current.shadowRoot.activeElement;
  }
  return current;
}

export interface FillOutcome {
  filled: boolean;
  enter: boolean;
  submitted: boolean;
}

export interface FillOptions {
  autoSubmit?: boolean;
}

function idle(filled: boolean): FillOutcome {
  return { filled, enter: false, submitted: false };
}

export function shouldRequestSubmit(input: {
  held: boolean;
  enterHandled: boolean;
  enabledSubmitters: number;
  autoSubmit?: boolean;
}): boolean {
  return (
    input.autoSubmit !== false &&
    input.held &&
    !input.enterHandled &&
    input.enabledSubmitters === 1
  );
}

function isSubmitControl(
  element: HTMLButtonElement | HTMLInputElement,
): boolean {
  if (
    typeof HTMLButtonElement !== 'undefined' &&
    element instanceof HTMLButtonElement
  ) {
    return element.type === 'submit';
  }
  return element.type === 'submit' || element.type === 'image';
}

function submitControlLabel(element: HTMLElement): string {
  const valueProp = (element as { value?: unknown }).value;
  const parts = [
    element.textContent || '',
    typeof valueProp === 'string' ? valueProp : '',
    element.getAttribute('aria-label') ?? '',
    element.getAttribute('title') ?? '',
  ]
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part.length > 0);
  return parts.join(' ');
}

function visibleSubmitControls(
  form: HTMLFormElement,
): (HTMLButtonElement | HTMLInputElement)[] {
  const visibleSubmitters: (HTMLButtonElement | HTMLInputElement)[] = [];
  for (const element of form.elements) {
    if (
      ((typeof HTMLButtonElement !== 'undefined' &&
        element instanceof HTMLButtonElement) ||
        element instanceof HTMLInputElement) &&
      isSubmitControl(element) &&
      element.isConnected &&
      isVisible(element)
    ) {
      visibleSubmitters.push(element);
    }
  }
  return visibleSubmitters;
}

function submitControls(
  form: HTMLFormElement,
): (HTMLButtonElement | HTMLInputElement)[] {
  const visibleSubmitters = visibleSubmitControls(form);
  // If more than one visible submit button exists (even if one is temporarily
  // disabled while another says "Resend code"), treat the form as ambiguous.
  if (visibleSubmitters.length > 1) return [];
  const only = visibleSubmitters[0];
  if (!only || isElementDisabled(only)) return [];
  if (SUBMIT_REJECT_LABEL.test(submitControlLabel(only))) return [];
  return [only];
}

function queryButtonsDeep(
  scope: ParentNode,
  out: HTMLElement[] = [],
  depth = 0,
): HTMLElement[] {
  if (depth > 3) return out;
  for (const candidate of scope.querySelectorAll(
    'button, input[type="submit"], input[type="button"], [role="button"]',
  )) {
    if (
      typeof HTMLElement !== 'undefined' &&
      candidate instanceof HTMLElement
    ) {
      out.push(candidate);
    }
  }
  for (const el of scope.querySelectorAll('*')) {
    if (el.shadowRoot) {
      queryButtonsDeep(el.shadowRoot, out, depth + 1);
    }
  }
  return out;
}

function findSingleContainerCta(element: OtpField): HTMLElement | null {
  if (!(element instanceof HTMLInputElement)) return null;
  const doc = element.ownerDocument;
  const scopes = ancestorScopes(element, 5);
  for (const scope of scopes) {
    if (scope === doc.documentElement || scope === doc.body) break;
    const visibleButtons = queryButtonsDeep(scope).filter(
      (btn) => btn.isConnected && isVisible(btn),
    );
    if (visibleButtons.length === 0) continue;
    const positive: HTMLElement[] = [];
    let hasAmbiguousOther = false;
    for (const btn of visibleButtons) {
      const label = submitControlLabel(btn);
      if (SUBMIT_REJECT_LABEL.test(label)) continue;
      if (!isElementDisabled(btn) && CTA_CONFIRM_LABEL.test(label)) {
        positive.push(btn);
      } else {
        hasAmbiguousOther = true;
      }
    }
    if (positive.length === 1 && !hasAmbiguousOther) {
      return positive[0] ?? null;
    }
    if (positive.length > 1 || hasAmbiguousOther) {
      return null;
    }
  }
  return null;
}

function keyboardEventCtor(view: Window): typeof KeyboardEvent {
  const value: unknown = Reflect.get(view, 'KeyboardEvent');
  if (typeof value === 'function') return value as typeof KeyboardEvent;
  return KeyboardEvent;
}

function enterEvent(
  view: Window,
  type: 'keydown' | 'keypress' | 'keyup',
): KeyboardEvent {
  const event = new (keyboardEventCtor(view))(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    key: 'Enter',
    code: 'Enter',
    isComposing: false,
    view,
  });
  // Legacy listeners still read keyCode 13. The constructor leaves it at 0.
  for (const name of ['keyCode', 'which'] as const) {
    try {
      Object.defineProperty(event, name, { get: () => 13 });
    } catch {
      // The engine already exposes a read-only keyCode.
    }
  }
  return event;
}

function pressEnter(element: OtpField): { pressed: boolean; handled: boolean } {
  const view = element.ownerDocument.defaultView;
  if (!view) return { pressed: false, handled: false };
  const form = element.form;
  let submitted = false;
  const mark = (): void => {
    submitted = true;
  };
  form?.addEventListener('submit', mark, { capture: true });
  const down = enterEvent(view, 'keydown');
  element.dispatchEvent(down);
  let pressHandled = false;
  if (!down.defaultPrevented) {
    const press = enterEvent(view, 'keypress');
    element.dispatchEvent(press);
    pressHandled = press.defaultPrevented;
  }
  element.dispatchEvent(enterEvent(view, 'keyup'));
  form?.removeEventListener('submit', mark, { capture: true });
  return {
    pressed: true,
    handled: down.defaultPrevented || pressHandled || submitted,
  };
}

function submitOwnedForm(element: OtpField): boolean {
  const form = element.form;
  if (!form?.isConnected) return false;
  const controls = submitControls(form);
  if (controls.length !== 1) return false;
  const submitter = controls[0];
  if (!submitter) return false;
  let submitted = false;
  const mark = (): void => {
    submitted = true;
  };
  form.addEventListener('submit', mark, { capture: true });
  try {
    form.requestSubmit(submitter);
  } catch {
    // A form that is not connected throws. The submit event did not fire.
  }
  form.removeEventListener('submit', mark, { capture: true });
  return submitted;
}

function advance(element: OtpField, expected: string): FillOutcome {
  const enter = pressEnter(element);
  const held = element.isConnected && element.value === expected;
  const form = element.form;
  if (form?.isConnected) {
    const visibleSubmitters = visibleSubmitControls(form);
    if (visibleSubmitters.length > 0) {
      const count = submitControls(form).length;
      const submitted = shouldRequestSubmit({
        held,
        enterHandled: enter.handled,
        enabledSubmitters: count,
      })
        ? submitOwnedForm(element)
        : false;
      return { filled: true, enter: enter.pressed, submitted };
    }
  }
  // Safe single-CTA fallback for non-<form> SPA / Shadow DOM OTP containers,
  // and <form> containers with no visible native submit control (e.g. type="button").
  const cta = findSingleContainerCta(element);
  if (
    cta &&
    shouldRequestSubmit({
      held,
      enterHandled: enter.handled,
      enabledSubmitters: 1,
    })
  ) {
    cta.click();
    return { filled: true, enter: enter.pressed, submitted: true };
  }
  return { filled: true, enter: enter.pressed, submitted: false };
}

function setValue(element: OtpField, value: string): void {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
  if (descriptor?.set) {
    // React and Vue ignore a plain `.value` write unless the prototype setter runs.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- apply the prototype setter to this element
    Reflect.apply(descriptor.set, element, [value]);
  } else {
    element.value = value;
  }

  const view = element.ownerDocument.defaultView;
  if (!view) return;
  element.dispatchEvent(
    new view.InputEvent('input', {
      bubbles: true,
      composed: true,
      data: value,
      inputType: 'insertFromPaste',
    }),
  );
  element.dispatchEvent(new view.Event('change', { bubbles: true }));
}

function writeWhole(
  element: OtpField,
  code: string,
  autoSubmit: boolean,
): FillOutcome {
  if (
    element.maxLength === 1 ||
    (element.maxLength > 0 && element.maxLength < code.length)
  ) {
    return idle(false);
  }
  if (element.value === code) return idle(true);
  if (element.value.length > 0) return idle(false);
  setValue(element, code);
  if (element.value !== code) return idle(element.value.length > 0);
  if (!autoSubmit) return idle(true);
  return advance(element, code);
}

function writeGroup(
  boxes: HTMLInputElement[],
  code: string,
  autoSubmit: boolean,
): FillOutcome {
  if (boxes.length !== code.length) return idle(false);
  const already = boxes.every((box, index) => box.value === code.charAt(index));
  if (already) return idle(true);
  if (boxes.some((box) => box.value.length > 0)) return idle(false);
  for (let index = 0; index < boxes.length; index += 1) {
    const box = boxes[index];
    if (!box) return idle(false);
    setValue(box, code.charAt(index));
  }
  const last = boxes[boxes.length - 1];
  if (!last || !boxes.every((box, index) => box.value === code.charAt(index))) {
    return idle(boxes.some((box) => box.value.length > 0));
  }
  if (!autoSubmit) return idle(true);
  return advance(last, last.value);
}

function collectGroups(
  boxes: HTMLInputElement[],
  code: string,
  allowNumberType: boolean,
): {
  matchingEmpty: HTMLInputElement[][];
  allGroupedInputs: Set<HTMLInputElement>;
} {
  const seen = new Set<HTMLInputElement>();
  const allGroupedInputs = new Set<HTMLInputElement>();
  const matchingEmpty: HTMLInputElement[][] = [];
  for (const box of boxes) {
    if (seen.has(box)) continue;
    const group = digitGroup(box, allowNumberType);
    if (!group) continue;
    for (const item of group) {
      seen.add(item);
      allGroupedInputs.add(item);
    }
    if (
      group.length === code.length &&
      group.every((item) => item.value.length === 0)
    ) {
      matchingEmpty.push(group);
    }
  }
  return { matchingEmpty, allGroupedInputs };
}

export function hasOtpField(doc: Document): boolean {
  const active = deepActive(doc);
  if (active instanceof HTMLInputElement) {
    if (digitGroup(active) || isWholeField(active, true, true)) return true;
  } else if (
    active instanceof HTMLTextAreaElement &&
    isWholeField(active, true, true)
  ) {
    return true;
  }

  const seenBoxes = new Set<HTMLInputElement>();
  return walkFields(doc, (element) => {
    if (
      element instanceof HTMLInputElement &&
      !seenBoxes.has(element) &&
      isDigitBoxBase(element) &&
      element.maxLength <= 8
    ) {
      const group = digitGroup(element);
      if (group) return true;
      seenBoxes.add(element);
    }
    if (isWholeField(element) && element.maxLength !== 1) return true;
    return false;
  });
}

/**
 * Returns the visible, unfilled OTP input(s) to anchor a scanning indicator
 * beneath. Returns an empty array once the field or digit group is filled.
 */
export function findOtpAnchorElements(doc: Document): HTMLElement[] {
  const active = deepActive(doc);
  if (active instanceof HTMLInputElement) {
    const group = digitGroup(active);
    if (group) {
      if (group.some((box) => box.value.trim().length === 0)) return group;
      return [];
    }
    if (isWholeField(active, true, true) && active.value.trim().length === 0) {
      return [active];
    }
  } else if (
    active instanceof HTMLTextAreaElement &&
    isWholeField(active, true, true) &&
    active.value.trim().length === 0
  ) {
    return [active];
  }

  const seenBoxes = new Set<HTMLInputElement>();
  let matched: HTMLElement[] = [];
  walkFields(doc, (element) => {
    if (
      element instanceof HTMLInputElement &&
      !seenBoxes.has(element) &&
      isDigitBoxBase(element) &&
      element.maxLength <= 8
    ) {
      const group = digitGroup(element);
      if (group) {
        for (const box of group) seenBoxes.add(box);
        if (group.some((box) => box.value.trim().length === 0)) {
          matched = group;
          return true;
        }
        return false;
      }
      seenBoxes.add(element);
    }
    if (
      isWholeField(element) &&
      element.maxLength !== 1 &&
      element.value.trim().length === 0
    ) {
      matched = [element];
      return true;
    }
    return false;
  });
  return matched;
}

export function fillOtp(
  doc: Document,
  code: string,
  options: FillOptions = {},
): FillOutcome {
  if (!isOtpCode(code)) return idle(false);
  const autoSubmit = options.autoSubmit !== false;
  const allowNumberType = !/[A-Z]/.test(code);

  const active = deepActive(doc);
  if (active instanceof HTMLInputElement) {
    const group = digitGroup(active, allowNumberType);
    if (group) {
      // Never fall through to writeWhole when focused inside a digit group
      // (e.g. length mismatch between a 4-box PIN and a 6-digit code).
      return writeGroup(group, code, autoSubmit);
    }
    if (isWholeField(active, allowNumberType, true)) {
      const outcome = writeWhole(active, code, autoSubmit);
      if (outcome.filled) return outcome;
    }
  } else if (
    active instanceof HTMLTextAreaElement &&
    isWholeField(active, allowNumberType, true)
  ) {
    return writeWhole(active, code, autoSubmit);
  }

  const whole: OtpField[] = [];
  const boxes: HTMLInputElement[] = [];
  walkFields(doc, (element) => {
    if (
      element instanceof HTMLInputElement &&
      isDigitBoxBase(element, allowNumberType) &&
      element.maxLength <= 8
    ) {
      boxes.push(element);
    }
    if (isWholeField(element, allowNumberType) && element.maxLength !== 1) {
      whole.push(element);
    }
    return false;
  });

  const { matchingEmpty, allGroupedInputs } = collectGroups(
    boxes,
    code,
    allowNumberType,
  );
  if (matchingEmpty.length === 1) {
    const group = matchingEmpty[0];
    if (group) return writeGroup(group, code, autoSubmit);
  }
  const emptyWhole = whole.filter(
    (element) =>
      !(element instanceof HTMLInputElement && allGroupedInputs.has(element)) &&
      element.value.length === 0 &&
      (element.maxLength < 0 || element.maxLength >= code.length),
  );
  if (matchingEmpty.length === 0) {
    if (emptyWhole.length === 1) {
      const field = emptyWhole[0];
      if (field) return writeWhole(field, code, autoSubmit);
    }
    if (emptyWhole.length > 1) {
      // Prioritize explicit autocomplete="one-time-code" or strong OTP hint
      // over unrelated heuristic matches.
      const explicitOneTime = emptyWhole.filter((field) => isOneTime(field));
      if (explicitOneTime.length === 1 && explicitOneTime[0]) {
        return writeWhole(explicitOneTime[0], code, autoSubmit);
      }
      const strongHinted = emptyWhole.filter((field) =>
        STRONG_OTP_HINT.test(fieldText(field)),
      );
      if (strongHinted.length === 1 && strongHinted[0]) {
        return writeWhole(strongHinted[0], code, autoSubmit);
      }
    }
  }
  return idle(false);
}
