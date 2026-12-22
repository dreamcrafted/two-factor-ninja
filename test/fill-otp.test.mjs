import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  fillOtp,
  findOtpAnchorElements,
  hasOtpField,
  shouldRequestSubmit,
} from '../dist-test/fill-otp.mjs';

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

test('P0 #2, P1 #20, P2 #4 & P3: blocks normal forms, fixes HARD_REJECT/autocomplete/password/submitters/mismatch/ShadowDOM/CTA/priority', () => {
  const prevElement = globalThis.Element;
  const prevHtmlElement = globalThis.HTMLElement;
  const prevInput = globalThis.HTMLInputElement;
  const prevButton = globalThis.HTMLButtonElement;
  const prevTextarea = globalThis.HTMLTextAreaElement;
  const prevShadowRoot = globalThis.ShadowRoot;

  class StubElement {
    constructor(attrs = {}) {
      this.id = attrs.id ?? '';
      this._attrs = attrs;
      this.parentNode = null;
      this.parentElement = null;
      this.children = [];
      this.shadowRoot = null;
      this.isConnected = true;
      this.inert = Boolean(attrs.inert);
      this.textContent = attrs.textContent ?? '';
      this.ownerDocument = null;
    }
    getAttribute(name) {
      return this._attrs[name] ?? null;
    }
    hasAttribute(name) {
      return name in this._attrs || (name === 'inert' && this.inert);
    }
    getRootNode() {
      let cur = this;
      while (cur.parentNode) cur = cur.parentNode;
      return cur;
    }
    append(...kids) {
      for (const kid of kids) {
        kid.parentNode = this;
        kid.parentElement = this instanceof StubShadowRoot ? null : this;
        this.children.push(kid);
      }
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children ?? []) {
          const isButtonQuery = selector.includes('button');
          if (
            selector === '*' ||
            (!isButtonQuery &&
              selector.includes('input') &&
              child instanceof StubHTMLInputElement) ||
            (selector.includes('textarea') &&
              child instanceof StubHTMLTextAreaElement) ||
            (isButtonQuery &&
              (child instanceof StubHTMLButtonElement ||
                child.getAttribute('role') === 'button' ||
                (child instanceof StubHTMLInputElement &&
                  (child.type === 'submit' || child.type === 'button'))))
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
  class StubShadowRoot extends StubElement {
    constructor(host) {
      super();
      this.host = host;
    }
  }
  class StubHTMLElement extends StubElement {
    constructor(attrs = {}) {
      super(attrs);
      this._width = attrs.width ?? 140;
      this._height = attrs.height ?? 32;
      this.disabled = Boolean(attrs.disabled);
      this.clickedCount = 0;
    }
    getClientRects() {
      return [{ width: this._width, height: this._height }];
    }
    click() {
      this.clickedCount += 1;
    }
  }
  class StubHTMLButtonElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super(attrs);
      this.type = attrs.type ?? 'submit';
      this.value = attrs.value ?? '';
    }
  }
  class StubHTMLInputElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super(attrs);
      this.type = attrs.type ?? 'text';
      this.inputMode = attrs.inputMode ?? '';
      this.readOnly = false;
      this.maxLength = attrs.maxLength ?? -1;
      this.labels = attrs.labels ?? null;
      this._value = '';
      this.form = attrs.form ?? null;
    }
    get value() {
      return this._value;
    }
    set value(v) {
      this._value = v;
    }
    dispatchEvent() {
      return true;
    }
  }
  class StubHTMLTextAreaElement extends StubHTMLElement {}

  globalThis.Element = StubElement;
  globalThis.HTMLElement = StubHTMLElement;
  globalThis.HTMLInputElement = StubHTMLInputElement;
  globalThis.HTMLButtonElement = StubHTMLButtonElement;
  globalThis.HTMLTextAreaElement = StubHTMLTextAreaElement;
  globalThis.ShadowRoot = StubShadowRoot;

  class StubKeyboardEvent {
    constructor(type) {
      this.type = type;
      this.defaultPrevented = false;
    }
  }

  const makeDoc = (root, active = null) => {
    const doc = {
      documentElement: root,
      body: root,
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
        KeyboardEvent: StubKeyboardEvent,
      },
      getElementById: () => null,
      querySelectorAll: (sel) => root.querySelectorAll(sel),
    };
    const bindDoc = (node) => {
      node.ownerDocument = doc;
      if (node.shadowRoot) bindDoc(node.shadowRoot);
      for (const child of node.children ?? []) bindDoc(child);
    };
    bindDoc(root);
    return doc;
  };

  try {
    // 1. P0 #2: Normal 6-field address form with poBox must NOT be filled or submitted
    const rootAddr = new StubElement();
    const addrForm = new StubElement();
    let addrSubmitted = false;
    const fakeForm = {
      isConnected: true,
      elements: [],
      addEventListener() {},
      removeEventListener() {},
      requestSubmit() {
        addrSubmitted = true;
      },
    };
    const addrFields = [
      'firstName',
      'lastName',
      'poBox',
      'city',
      'state',
      'country',
    ].map((name) => new StubHTMLInputElement({ name, width: 220, form: fakeForm }));
    const saveBtn = new StubHTMLButtonElement({ textContent: 'Save address' });
    fakeForm.elements = [...addrFields, saveBtn];
    addrForm.append(...addrFields, saveBtn);
    rootAddr.append(addrForm);
    const docAddr = makeDoc(rootAddr, addrFields[0]);
    assert.equal(hasOtpField(docAddr), false);
    assert.equal(fillOtp(docAddr, '482913').filled, false);
    assert.equal(addrSubmitted, false);
    assert.deepEqual(addrFields.map((f) => f.value), ['', '', '', '', '', '']);

    // 2. P0 #2: 6-field form with 1 middleInitial (maxLength=1) must NOT be treated as OTP group
    const rootMiddle = new StubElement();
    const middleForm = new StubElement();
    const middleFields = [
      new StubHTMLInputElement({ name: 'first', width: 180 }),
      new StubHTMLInputElement({ name: 'middleInitial', maxLength: 1, width: 40 }),
      new StubHTMLInputElement({ name: 'last', width: 180 }),
      new StubHTMLInputElement({ name: 'city', width: 180 }),
      new StubHTMLInputElement({ name: 'state', width: 180 }),
      new StubHTMLInputElement({ name: 'country', width: 180 }),
    ];
    middleForm.append(...middleFields);
    rootMiddle.append(middleForm);
    const docMiddle = makeDoc(rootMiddle, middleFields[1]);
    assert.equal(hasOtpField(docMiddle), false);
    assert.equal(fillOtp(docMiddle, '482913').filled, false);

    // 3. P0 #2: Compact type="number" cart quantities (no OTP cue) must NOT be filled
    const rootQty = new StubElement();
    const qtyBox = new StubElement();
    const qtyFields = Array.from({ length: 6 }, (_, idx) =>
      new StubHTMLInputElement({ name: `qty_${String(idx)}`, type: 'number', width: 48 }),
    );
    qtyBox.append(...qtyFields);
    rootQty.append(qtyBox);
    const docQty = makeDoc(rootQty);
    assert.equal(hasOtpField(docQty), false);
    assert.equal(fillOtp(docQty, '482913').filled, false);

    // 4. P1 #20: HARD_REJECT allows "expires in 5 minutes" & 3DS "Verify your card — enter SMS code"
    const rootExp = new StubElement();
    const expInput = new StubHTMLInputElement({
      name: 'otp',
      labels: [{ textContent: 'Enter your verification code (expires in 5 minutes)' }],
    });
    rootExp.append(expInput);
    const docExp = makeDoc(rootExp);
    assert.equal(hasOtpField(docExp), true);
    assert.equal(fillOtp(docExp, '482913', { autoSubmit: false }).filled, true);

    const root3ds = new StubElement();
    const input3ds = new StubHTMLInputElement({
      name: 'smsCode',
      labels: [{ textContent: 'Verify your card — enter SMS code' }],
    });
    root3ds.append(input3ds);
    const doc3ds = makeDoc(root3ds);
    assert.equal(hasOtpField(doc3ds), true);
    assert.equal(fillOtp(doc3ds, '482913', { autoSubmit: false }).filled, true);

    // 5. P1 #20: Tokenized autocomplete="section-login one-time-code" accepted
    const rootSec = new StubElement();
    const secInput = new StubHTMLInputElement({
      autocomplete: 'section-login one-time-code',
    });
    rootSec.append(secInput);
    const docSec = makeDoc(rootSec);
    assert.equal(hasOtpField(docSec), true);
    assert.equal(fillOtp(docSec, '482913', { autoSubmit: false }).filled, true);

    // 6. P1 #20: Masked type="password" 6-box PIN accepted, plain password still rejected
    const rootMasked = new StubElement();
    const maskedContainer = new StubElement();
    const maskedBoxes = Array.from({ length: 6 }, () =>
      new StubHTMLInputElement({ type: 'password', inputMode: 'numeric', maxLength: 1, width: 44 }),
    );
    maskedContainer.append(...maskedBoxes);
    rootMasked.append(maskedContainer);
    const docMasked = makeDoc(rootMasked);
    assert.equal(hasOtpField(docMasked), true);
    assert.equal(fillOtp(docMasked, '654321', { autoSubmit: false }).filled, true);
    assert.equal(maskedBoxes.map((b) => b.value).join(''), '654321');

    const rootLoginPw = new StubElement();
    const loginPw = new StubHTMLInputElement({ type: 'password', name: 'password' });
    rootLoginPw.append(loginPw);
    assert.equal(hasOtpField(makeDoc(rootLoginPw, loginPw)), false);

    // 7. P1 #20: Reject "Re-send", "Send a new code", "Try another way", and icon "×" with aria-label="Close"
    for (const btnAttrs of [
      { textContent: 'Re-send code' },
      { textContent: 'Send a new code' },
      { textContent: 'Try another way' },
      { textContent: '×', 'aria-label': 'Close' },
    ]) {
      const rootBtn = new StubElement();
      let submitted = false;
      const formObj = {
        isConnected: true,
        elements: [],
        addEventListener() {},
        removeEventListener() {},
        requestSubmit() {
          submitted = true;
        },
      };
      const inp = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: formObj,
      });
      const btn = new StubHTMLButtonElement(btnAttrs);
      formObj.elements = [inp, btn];
      rootBtn.append(inp, btn);
      const out = fillOtp(makeDoc(rootBtn, inp), '482913');
      assert.equal(out.filled, true);
      assert.equal(out.submitted, false, `Must not click ${JSON.stringify(btnAttrs)}`);
      assert.equal(submitted, false);
    }

    // 8. P1 #20: Focused 4-box PIN does NOT fall through to writeWhole on 6-digit code
    const rootMismatch = new StubElement();
    const pinContainer = new StubElement({ 'aria-label': 'Enter PIN' });
    const pinBoxes = Array.from({ length: 4 }, (_, idx) =>
      new StubHTMLInputElement({
        maxLength: -1,
        width: 44,
        'aria-label': `Digit ${String(idx + 1)}`,
      }),
    );
    pinContainer.append(...pinBoxes);
    rootMismatch.append(pinContainer);
    const mismatchOutcome = fillOtp(makeDoc(rootMismatch, pinBoxes[0]), '482913', {
      autoSubmit: false,
    });
    assert.equal(mismatchOutcome.filled, false);
    assert.deepEqual(pinBoxes.map((b) => b.value), ['', '', '', '']);

    // 9. P2 #4: Per-box Shadow DOM Web Component OTP widgets (<sl-input> x 6)
    const rootWc = new StubElement();
    const wcRow = new StubElement();
    const wcInputs = [];
    for (let i = 0; i < 6; i += 1) {
      const host = new StubElement({ 'aria-label': `Digit ${String(i + 1)}` });
      const sr = new StubShadowRoot(host);
      host.shadowRoot = sr;
      const inner = new StubHTMLInputElement({ maxLength: 1, width: 44 });
      sr.append(inner);
      wcRow.append(host);
      wcInputs.push(inner);
    }
    rootWc.append(wcRow);
    const docWc = makeDoc(rootWc);
    assert.equal(hasOtpField(docWc), true);
    assert.equal(fillOtp(docWc, '908172', { autoSubmit: false }).filled, true);
    assert.equal(wcInputs.map((b) => b.value).join(''), '908172');

    // 10. P2 #4: 0x0 hidden & inert submitters ignored so real Verify submitter works
    const rootHiddenSub = new StubElement();
    let realSubmitted = false;
    const hiddenForm = {
      isConnected: true,
      elements: [],
      _listeners: [],
      addEventListener(t, fn) {
        if (t === 'submit') this._listeners.push(fn);
      },
      removeEventListener() {},
      requestSubmit(submitter) {
        realSubmitted = submitter.textContent === 'Verify';
        for (const fn of this._listeners) fn();
      },
    };
    const hsInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: hiddenForm,
    });
    const zeroBtn = new StubHTMLButtonElement({ textContent: 'Ghost', width: 0, height: 0 });
    const inertBtn = new StubHTMLButtonElement({ textContent: 'Inert', inert: true });
    const verifyBtn = new StubHTMLButtonElement({ textContent: 'Verify' });
    hiddenForm.elements = [hsInput, zeroBtn, inertBtn, verifyBtn];
    rootHiddenSub.append(hsInput, zeroBtn, inertBtn, verifyBtn);
    const hsOutcome = fillOtp(makeDoc(rootHiddenSub, hsInput), '482913');
    assert.equal(hsOutcome.filled, true);
    assert.equal(hsOutcome.submitted, true);
    assert.equal(realSubmitted, true);

    // 11. P2 #4: Non-<form> SPA container clicks sole safe CTA (ignoring Resend)
    const rootSpa = new StubElement();
    const spaCard = new StubElement();
    const spaInput = new StubHTMLInputElement({ autocomplete: 'one-time-code' });
    const spaResend = new StubHTMLButtonElement({ type: 'button', textContent: 'Resend code' });
    const spaVerify = new StubHTMLButtonElement({ type: 'button', textContent: 'Verify' });
    spaCard.append(spaInput, spaResend, spaVerify);
    rootSpa.append(spaCard);
    const spaOutcome = fillOtp(makeDoc(rootSpa, spaInput), '482913');
    assert.equal(spaOutcome.filled, true);
    assert.equal(spaOutcome.submitted, true);
    assert.equal(spaVerify.clickedCount, 1);
    assert.equal(spaResend.clickedCount, 0);

    // 12. P3: Unfocused page prioritizes explicit autocomplete="one-time-code" over heuristic tel input
    const rootPrio = new StubElement();
    const otherTel = new StubHTMLInputElement({ type: 'tel', maxLength: 6 });
    const explicitOtp = new StubHTMLInputElement({ autocomplete: 'one-time-code' });
    rootPrio.append(otherTel, explicitOtp);
    const prioOutcome = fillOtp(makeDoc(rootPrio), '482913', { autoSubmit: false });
    assert.equal(prioOutcome.filled, true);
    assert.equal(explicitOtp.value, '482913');
    assert.equal(otherTel.value, '');

    // 13. findOtpAnchorElements returns unfilled single or multi-box OTP fields and [] once filled
    const rootSingle = new StubElement();
    const singleAnchor = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
    });
    rootSingle.append(singleAnchor);
    assert.deepEqual(findOtpAnchorElements(makeDoc(rootSingle)), [singleAnchor]);
    singleAnchor.value = '482913';
    assert.deepEqual(findOtpAnchorElements(makeDoc(rootSingle)), []);

    const rootGroup = new StubElement();
    const groupContainer = new StubElement();
    const boxes = Array.from(
      { length: 6 },
      () =>
        new StubHTMLInputElement({
          maxLength: 1,
          inputMode: 'numeric',
          width: 44,
        }),
    );
    groupContainer.append(...boxes);
    rootGroup.append(groupContainer);
    assert.equal(findOtpAnchorElements(makeDoc(rootGroup)).length, 6);
    for (const box of boxes) box.value = '1';
    assert.deepEqual(findOtpAnchorElements(makeDoc(rootGroup)), []);
  } finally {
    globalThis.Element = prevElement;
    globalThis.HTMLElement = prevHtmlElement;
    globalThis.HTMLInputElement = prevInput;
    globalThis.HTMLButtonElement = prevButton;
    globalThis.HTMLTextAreaElement = prevTextarea;
    globalThis.ShadowRoot = prevShadowRoot;
  }
});

