import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  extractMagicLink,
  extractMagicLinkFromAnchors,
  isSafeMagicLink,
  magicLinkHost,
  submitMagicLinkPage,
} from '../dist-test/magic-link.mjs';

test('isSafeMagicLink enforces https without credentials', () => {
  assert.equal(isSafeMagicLink('https://app.example.com/auth?t=abc'), true);
  assert.equal(isSafeMagicLink('http://app.example.com/auth?t=abc'), false);
  assert.equal(
    isSafeMagicLink('https://user:pass@app.example.com/auth'),
    false,
  );
  assert.equal(isSafeMagicLink('javascript:alert(1)'), false);
  assert.equal(isSafeMagicLink(''), false);
});

test('extractMagicLink pulls sign-in links from HTML anchors and skips noise URLs', () => {
  const html = `
    <p>Follow us on <a href="https://twitter.com/acme">Twitter</a></p>
    <p>Click to sign in: <a href="https://auth.acme.example/magic-login?token=xyz987654321&amp;next=%2F">Sign in to Acme</a></p>
    <p><a href="https://acme.example/unsubscribe?u=1">Unsubscribe</a></p>
  `;
  assert.equal(
    extractMagicLink('', html),
    'https://auth.acme.example/magic-login?token=xyz987654321&next=%2F',
  );
  assert.equal(
    magicLinkHost(
      'https://auth.acme.example/magic-login?token=xyz987654321&next=%2F',
    ),
    'auth.acme.example',
  );
});

test('extractMagicLinkFromAnchors extracts sign-in links from parsed anchor candidates', () => {
  assert.equal(
    extractMagicLinkFromAnchors([
      {
        href: 'https://acme.example/unsubscribe',
        text: 'Unsubscribe',
      },
      {
        href: 'https://auth.acme.example/callback?code=magic-987654',
        text: 'Continue to Acme',
      },
    ]),
    'https://auth.acme.example/callback?code=magic-987654',
  );
});

test('extractMagicLink falls back to plain-text URLs with auth intent', () => {
  const text =
    'Click here to sign in to Notion: https://www.notion.so/login/magic-link-abcdef123456.';
  assert.equal(
    extractMagicLink(text),
    'https://www.notion.so/login/magic-link-abcdef123456',
  );

  assert.equal(
    extractMagicLink('Read our blog post at https://acme.example/blog/welcome'),
    null,
  );
});

test('submitMagicLinkPage clicks a unique confirmation control and refuses ambiguous or password pages', () => {
  const prevHtmlElement = globalThis.HTMLElement;
  class StubHTMLElement {
    constructor(label, { type = '', disabled = false, visible = true } = {}) {
      this.textContent = label;
      this.innerText = label;
      this.type = type;
      this.disabled = disabled;
      this._visible = visible;
      this.clickedCount = 0;
      this.shadowRoot = null;
      this.ownerDocument = null;
    }
    hasAttribute(name) {
      return name === 'disabled' && this.disabled;
    }
    getAttribute() {
      return '';
    }
    getClientRects() {
      return this._visible ? [{ width: 100, height: 40 }] : [];
    }
    click() {
      this.clickedCount += 1;
    }
  }
  globalThis.HTMLElement = StubHTMLElement;

  try {
    const view = {
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    };
    const confirmBtn = new StubHTMLElement('Confirm sign in');
    const cancelBtn = new StubHTMLElement('Cancel');
    const makeDoc = (buttons, passwords = []) => {
      const doc = {
        defaultView: view,
        querySelectorAll(selector) {
          if (selector === 'input[type="password"]') return passwords;
          if (selector.includes('button')) return buttons;
          return [];
        },
      };
      for (const el of [...buttons, ...passwords]) el.ownerDocument = doc;
      return doc;
    };

    const res = submitMagicLinkPage(makeDoc([cancelBtn, confirmBtn]));
    assert.deepEqual(res, { clicked: true, label: 'Confirm sign in' });
    assert.equal(confirmBtn.clickedCount, 1);
    assert.equal(cancelBtn.clickedCount, 0);

    // Refuses ambiguous two-confirm page
    const btnA = new StubHTMLElement('Sign in');
    const btnB = new StubHTMLElement('Continue');
    assert.equal(submitMagicLinkPage(makeDoc([btnA, btnB])).clicked, false);
    assert.equal(btnA.clickedCount, 0);

    // Refuses when password field is visible
    const pw = new StubHTMLElement('', { type: 'password' });
    const btnC = new StubHTMLElement('Sign in');
    assert.equal(submitMagicLinkPage(makeDoc([btnC], [pw])).clicked, false);
    assert.equal(btnC.clickedCount, 0);
  } finally {
    globalThis.HTMLElement = prevHtmlElement;
  }
});
