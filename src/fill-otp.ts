import { isOtpCode } from './extract-code';

const HARD_REJECT =
  /\b(cvv|cvc|csc|card|expir(?:y|ation|es|ed)?|cc\s+exp|exp(?:date|month|year)?|zip|postal|ssn|social\s+security|routing|account\s+number)\b/i;
const CONTACT_REJECT = /\b(phone|mobile|tel(?:ephone)?|email)\b/i;
const FIELD_HINT =
  /\b(otp|one[-\s]?time|passcode|verification|verify|2fa|mfa|pin|totp|auth(?:entication)?)\b|\bcode\b/i;
const STRONG_OTP_HINT =
  /\b(otp|one[-\s]?time|passcode|verification\s+code|security\s+code|login\s+code|sign[-\s]?in\s+code|auth(?:entication)?\s+code|2fa|mfa|totp|sms\s+code|confirm(?:ation)?\s+code)\b/i;
const DIGIT_BOX_HINT =
  /\b(digit|char|box|otp|one[-\s]?time|passcode|verification|verify|security|2fa|mfa|pin|totp|code)\b/i;
const SUBMIT_REJECT_LABEL =
  /\b(resend|send\s+again|cancel|back|close|dismiss|skip|log\s*out|sign\s*out)\b/i;

type OtpField = HTMLInputElement | HTMLTextAreaElement;

