import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fillOtp, hasOtpField, shouldRequestSubmit } from '../dist-test/fill-otp.mjs';

test('submit only when the code is still there and Enter did not handle it', () => {
  assert.equal(
    shouldRequestSubmit({ held: true, enterHandled: false, enabledSubmitters: 1 }),
    true,
  );
  assert.equal(
    shouldRequestSubmit({
      held: true,
      enterHandled: false,
      enabledSubmitters: 1,
      autoSubmit: false,
    }),
    false,
  );
  assert.equal(
    shouldRequestSubmit({ held: true, enterHandled: true, enabledSubmitters: 1 }),
    false,
  );
  assert.equal(
    shouldRequestSubmit({ held: false, enterHandled: false, enabledSubmitters: 1 }),
    false,
  );
  assert.equal(
    shouldRequestSubmit({ held: true, enterHandled: false, enabledSubmitters: 0 }),
    false,
  );
  assert.equal(
    shouldRequestSubmit({ held: true, enterHandled: false, enabledSubmitters: 2 }),
    false,
  );
});

test('fillOtp fills the input without pressing Enter or submitting when autoSubmit is false', () => {
  const prevHtmlElement = globalThis.HTMLElement;
  const prevInput = globalThis.HTMLInputElement;
  const prevTextarea = globalThis.HTMLTextAreaElement;

  class StubHTMLElement {}
  class StubHTMLInputElement extends StubHTMLElement {
    constructor() {
      super();
      this.type = 'text';
      this.inputMode = 'numeric';
      this.readOnly = false;
      this.disabled = false;
      this.maxLength = -1;
      this.id = 'otp';
      this.labels = null;
      this.isConnected = true;
      this.parentElement = null;
      this._value = '';
      this.events = [];
      this.form = {
        isConnected: true,
        elements: [],
        addEventListener() {},
        removeEventListener() {},
        requestSubmit() {
          throw new Error('requestSubmit must not be called when autoSubmit is false');
        },
      };
    }
    get value() {
      return this._value;
    }
    set value(v) {
      this._value = v;
    }
    getAttribute(name) {
      if (name === 'autocomplete') return 'one-time-code';
      return null;
    }
    getClientRects() {
      return [{ width: 100, height: 30 }];
    }
    dispatchEvent(event) {
      this.events.push(event.type);
      return true;
    }
  }
  class StubHTMLTextAreaElement extends StubHTMLElement {}

  globalThis.HTMLElement = StubHTMLElement;
  globalThis.HTMLInputElement = StubHTMLInputElement;
  globalThis.HTMLTextAreaElement = StubHTMLTextAreaElement;

  try {
    const input = new StubHTMLInputElement();
    const doc = {
      activeElement: input,
      defaultView: {
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
        InputEvent: class {
          constructor(type) {
            this.type = type;
          }
        },
        Event: class {
          constructor(type) {
            this.type = type;
          }
        },
      },
      getElementById: () => null,
      querySelectorAll: () => [],
    };
    input.ownerDocument = doc;

    const outcome = fillOtp(doc, '482913', { autoSubmit: false });
    assert.equal(input.value, '482913');
    assert.deepEqual(outcome, { filled: true, enter: false, submitted: false });
    assert.deepEqual(input.events, ['input', 'change']);

    // Alphanumeric code fills text inputs without submitting, and skips type="number"
    const textInput = new StubHTMLInputElement();
    textInput.ownerDocument = doc;
    doc.activeElement = textInput;
    const alnumOutcome = fillOtp(doc, 'AB34CD56', { autoSubmit: false });
    assert.equal(textInput.value, 'AB34CD56');
    assert.equal(alnumOutcome.filled, true);

    const numInput = new StubHTMLInputElement();
    numInput.ownerDocument = doc;
    numInput.type = 'number';
    doc.activeElement = numInput;
    const skipped = fillOtp(doc, 'AB34CD56', { autoSubmit: false });
    assert.equal(numInput.value, '');
    assert.equal(skipped.filled, false);
  } finally {
    globalThis.HTMLElement = prevHtmlElement;
    globalThis.HTMLInputElement = prevInput;
    globalThis.HTMLTextAreaElement = prevTextarea;
  }
});