test('fillOtp DOM write safety, Enter/submit suppression, inert Shadow DOM, password OTP, textarea, and anchor edges', () => {
  const prevElement = globalThis.Element;
  const prevHtmlElement = globalThis.HTMLElement;
  const prevInput = globalThis.HTMLInputElement;
  const prevButton = globalThis.HTMLButtonElement;
  const prevTextarea = globalThis.HTMLTextAreaElement;
  const prevShadowRoot = globalThis.ShadowRoot;

  class StubElement {
    constructor(attrs = {}) {
      this.id = attrs.id ?? '';
      this._attrs = attrs;
      this.parentNode = null;
      this.parentElement = null;
      this.children = [];
      this.shadowRoot = null;
      this.isConnected = true;
      this.inert = Boolean(attrs.inert);
      this.textContent = attrs.textContent ?? '';
      this.ownerDocument = null;
    }
    getAttribute(name) {
      return this._attrs[name] ?? null;
    }
    hasAttribute(name) {
      return name in this._attrs || (name === 'inert' && this.inert);
    }
    getRootNode() {
      let cur = this;
      while (cur.parentNode) cur = cur.parentNode;
      return cur;
    }
    append(...kids) {
      for (const kid of kids) {
        kid.parentNode = this;
        kid.parentElement = this instanceof StubShadowRoot ? null : this;
        this.children.push(kid);
      }
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children ?? []) {
          const isButtonQuery = selector.includes('button');
          if (
            selector === '*' ||
            (!isButtonQuery &&
              selector.includes('input') &&
              child instanceof StubHTMLInputElement) ||
            (selector.includes('textarea') &&
              child instanceof StubHTMLTextAreaElement) ||
            (isButtonQuery &&
              (child instanceof StubHTMLButtonElement ||
                child.getAttribute('role') === 'button' ||
                (child instanceof StubHTMLInputElement &&
                  (child.type === 'submit' || child.type === 'button'))))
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
  class StubShadowRoot extends StubElement {
    constructor(host) {
      super();
      this.host = host;
    }
  }
  class StubHTMLElement extends StubElement {
    constructor(attrs = {}) {
      super(attrs);
      this._width = attrs.width ?? 140;
      this._height = attrs.height ?? 32;
      this._visibility = attrs.visibility ?? 'visible';
      this.disabled = Boolean(attrs.disabled);
      this.clickedCount = 0;
    }
    getClientRects() {
      return [{ width: this._width, height: this._height }];
    }
    click() {
      this.clickedCount += 1;
    }
  }
  class StubHTMLButtonElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super(attrs);
      this.type = attrs.type ?? 'submit';
      this.value = attrs.value ?? '';
    }
  }
  class StubHTMLInputElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super(attrs);
      this.type = attrs.type ?? 'text';
      this.inputMode = attrs.inputMode ?? '';
      this.readOnly = false;
      this.maxLength = attrs.maxLength ?? -1;
      this.labels = attrs.labels ?? null;
      this._value = attrs.value ?? '';
      this._transform = attrs.transform ?? null;
      this.form = attrs.form ?? null;
      this.events = [];
      this._handlers = {};
    }
    get value() {
      return this._value;
    }
    set value(v) {
      this._value = this._transform ? this._transform(v) : v;
    }
    on(type, fn) {
      this._handlers[type] = fn;
    }
    dispatchEvent(event) {
      this.events.push(event.type);
      if (this._handlers[event.type]) this._handlers[event.type](event);
      return !event.defaultPrevented;
    }
  }
  class StubHTMLTextAreaElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super(attrs);
      this.readOnly = false;
      this.maxLength = attrs.maxLength ?? -1;
      this.labels = attrs.labels ?? null;
      this._value = attrs.value ?? '';
      this.form = null;
      this.events = [];
    }
    get value() {
      return this._value;
    }
    set value(v) {
      this._value = v;
    }
    dispatchEvent(event) {
      this.events.push(event.type);
      return true;
    }
  }
  class StubKeyboardEvent {
    constructor(type) {
      this.type = type;
      this.defaultPrevented = false;
    }
  }

  globalThis.Element = StubElement;
  globalThis.HTMLElement = StubHTMLElement;
  globalThis.HTMLInputElement = StubHTMLInputElement;
  globalThis.HTMLButtonElement = StubHTMLButtonElement;
  globalThis.HTMLTextAreaElement = StubHTMLTextAreaElement;
  globalThis.ShadowRoot = StubShadowRoot;

  const makeDoc = (root, active = null) => {
    const doc = {
      documentElement: root,
      body: root,
      activeElement: active,
      defaultView: {
        getComputedStyle: (el) => ({
          display: 'block',
          visibility: el?._visibility ?? 'visible',
        }),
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
        KeyboardEvent: StubKeyboardEvent,
      },
      getElementById: () => null,
      querySelectorAll: (sel) => root.querySelectorAll(sel),
    };
    const bindDoc = (node) => {
      node.ownerDocument = doc;
      if (node.shadowRoot) bindDoc(node.shadowRoot);
      for (const child of node.children ?? []) bindDoc(child);
    };
    bindDoc(root);
    return doc;
  };

  try {
    // 1. writeWhole: pre-filled different value refuses overwrite
    const rootPre = new StubElement();
    const preInp = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      value: '111111',
    });
    rootPre.append(preInp);
    assert.deepEqual(fillOtp(makeDoc(rootPre, preInp), '482913'), {
      filled: false,
      enter: false,
      submitted: false,
    });
    assert.equal(preInp.value, '111111');
    assert.deepEqual(preInp.events, []);

    // 2. writeWhole: already-filled exact match returns filled without re-dispatch or submit
    preInp.value = '482913';
    assert.deepEqual(fillOtp(makeDoc(rootPre, preInp), '482913'), {
      filled: true,
      enter: false,
      submitted: false,
    });
    assert.deepEqual(preInp.events, []);

    // 3. writeWhole: maxLength < code.length refused
    const rootShort = new StubElement();
    const shortInp = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      maxLength: 4,
    });
    rootShort.append(shortInp);
    assert.equal(fillOtp(makeDoc(rootShort, shortInp), '482913').filled, false);
    assert.equal(shortInp.value, '');

    // 4. writeWhole: mask-truncated write and fully rejected write never auto-submit
    const rootTrunc = new StubElement();
    const truncInp = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      transform: (v) => v.slice(0, 3),
    });
    rootTrunc.append(truncInp);
    assert.deepEqual(fillOtp(makeDoc(rootTrunc, truncInp), '482913'), {
      filled: true,
      enter: false,
      submitted: false,
    });
    const rootRej = new StubElement();
    const rejInp = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      transform: () => '',
    });
    rootRej.append(rejInp);
    assert.deepEqual(fillOtp(makeDoc(rootRej, rejInp), '482913'), {
      filled: false,
      enter: false,
      submitted: false,
    });

    // 5. writeGroup: pre-filled different value refuses; already exact match skips events
    const rootGrp = new StubElement();
    const grpContainer = new StubElement();
    const grpBoxes = Array.from({ length: 4 }, () =>
      new StubHTMLInputElement({ maxLength: 1, inputMode: 'numeric', width: 44 }),
    );
    grpContainer.append(...grpBoxes);
    rootGrp.append(grpContainer);
    grpBoxes[0].value = '9';
    assert.equal(fillOtp(makeDoc(rootGrp, grpBoxes[0]), '1234').filled, false);
    assert.deepEqual(grpBoxes.map((b) => b.value), ['9', '', '', '']);
    grpBoxes.forEach((b, i) => {
      b.value = '1234'[i];
      b.events = [];
    });
    assert.deepEqual(fillOtp(makeDoc(rootGrp, grpBoxes[0]), '1234'), {
      filled: true,
      enter: false,
      submitted: false,
    });
    assert.deepEqual(grpBoxes.flatMap((b) => b.events), []);

    // 6. writeGroup: mask-rejected digit box does not auto-submit
    const rootGrpRej = new StubElement();
    const grpRejContainer = new StubElement();
    const grpRejBoxes = Array.from({ length: 4 }, (_, i) =>
      new StubHTMLInputElement({
        maxLength: 1,
        inputMode: 'numeric',
        width: 44,
        transform: i === 2 ? () => '' : null,
      }),
    );
    grpRejContainer.append(...grpRejBoxes);
    rootGrpRej.append(grpRejContainer);
    assert.deepEqual(fillOtp(makeDoc(rootGrpRej, grpRejBoxes[0]), '1234'), {
      filled: true,
      enter: false,
      submitted: false,
    });

    // 7. pressEnter: keydown defaultPrevented skips keypress & suppresses requestSubmit
    const makeForm = (onSubmit = () => {}) => {
      const listeners = [];
      return {
        isConnected: true,
        elements: [],
        addEventListener(type, fn) {
          if (type === 'submit') listeners.push(fn);
        },
        removeEventListener(type, fn) {
          const idx = listeners.indexOf(fn);
          if (idx !== -1) listeners.splice(idx, 1);
        },
        fireSubmit() {
          for (const fn of [...listeners]) fn();
        },
        requestSubmit(submitter) {
          onSubmit(submitter);
          this.fireSubmit();
        },
      };
    };

    let reqCount = 0;
    const fDown = makeForm(() => {
      reqCount += 1;
    });
    const inpDown = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: fDown,
    });
    const btnDown = new StubHTMLButtonElement({ textContent: 'Verify' });
    fDown.elements = [inpDown, btnDown];
    inpDown.on('keydown', (e) => {
      e.defaultPrevented = true;
    });
    const rootDown = new StubElement();
    rootDown.append(inpDown, btnDown);
    assert.deepEqual(fillOtp(makeDoc(rootDown, inpDown), '482913'), {
      filled: true,
      enter: true,
      submitted: false,
    });
    assert.equal(inpDown.events.includes('keypress'), false);
    assert.equal(reqCount, 0);

    // 8. pressEnter: keypress defaultPrevented suppresses requestSubmit
    const fPress = makeForm(() => {
      reqCount += 1;
    });
    const inpPress = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: fPress,
    });
    const btnPress = new StubHTMLButtonElement({ textContent: 'Verify' });
    fPress.elements = [inpPress, btnPress];
    inpPress.on('keypress', (e) => {
      e.defaultPrevented = true;
    });
    const rootPress = new StubElement();
    rootPress.append(inpPress, btnPress);
    assert.deepEqual(fillOtp(makeDoc(rootPress, inpPress), '482913'), {
      filled: true,
      enter: true,
      submitted: false,
    });
    assert.equal(reqCount, 0);

    // 9. pressEnter: form submit event fired during Enter suppresses requestSubmit
    const fEnterSub = makeForm(() => {
      reqCount += 1;
    });
    const inpEnterSub = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: fEnterSub,
    });
    const btnEnterSub = new StubHTMLButtonElement({ textContent: 'Verify' });
    fEnterSub.elements = [inpEnterSub, btnEnterSub];
    inpEnterSub.on('keydown', () => {
      fEnterSub.fireSubmit();
    });
    const rootEnterSub = new StubElement();
    rootEnterSub.append(inpEnterSub, btnEnterSub);
    assert.deepEqual(fillOtp(makeDoc(rootEnterSub, inpEnterSub), '482913'), {
      filled: true,
      enter: true,
      submitted: false,
    });
    assert.equal(reqCount, 0);

    // 10. advance: requestSubmit() throwing returns submitted: false without crashing
    const fThrow = makeForm();
    fThrow.requestSubmit = () => {
      throw new Error('not connected');
    };
    const inpThrow = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: fThrow,
    });
    const btnThrow = new StubHTMLButtonElement({ textContent: 'Verify' });
    fThrow.elements = [inpThrow, btnThrow];
    const rootThrow = new StubElement();
    rootThrow.append(inpThrow, btnThrow);
    assert.deepEqual(fillOtp(makeDoc(rootThrow, inpThrow), '482913'), {
      filled: true,
      enter: true,
      submitted: false,
    });

    // 11. advance: 1 disabled + 1 enabled visible submitter treated as ambiguous
    let ambigReq = false;
    const fAmbig = makeForm(() => {
      ambigReq = true;
    });
    const inpAmbig = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: fAmbig,
    });
    const btnDisabled = new StubHTMLButtonElement({
      textContent: 'Verify',
      disabled: true,
    });
    const btnEnabled = new StubHTMLButtonElement({ textContent: 'Submit' });
    fAmbig.elements = [inpAmbig, btnDisabled, btnEnabled];
    const rootAmbig = new StubElement();
    rootAmbig.append(inpAmbig, btnDisabled, btnEnabled);
    assert.equal(fillOtp(makeDoc(rootAmbig, inpAmbig), '482913').submitted, false);
    assert.equal(ambigReq, false);

    // 12. findSingleContainerCta refuses 2 positive CTAs and refuses ambiguous extra button
    for (const buttons of [
      [
        new StubHTMLButtonElement({ type: 'button', textContent: 'Verify' }),
        new StubHTMLButtonElement({ type: 'button', textContent: 'Continue' }),
      ],
      [
        new StubHTMLButtonElement({ type: 'button', textContent: 'Verify' }),
        new StubHTMLButtonElement({ type: 'button', textContent: 'OK' }),
      ],
    ]) {
      const rootCta = new StubElement();
      const card = new StubElement();
      const inp = new StubHTMLInputElement({ autocomplete: 'one-time-code' });
      card.append(inp, ...buttons);
      rootCta.append(card);
      assert.equal(fillOtp(makeDoc(rootCta, inp), '482913').submitted, false);
      assert.deepEqual(buttons.map((b) => b.clickedCount), [0, 0]);
    }

    // 13. isInert across Shadow DOM host & visibility: collapse
    const rootInert = new StubElement();
    const inertHost = new StubElement({ inert: true });
    const inertSr = new StubShadowRoot(inertHost);
    inertHost.shadowRoot = inertSr;
    const inertInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
    });
    inertSr.append(inertInput);
    rootInert.append(inertHost);
    assert.equal(hasOtpField(makeDoc(rootInert)), false);

    const rootCollapse = new StubElement();
    const collapseInp = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      visibility: 'collapse',
    });
    rootCollapse.append(collapseInp);
    assert.equal(hasOtpField(makeDoc(rootCollapse)), false);

    // 14. isAllowedPasswordOtp rejects "password reset code"
    const rootPwReset = new StubElement();
    const pwResetInp = new StubHTMLInputElement({
      type: 'password',
      inputMode: 'numeric',
      maxLength: 6,
      labels: [{ textContent: 'Password reset code' }],
    });
    rootPwReset.append(pwResetInp);
    assert.equal(hasOtpField(makeDoc(rootPwReset, pwResetInp)), false);

    // 15. emptyWhole.length > 1 single STRONG_OTP_HINT tie-break
    const rootTie = new StubElement();
    const weakField = new StubHTMLInputElement({ type: 'tel', maxLength: 6 });
    const strongField = new StubHTMLInputElement({
      type: 'text',
      labels: [{ textContent: 'Enter your verification code' }],
    });
    rootTie.append(weakField, strongField);
    assert.equal(
      fillOtp(makeDoc(rootTie), '482913', { autoSubmit: false }).filled,
      true,
    );
    assert.equal(strongField.value, '482913');
    assert.equal(weakField.value, '');

    // 16. HTMLTextAreaElement OTP field
    const rootTa = new StubElement();
    const ta = new StubHTMLTextAreaElement({
      autocomplete: 'one-time-code',
    });
    rootTa.append(ta);
    const docTa = makeDoc(rootTa, ta);
    assert.equal(hasOtpField(docTa), true);
    assert.deepEqual(findOtpAnchorElements(docTa), [ta]);
    assert.equal(fillOtp(docTa, '482913', { autoSubmit: false }).filled, true);
    assert.equal(ta.value, '482913');

    // 17. findOtpAnchorElements: partial group stays anchored; focused filled single returns []
    const rootPartial = new StubElement();
    const partialContainer = new StubElement();
    const pBoxes = Array.from({ length: 4 }, () =>
      new StubHTMLInputElement({ maxLength: 1, inputMode: 'numeric', width: 44 }),
    );
    pBoxes[0].value = '1';
    pBoxes[1].value = '2';
    partialContainer.append(...pBoxes);
    rootPartial.append(partialContainer);
    assert.equal(findOtpAnchorElements(makeDoc(rootPartial, pBoxes[2])).length, 4);

    const rootFilledActive = new StubElement();
    const filledActive = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      value: '482913',
    });
    rootFilledActive.append(filledActive);
    assert.deepEqual(findOtpAnchorElements(makeDoc(rootFilledActive, filledActive)), []);

    // 18. Connected <form> with no native submit controls falls through to sole safe CTA button
    const rootFormCta = new StubElement();
    const formCtaContainer = new StubElement();
    const fakeNoSubmitForm = {
      isConnected: true,
      elements: [],
      addEventListener() {},
      removeEventListener() {},
      requestSubmit() {
        throw new Error('requestSubmit must not be called without native submitters');
      },
    };
    const formCtaInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: fakeNoSubmitForm,
    });
    const formCtaResend = new StubHTMLButtonElement({
      type: 'button',
      textContent: 'Resend code',
    });
    const formCtaVerify = new StubHTMLButtonElement({
      type: 'button',
      textContent: 'Verify',
    });
    fakeNoSubmitForm.elements = [formCtaInput, formCtaResend, formCtaVerify];
    formCtaContainer.append(formCtaInput, formCtaResend, formCtaVerify);
    rootFormCta.append(formCtaContainer);
    const formCtaOutcome = fillOtp(makeDoc(rootFormCta, formCtaInput), '482913');
    assert.equal(formCtaOutcome.filled, true);
    assert.equal(formCtaOutcome.submitted, true);
    assert.equal(formCtaVerify.clickedCount, 1);
    assert.equal(formCtaResend.clickedCount, 0);

    // 18b. Connected <form> with ambiguous, rejected, or disabled native submit controls
    // must NOT fall through to findSingleContainerCta.
    for (const submitBtns of [
      // resend-form?mode=ambiguous: "Resend code" + "Verify" submit buttons
      [
        { type: 'submit', textContent: 'Resend code' },
        { type: 'submit', textContent: 'Verify' },
      ],
      // Single disabled submit button inside a form
      [{ type: 'submit', textContent: 'Verify', disabled: true }],
      // Rejected submit button paired with a non-submit "Verify" button
      [
        { type: 'submit', textContent: 'Resend code' },
        { type: 'button', textContent: 'Verify' },
      ],
    ]) {
      const rootAmbigForm = new StubElement();
      const ambigContainer = new StubElement();
      let formSubmitted = false;
      const ambigForm = {
        isConnected: true,
        elements: [],
        addEventListener() {},
        removeEventListener() {},
        requestSubmit() {
          formSubmitted = true;
        },
      };
      const ambigInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: ambigForm,
      });
      const btns = submitBtns.map((attrs) => new StubHTMLButtonElement(attrs));
      ambigForm.elements = [ambigInput, ...btns];
      ambigContainer.append(ambigInput, ...btns);
      rootAmbigForm.append(ambigContainer);
      const ambigOutcome = fillOtp(makeDoc(rootAmbigForm, ambigInput), '773322');
      assert.equal(ambigOutcome.filled, true);
      assert.equal(
        ambigOutcome.submitted,
        false,
        `must not auto-submit ${JSON.stringify(submitBtns)}`,
      );
      assert.equal(formSubmitted, false);
      for (const btn of btns) {
        assert.equal(btn.clickedCount, 0);
      }
    }

    // 19. type="password" with current-password / new-password is rejected even with OTP hints or maxLength=1
    for (const ac of ['current-password', 'new-password', 'section-login current-password']) {
      const rootPm = new StubElement();
      const pmInput = new StubHTMLInputElement({
        type: 'password',
        autocomplete: ac,
        inputMode: 'numeric',
        maxLength: 6,
        labels: [{ textContent: 'Verification code' }],
      });
      rootPm.append(pmInput);
      const docPm = makeDoc(rootPm, pmInput);
      assert.equal(hasOtpField(docPm), false, `must reject autocomplete="${ac}"`);
      assert.equal(fillOtp(docPm, '482913', { autoSubmit: false }).filled, false);
    }
    // Single-char password manager boxes are also rejected
    const rootPmBoxes = new StubElement();
    const pmBoxContainer = new StubElement();
    const pmBoxes = Array.from({ length: 6 }, () =>
      new StubHTMLInputElement({
        type: 'password',
        autocomplete: 'current-password',
        maxLength: 1,
        width: 44,
      }),
    );
    pmBoxContainer.append(...pmBoxes);
    rootPmBoxes.append(pmBoxContainer);
    assert.equal(hasOtpField(makeDoc(rootPmBoxes, pmBoxes[0])), false);
    // Explicit one-time-code still overrides password type
    const rootExplicitPw = new StubElement();
    const explicitPw = new StubHTMLInputElement({
      type: 'password',
      autocomplete: 'one-time-code',
    });
    rootExplicitPw.append(explicitPw);
    assert.equal(hasOtpField(makeDoc(rootExplicitPw, explicitPw)), true);
  } finally {
    globalThis.Element = prevElement;
    globalThis.HTMLElement = prevHtmlElement;
    globalThis.HTMLInputElement = prevInput;
    globalThis.HTMLButtonElement = prevButton;
    globalThis.HTMLTextAreaElement = prevTextarea;
    globalThis.ShadowRoot = prevShadowRoot;
  }
});
