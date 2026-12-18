import { isOtpCode } from './extract-code';

const FIELD_REJECT = /\b(cvv|cvc|csc|card|expir|zip|postal|phone|mobile)\b/i;
const FIELD_HINT =
  /\b(otp|one[-\s]?time|passcode|verification|verify|2fa|mfa|pin|totp|auth(?:entication)?)\b|\bcode\b/i;

type OtpField = HTMLInputElement | HTMLTextAreaElement;

function fieldText(element: OtpField): string {
  const parts = [
    element.getAttribute('name') ?? '',
    element.id,
    element.getAttribute('placeholder') ?? '',
    element.getAttribute('aria-label') ?? '',
    element.getAttribute('autocomplete') ?? '',
  ];
  const labels = element.labels;
  if (labels) {
    for (const label of labels) parts.push(label.textContent);
  }
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) {
      if (!id) continue;
      parts.push(element.ownerDocument.getElementById(id)?.textContent ?? '');
    }
  }
  return parts.join(' ');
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

function isRejected(element: OtpField): boolean {
  if (isOneTime(element)) return false;
  return FIELD_REJECT.test(fieldText(element));
}

function isNumeric(element: HTMLInputElement): boolean {
  return (
    element.inputMode === 'numeric' ||
    element.inputMode === 'decimal' ||
    element.type === 'tel' ||
    element.type === 'number'
  );
}

function isWholeField(element: OtpField, allowNumberType = true): boolean {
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
  const hinted = FIELD_HINT.test(fieldText(element));
  const short = element.maxLength >= 4 && element.maxLength <= 8;
  const numeric = element instanceof HTMLInputElement && isNumeric(element);
  return (hinted && (short || numeric)) || (short && numeric);
}

function isDigitBox(
  element: HTMLInputElement,
  allowNumberType = true,
): boolean {
  if (element.readOnly || element.disabled || element.maxLength !== 1)
    return false;
  if (
    !isTextLike(element) ||
    (!allowNumberType && element.type.toLowerCase() === 'number') ||
    element.type === 'password' ||
    isRejected(element)
  )
    return false;
  return isVisible(element);
}

function digitGroup(
  input: HTMLInputElement,
  allowNumberType = true,
): HTMLInputElement[] | null {
  const scopes = [
    input.parentElement,
    input.parentElement?.parentElement ?? null,
  ];
  for (const scope of scopes) {
    if (!scope) continue;
    const boxes = [...scope.querySelectorAll('input')].filter(
      (candidate): candidate is HTMLInputElement =>
        candidate instanceof HTMLInputElement &&
        isDigitBox(candidate, allowNumberType),
    );
    if (boxes.length >= 4 && boxes.length <= 8 && boxes.includes(input))
      return boxes;
  }
  return null;
}

function walkFields(
  node: ParentNode,
  visit: (element: OtpField) => void,
): void {
  for (const element of node.querySelectorAll('input, textarea')) {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      visit(element);
    }
  }
  for (const element of node.querySelectorAll('*')) {
    if (element.shadowRoot) walkFields(element.shadowRoot, visit);
  }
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

function submitControls(
  form: HTMLFormElement,
): (HTMLButtonElement | HTMLInputElement)[] {
  const found: (HTMLButtonElement | HTMLInputElement)[] = [];
  for (const element of form.elements) {
    if (
      (element instanceof HTMLButtonElement ||
        element instanceof HTMLInputElement) &&
      isSubmitControl(element) &&
      !element.disabled &&
      element.isConnected
    ) {
      found.push(element);
    }
  }
  return found;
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
  if (!down.defaultPrevented) {
    element.dispatchEvent(enterEvent(view, 'keypress'));
  }
  element.dispatchEvent(enterEvent(view, 'keyup'));
  form?.removeEventListener('submit', mark, { capture: true });
  return { pressed: true, handled: down.defaultPrevented || submitted };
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
): HTMLInputElement[][] {
  const seen = new Set<HTMLInputElement>();
  const groups: HTMLInputElement[][] = [];
  for (const box of boxes) {
    if (seen.has(box)) continue;
    const group = digitGroup(box);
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
    if (digitGroup(active) || isWholeField(active)) return true;
  } else if (active instanceof HTMLTextAreaElement && isWholeField(active)) {
    return true;
  }

  const boxes: HTMLInputElement[] = [];
  const whole: OtpField[] = [];
  walkFields(doc, (element) => {
    if (element instanceof HTMLInputElement && isDigitBox(element)) {
      boxes.push(element);
    }
    if (isWholeField(element) && element.maxLength !== 1) whole.push(element);
  });
  if (whole.length > 0) return true;

  return boxes.some((box) => digitGroup(box) !== null);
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
    if (isWholeField(active, allowNumberType)) {
      const outcome = writeWhole(active, code, autoSubmit);
      if (outcome.filled) return outcome;
    }
  } else if (active instanceof HTMLTextAreaElement && isWholeField(active)) {
    return writeWhole(active, code, autoSubmit);
  }

  const whole: OtpField[] = [];
  const boxes: HTMLInputElement[] = [];
  walkFields(doc, (element) => {
    if (
      element instanceof HTMLInputElement &&
      isDigitBox(element, allowNumberType)
    )
      boxes.push(element);
    if (isWholeField(element, allowNumberType) && element.maxLength !== 1)
      whole.push(element);
  });

  const groups = emptyGroups(boxes, code);
  if (groups.length === 1) {
    const group = groups[0];
    if (group) return writeGroup(group, code, autoSubmit);
  }
  const emptyWhole = whole.filter(
    (element) =>
      element.value.length === 0 &&
      (element.maxLength < 0 || element.maxLength >= code.length),
  );
  if (groups.length === 0 && emptyWhole.length === 1) {
    const field = emptyWhole[0];
    if (field) return writeWhole(field, code, autoSubmit);
  }
  return idle(false);
}