test('fillOtp accepts phone-labeled OTP fields, strong-hint text inputs, and paste-friendly 6-box groups while rejecting phone and card inputs', () => {
  const prevElement = globalThis.Element;
  const prevHtmlElement = globalThis.HTMLElement;
  const prevInput = globalThis.HTMLInputElement;
  const prevTextarea = globalThis.HTMLTextAreaElement;

  class StubElement {
    constructor(attrs = {}) {
      this.id = attrs.id ?? '';
      this._attrs = attrs;
      this.parentNode = null;
      this.children = [];
      this.shadowRoot = null;
    }
    getAttribute(name) {
      return this._attrs[name] ?? null;
    }
    append(...kids) {
      for (const kid of kids) {
        kid.parentNode = this;
        this.children.push(kid);
      }
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children ?? []) {
          if (
            selector === '*' ||
            (selector.includes('input') && child instanceof StubHTMLInputElement) ||
            (selector.includes('textarea') &&
              child instanceof StubHTMLTextAreaElement)
          ) {
            out.push(child);
          }
          walk(child);
        }
      };
      walk(this);
      return out;
    }
  }
  class StubHTMLElement extends StubElement {}
  class StubHTMLInputElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super(attrs);
      this.type = attrs.type ?? 'text';
      this.inputMode = attrs.inputMode ?? '';
      this.readOnly = false;
      this.disabled = false;
      this.maxLength = attrs.maxLength ?? -1;
      this.labels = attrs.labels ?? null;
      this.isConnected = true;
      this._value = '';
      this._width = attrs.width ?? 120;
      this.form = null;
    }
    get value() {
      return this._value;
    }
    set value(v) {
      this._value = v;
    }
    getClientRects() {
      return [{ width: this._width, height: 32 }];
    }
    dispatchEvent() {
      return true;
    }
  }
  class StubHTMLTextAreaElement extends StubHTMLElement {}

  globalThis.Element = StubElement;
  globalThis.HTMLElement = StubHTMLElement;
  globalThis.HTMLInputElement = StubHTMLInputElement;
  globalThis.HTMLTextAreaElement = StubHTMLTextAreaElement;

  const makeDoc = (root, active = null) => {
    const doc = {
      documentElement: root,
      activeElement: active,
      defaultView: {
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
        InputEvent: class {
          constructor(type) {
            this.type = type;
          }
        },
        Event: class {
          constructor(type) {
            this.type = type;
          }
        },
      },
      getElementById: () => null,
      querySelectorAll: (sel) => root.querySelectorAll(sel),
    };
    const bindDoc = (node) => {
      node.ownerDocument = doc;
      for (const child of node.children ?? []) bindDoc(child);
    };
    bindDoc(root);
    return doc;
  };

  try {
    // 1. Venmo-style label mentioning "phone" alongside "code" (no autocomplete="one-time-code", no maxlength)
    const root1 = new StubElement();
    const venmoInput = new StubHTMLInputElement({
      id: 'phone-verification-code',
      type: 'text',
      labels: [{ textContent: 'Enter the 6-digit code sent to your phone' }],
    });
    root1.append(venmoInput);
    const doc1 = makeDoc(root1);
    assert.equal(hasOtpField(doc1), true);
    assert.equal(fillOtp(doc1, '894243', { autoSubmit: false }).filled, true);
    assert.equal(venmoInput.value, '894243');

    // 2. Plain phone number input is STILL rejected
    const root2 = new StubElement();
    const phoneInput = new StubHTMLInputElement({
      name: 'phone',
      type: 'tel',
      maxLength: 6,
      placeholder: 'Phone number',
    });
    root2.append(phoneInput);
    const doc2 = makeDoc(root2, phoneInput);
    assert.equal(hasOtpField(doc2), false);
    assert.equal(fillOtp(doc2, '894243', { autoSubmit: false }).filled, false);

    // 3. Credit card security code is STILL rejected
    const root3 = new StubElement();
    const cvvInput = new StubHTMLInputElement({
      name: 'cardSecurityCode',
      type: 'text',
      maxLength: 4,
      labels: [{ textContent: 'Card security code' }],
    });
    root3.append(cvvInput);
    const doc3 = makeDoc(root3, cvvInput);
    assert.equal(hasOtpField(doc3), false);
    assert.equal(fillOtp(doc3, '8942', { autoSubmit: false }).filled, false);

    // 4. Paste-friendly 6-box OTP (box 0 has maxLength=6, boxes 1..5 have maxLength=1, nested 3 levels deep)
    const root4 = new StubElement();
    const container4 = new StubElement({ 'aria-label': 'Verification code' });
    const boxes4 = [];
    for (let i = 0; i < 6; i += 1) {
      const outer = new StubElement();
      const inner = new StubElement();
      const box = new StubHTMLInputElement({
        type: 'tel',
        inputMode: 'numeric',
        maxLength: i === 0 ? 6 : 1,
        width: 44,
      });
      inner.append(box);
      outer.append(inner);
      container4.append(outer);
      boxes4.push(box);
    }
    root4.append(container4);
    const doc4 = makeDoc(root4, boxes4[0]);
    assert.equal(hasOtpField(doc4), true);
    assert.equal(fillOtp(doc4, '894243', { autoSubmit: false }).filled, true);
    assert.equal(boxes4.map((b) => b.value).join(''), '894243');

    // 5. JS-clamped 6-box OTP without maxlength, identified by "Digit N of 6"
    const root5 = new StubElement();
    const container5 = new StubElement();
    const boxes5 = [];
    for (let i = 0; i < 6; i += 1) {
      const box = new StubHTMLInputElement({
        type: 'text',
        inputMode: 'numeric',
        maxLength: -1,
        'aria-label': `Digit ${String(i + 1)} of 6`,
        width: 48,
      });
      container5.append(box);
      boxes5.push(box);
    }
    root5.append(container5);
    const doc5 = makeDoc(root5);
    assert.equal(hasOtpField(doc5), true);
    assert.equal(fillOtp(doc5, '512904', { autoSubmit: false }).filled, true);
    assert.equal(boxes5.map((b) => b.value).join(''), '512904');
  } finally {
    globalThis.Element = prevElement;
    globalThis.HTMLElement = prevHtmlElement;
    globalThis.HTMLInputElement = prevInput;
    globalThis.HTMLTextAreaElement = prevTextarea;
  }
});
