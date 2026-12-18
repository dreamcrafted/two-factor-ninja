import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fillOtp, shouldRequestSubmit } from '../dist-test/fill-otp.mjs';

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