function normalizeFieldTokens(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function elementByIdInRoot(element: Element, id: string): Element | null {
  const root = element.getRootNode();
  if (
    'getElementById' in root &&
    typeof (root as Document | ShadowRoot).getElementById === 'function'
  ) {
    const local = (root as Document | ShadowRoot).getElementById(id);
    if (local) return local;
  }
  return element.ownerDocument.getElementById(id);
}

function fieldText(element: OtpField): string {
  const parts = [
    element.getAttribute('name') ?? '',
    element.id,
    element.getAttribute('placeholder') ?? '',
    element.getAttribute('aria-label') ?? '',
    element.getAttribute('autocomplete') ?? '',
    element.getAttribute('data-testid') ?? '',
  ];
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
  return normalizeFieldTokens(parts.join(' '));
}

function containerText(scope: ParentNode): string {
  if (!(scope instanceof Element)) return '';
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
  return (
    (element.getAttribute('autocomplete') ?? '').toLowerCase() ===
    'one-time-code'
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

function isVisible(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  const style = view.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return element.getClientRects().length > 0;
}

function isElementDisabled(
  element: HTMLButtonElement | HTMLInputElement,
): boolean {
  if (element.disabled) return true;
  if (typeof element.matches === 'function') {
    try {
      if (element.matches(':disabled')) return true;
    } catch {
      // Ignore selector engine limitations in test stubs.
    }
  }
  return false;
}

function isRejected(element: OtpField): boolean {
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
  if (element instanceof HTMLInputElement) {
    if (!isTextLike(element)) return false;
    if (!allowNumberType && element.type.toLowerCase() === 'number') {
      return false;
    }
    if (element.type === 'password' && !isOneTime(element)) return false;
  }
  if (isOneTime(element)) return true;
  const text = fieldText(element);
  const strongHint = STRONG_OTP_HINT.test(text);
  const hinted = FIELD_HINT.test(text);
  const maxLen = element.maxLength;
  const notTooShort = maxLen < 0 || maxLen >= 4;
  if (strongHint && notTooShort) return true;
  if (isFocused && hinted && notTooShort) return true;
  const shortStrict = maxLen >= 4 && maxLen <= 8;
  const shortHinted = maxLen >= 4 && maxLen <= 10;
  const numeric = element instanceof HTMLInputElement && isNumeric(element);
  return (hinted && (shortHinted || numeric)) || (shortStrict && numeric);
}

function isDigitBoxBase(
  element: HTMLInputElement,
  allowNumberType = true,
): boolean {
  if (element.readOnly || element.disabled) return false;
  if (
    !isTextLike(element) ||
    (!allowNumberType && element.type.toLowerCase() === 'number') ||
    (element.type === 'password' && !isOneTime(element)) ||
    isRejected(element)
  ) {
    return false;
  }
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
  return element.maxLength <= 8 && isDigitBoxBase(element, allowNumberType);
}

function isCompactWidth(element: HTMLInputElement): boolean {
  const rects = element.getClientRects();
  const rect = rects[0];
  return rect !== undefined && rect.width > 0 && rect.width <= 84;
}

function parentContainer(node: Node | null): ParentNode | null {
  const parent = node?.parentNode ?? null;
  if (!parent) return null;
  if (
    parent instanceof Element ||
    (typeof ShadowRoot !== 'undefined' && parent instanceof ShadowRoot)
  ) {
    return parent;
  }
  return null;
}

function ancestorScopes(input: HTMLInputElement, maxDepth = 4): ParentNode[] {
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

function digitGroup(
  input: HTMLInputElement,
  allowNumberType = true,
): HTMLInputElement[] | null {
  const scopes = ancestorScopes(input, 4);
  if (isDigitBox(input, allowNumberType)) {
    for (const scope of scopes) {
      const boxes = [...scope.querySelectorAll('input')].filter(
        (candidate): candidate is HTMLInputElement =>
          candidate instanceof HTMLInputElement &&
          isDigitBox(candidate, allowNumberType),
      );
      if (boxes.length >= 4 && boxes.length <= 8 && boxes.includes(input)) {
        return boxes;
      }
    }
  }
  if (!isLooseDigitBox(input, allowNumberType)) return null;
  for (const scope of scopes) {
    if (scope === input.ownerDocument.documentElement) break;
    const visibleInputs = [...scope.querySelectorAll('input')].filter(
      (candidate): candidate is HTMLInputElement =>
        candidate instanceof HTMLInputElement &&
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
    if (
      !visibleInputs.every((candidate) =>
        isLooseDigitBox(candidate, allowNumberType),
      )
    ) {
      continue;
    }
    const hasSingleCharBox = visibleInputs.some(
      (candidate) => candidate.maxLength === 1,
    );
    const hasHint =
      FIELD_HINT.test(containerText(scope)) ||
      visibleInputs.some(
        (candidate) =>
          isOneTime(candidate) || DIGIT_BOX_HINT.test(fieldText(candidate)),
      );
    const allCompactNumeric = visibleInputs.every(
      (candidate) => isNumeric(candidate) && isCompactWidth(candidate),
    );
    if (hasSingleCharBox || hasHint || allCompactNumeric) {
      return visibleInputs;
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
  if (element instanceof HTMLButtonElement) return element.type === 'submit';
  return element.type === 'submit' || element.type === 'image';
}

function submitControlLabel(
  element: HTMLButtonElement | HTMLInputElement,
): string {
  const text = element.textContent.trim();
  if (text.length > 0) return text.replace(/\s+/g, ' ');
  const value = element.value.trim();
  if (value.length > 0) return value.replace(/\s+/g, ' ');
  return (element.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim();
}

function submitControls(
  form: HTMLFormElement,
): (HTMLButtonElement | HTMLInputElement)[] {
  const visibleSubmitters: (HTMLButtonElement | HTMLInputElement)[] = [];
  for (const element of form.elements) {
    if (
      (element instanceof HTMLButtonElement ||
        element instanceof HTMLInputElement) &&
      isSubmitControl(element) &&
      element.isConnected &&
      isVisible(element)
    ) {
      visibleSubmitters.push(element);
    }
  }
  // If more than one visible submit button exists (even if one is temporarily
  // disabled while another says "Resend code"), treat the form as ambiguous.
  if (visibleSubmitters.length > 1) return [];
  const only = visibleSubmitters[0];
  if (!only || isElementDisabled(only)) return [];
  if (SUBMIT_REJECT_LABEL.test(submitControlLabel(only))) return [];
  return [only];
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
  const form = element.form;
  const count = form?.isConnected ? submitControls(form).length : 0;
  const submitted = shouldRequestSubmit({
    held: element.isConnected && element.value === expected,
    enterHandled: enter.handled,
    enabledSubmitters: count,
  })
    ? submitOwnedForm(element)
    : false;
  return { filled: true, enter: enter.pressed, submitted };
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

function emptyGroups(
  boxes: HTMLInputElement[],
  code: string,
  allowNumberType: boolean,
): HTMLInputElement[][] {
  const seen = new Set<HTMLInputElement>();
  const groups: HTMLInputElement[][] = [];
  for (const box of boxes) {
    if (seen.has(box)) continue;
    const group = digitGroup(box, allowNumberType);
    if (!group) continue;
    for (const item of group) seen.add(item);
    if (
      group.length === code.length &&
      group.every((item) => item.value.length === 0)
    ) {
      groups.push(group);
    }
  }
  return groups;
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
      isLooseDigitBox(element)
    ) {
      const group = digitGroup(element);
      if (group) return true;
      seenBoxes.add(element);
    }
    if (isWholeField(element) && element.maxLength !== 1) return true;
    return false;
  });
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
      const outcome = writeGroup(group, code, autoSubmit);
      if (outcome.filled) return outcome;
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
      isLooseDigitBox(element, allowNumberType)
    ) {
      boxes.push(element);
    }
    if (isWholeField(element, allowNumberType) && element.maxLength !== 1) {
      whole.push(element);
    }
    return false;
  });

  const groups = emptyGroups(boxes, code, allowNumberType);
  if (groups.length === 1) {
    const group = groups[0];
    if (group) return writeGroup(group, code, autoSubmit);
  }
  const groupedInputs = new Set<HTMLInputElement>(groups.flat());
  const emptyWhole = whole.filter(
    (element) =>
      !(element instanceof HTMLInputElement && groupedInputs.has(element)) &&
      element.value.length === 0 &&
      (element.maxLength < 0 || element.maxLength >= code.length),
  );
  if (groups.length === 0 && emptyWhole.length === 1) {
    const field = emptyWhole[0];
    if (field) return writeWhole(field, code, autoSubmit);
  }
  return idle(false);
}
