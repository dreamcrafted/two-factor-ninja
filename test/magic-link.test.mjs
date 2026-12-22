import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractCode } from '../dist-test/extract-code.mjs';
import {
  extractMagicLink,
  extractMagicLinkFromAnchors,
  extractMagicLinkFromRoot,
  findMagicLinkWaitAnchor,
  hasMagicLinkWaitPrompt,
  isMagicLinkWaitText,
  isSafeMagicLink,
  magicLinkHost,
  shannonEntropy,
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

test('extractMagicLink supports domains containing x.com, query params with settings, ranking, and linear HTML scanning', () => {
  assert.equal(
    extractMagicLink('Sign in: https://www.dropbox.com/login/magic?token=abc123456'),
    'https://www.dropbox.com/login/magic?token=abc123456',
  );
  assert.equal(
    extractMagicLink('Sign in: https://www.netflix.com/login?nftoken=abc123456'),
    'https://www.netflix.com/login?nftoken=abc123456',
  );
  assert.equal(
    extractMagicLink('Sign in: https://dashboard.brex.com/auth/magic?token=abc123456'),
    'https://dashboard.brex.com/auth/magic?token=abc123456',
  );
  assert.equal(
    extractMagicLink('Sign in: https://auth.acme.com/magic?token=abc123456&next=/settings'),
    'https://auth.acme.com/magic?token=abc123456&next=/settings',
  );
  // Logo link near auth text must not beat the real magic link.
  const logoAndMagic =
    '<a href="https://acme.example/">Acme</a><p>Click below to sign in to Acme:</p>' +
    '<a href="https://auth.acme.example/magic?token=REALTOKEN12345">Sign in</a>';
  assert.equal(
    extractMagicLink('', logoAndMagic),
    'https://auth.acme.example/magic?token=REALTOKEN12345',
  );
  // Must parse href rather than data-href and preserve trailing dot in quoted HTML href.
  const dataHrefHtml =
    '<a href="https://auth.acme.example/magic?token=eyJabc.def." data-href="https://tracker.example/auth?token=WRONG12345">Sign in</a>';
  assert.equal(
    extractMagicLink('', dataHrefHtml),
    'https://auth.acme.example/magic?token=eyJabc.def.',
  );
  // Unclosed anchors must run in linear time without freezing.
  const start = Date.now();
  assert.equal(extractMagicLink('', '<a href="https://a">'.repeat(20_000)), null);
  assert.ok(Date.now() - start < 500);
});

test('isMagicLinkWaitText and hasMagicLinkWaitPrompt recognize email magic-link waiting screens without false positives', () => {
  assert.equal(
    isMagicLinkWaitText('We sent a link to your email, click it to login.'),
    true,
  );
  assert.equal(
    isMagicLinkWaitText('Check your inbox! We emailed you a magic link to sign in.'),
    true,
  );
  assert.equal(
    isMagicLinkWaitText('Check your email. Click the sign-in link we sent to alice@acme.com.'),
    true,
  );
  assert.equal(
    isMagicLinkWaitText('A temporary login link has been sent to your email address.'),
    true,
  );
  assert.equal(
    isMagicLinkWaitText('Send me a magic link'),
    false,
  );
  assert.equal(
    isMagicLinkWaitText('Sign in with email or password'),
    false,
  );
  assert.equal(
    isMagicLinkWaitText('Check your email preferences to manage weekly digest links.'),
    false,
  );

  const prevHtmlElement = globalThis.HTMLElement;
  class StubHTMLElement {
    constructor(text, visible = true) {
      this.textContent = text;
      this.disabled = false;
      this._visible = visible;
    }
    getAttribute() {
      return null;
    }
    hasAttribute() {
      return false;
    }
    getClientRects() {
      return this._visible ? [{ width: 200, height: 24 }] : [];
    }
  }
  globalThis.HTMLElement = StubHTMLElement;
  try {
    const makeDoc = (blocks, passwords = []) => {
      const doc = {
        defaultView: {
          getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
        },
        querySelectorAll(selector) {
          if (selector.includes('password')) return passwords;
          return blocks;
        },
      };
      for (const el of [...blocks, ...passwords]) el.ownerDocument = doc;
      return doc;
    };

    assert.equal(
      hasMagicLinkWaitPrompt(
        makeDoc([
          new StubHTMLElement('Check your email'),
          new StubHTMLElement('We sent a sign-in link to you@example.com.'),
        ]),
      ),
      true,
    );
    // Password login screen is NOT a waiting screen.
    assert.equal(
      hasMagicLinkWaitPrompt(
        makeDoc(
          [
            new StubHTMLElement('Check your email'),
            new StubHTMLElement('We sent a sign-in link to you@example.com.'),
          ],
          [new StubHTMLElement('')],
        ),
      ),
      false,
    );
  } finally {
    globalThis.HTMLElement = prevHtmlElement;
  }
});

test('P1 #1: rejects destructive/security-alert links, bare continue-to, and score-1 around-only links', () => {
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.com/session/revoke?token=abc123456">Lock account</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.com/auth/deny?token=abc123456">Deny sign in</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.com/auth/logout?token=abc123456">Sign out</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.com/auth/reset?token=abc123456">Reset password</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.com/auth/verify?token=abc123456">Not me</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<p>New sign in from Chrome. <a href="https://acme.com/security">Review activity</a></p>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<p>Continue to <a href="https://shop.com/orders/12345">track your shipment</a></p>',
    ),
    null,
  );
  // Score-1 around-only link must never be returned.
  assert.equal(
    extractMagicLink(
      '',
      '<p>Sign in to Acme</p><a href="https://acme.com/">Acme</a>',
    ),
    null,
  );
});

test('P1 #18c: submitMagicLinkPage blocks checkbox/radio/select/contenteditable and refuses bare Continue', () => {
  const prevHtmlElement = globalThis.HTMLElement;
  class StubEl {
    constructor(label, { tagName = 'BUTTON', type = '', attrs = {} } = {}) {
      this.textContent = label;
      this.innerText = label;
      this.tagName = tagName;
      this.type = type;
      this._attrs = attrs;
      this.disabled = false;
      this.clickedCount = 0;
      this.shadowRoot = null;
      this.ownerDocument = null;
    }
    hasAttribute(name) {
      return name in this._attrs;
    }
    getAttribute(name) {
      return this._attrs[name] ?? '';
    }
    getClientRects() {
      return [{ width: 100, height: 36 }];
    }
    click() {
      this.clickedCount += 1;
    }
  }
  globalThis.HTMLElement = StubEl;
  try {
    const view = {
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    };
    const makeDoc = (buttons, blockers = []) => {
      const doc = {
        defaultView: view,
        querySelectorAll(selector) {
          if (selector.includes('select') || selector.includes('contenteditable')) {
            return blockers;
          }
          if (selector === 'input[type="password"]') return [];
          if (selector.includes('button')) return buttons;
          return [];
        },
      };
      for (const el of [...buttons, ...blockers]) el.ownerDocument = doc;
      return doc;
    };

    // Bare "Continue" alone is refused
    const cont = new StubEl('Continue');
    assert.equal(submitMagicLinkPage(makeDoc([cont])).clicked, false);
    assert.equal(cont.clickedCount, 0);

    // Checkbox / radio / select / contenteditable block even auth-specific "Sign in"
    for (const blocker of [
      new StubEl('', { tagName: 'INPUT', type: 'checkbox' }),
      new StubEl('', { tagName: 'INPUT', type: 'radio' }),
      new StubEl('', { tagName: 'SELECT' }),
      new StubEl('', { tagName: 'DIV', attrs: { contenteditable: 'true' } }),
    ]) {
      const btn = new StubEl('Sign in');
      assert.equal(submitMagicLinkPage(makeDoc([btn], [blocker])).clicked, false);
      assert.equal(btn.clickedCount, 0);
    }
  } finally {
    globalThis.HTMLElement = prevHtmlElement;
  }
});

test('P2 #3b-c: hardened HTML anchor scanner, entity decoding, open-redirect/IP/control-char checks, wait prompts, and iframe fallback', () => {
  // Control chars & loopback/private IPs rejected by isSafeMagicLink; >2048 JWT allowed up to 4096
  assert.equal(
    isSafeMagicLink('https://auth.acme.com/lo\ngin?token=abc'),
    false,
  );
  assert.equal(
    isSafeMagicLink('https://127.0.0.1:8443/magic?token=abc123456'),
    false,
  );
  assert.equal(
    isSafeMagicLink('https://localhost/magic?token=abc123456'),
    false,
  );
  assert.equal(
    isSafeMagicLink('https://192.168.1.10/magic?token=abc123456'),
    false,
  );
  const longJwt = `https://auth.acme.com/magic?token=${'a'.repeat(2400)}`;
  assert.equal(isSafeMagicLink(longJwt), true);

  // `>` inside quoted attribute, unquoted href, `&#38;` / `&#x26;`, `<img alt="Sign in">`, `[url]` trailing `]`
  assert.equal(
    extractMagicLink(
      '',
      '<a title="Click -> Sign in" href="https://auth.acme.com/magic?token=abc123456789">Sign in</a>',
    ),
    'https://auth.acme.com/magic?token=abc123456789',
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href=https://auth.acme.com/magic?token=abc123456789>Sign in</a>',
    ),
    'https://auth.acme.com/magic?token=abc123456789',
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://auth.acme.com/magic?token=abc123&#38;email=a@b.com&#x26;next=/home">Sign in</a>',
    ),
    'https://auth.acme.com/magic?token=abc123&email=a@b.com&next=/home',
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2"><img alt="Sign in to Acme" src="btn.png"></a>',
    ),
    'https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2',
  );
  assert.equal(
    extractMagicLink('Sign in: [https://auth.acme.com/magic?token=abc123456]'),
    'https://auth.acme.com/magic?token=abc123456',
  );

  // Open redirect rejected; ESP click-tracker beats help.acme.com footer; HTML score-1 does not preempt text score-3
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://www.google.com/url?q=https://evil.com/phish&amp;auth=1">Sign in</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2">Sign in to Acme</a>' +
        '<a href="https://help.acme.com/articles/login-security?utm_source=email">Security help</a>',
    ),
    'https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2',
  );
  assert.equal(
    extractMagicLink(
      'Sign in: https://auth.acme.com/magic?token=REALTEXTTOKEN123',
      '<p>Sign in to Acme</p><a href="https://acme.com/">Acme</a>',
    ),
    'https://auth.acme.com/magic?token=REALTEXTTOKEN123',
  );

  // Curly apostrophe, "Magic link sent!", "We sent an email with a link to sign in."
  assert.equal(
    isMagicLinkWaitText('We\u2019ve sent a sign-in link to alice@acme.com'),
    true,
  );
  assert.equal(
    isMagicLinkWaitText('We sent an email with a link to sign in.'),
    true,
  );
  assert.equal(isMagicLinkWaitText('Magic link sent!'), true);

  // extractMagicLinkFromRoot reads plain-text magic links inside same-origin iframe contentDocument
  const iframeStub = {
    tagName: 'IFRAME',
    shadowRoot: null,
    contentDocument: {
      body: {
        textContent:
          'Sign in here: https://auth.acme.example/magic?token=IFRAMEPLAIN12345',
      },
      querySelectorAll: () => [],
    },
  };
  const rootStub = {
    textContent: '',
    querySelectorAll(sel) {
      if (sel === '*') return [iframeStub];
      return [];
    },
  };
  assert.equal(
    extractMagicLinkFromRoot(rootStub),
    'https://auth.acme.example/magic?token=IFRAMEPLAIN12345',
  );

  // hasMagicLinkWaitPrompt handles Tailwind leaf <div> cards, Shadow DOM, and portals past 30 nodes
  const prevHtmlElement = globalThis.HTMLElement;
  class WaitStubEl {
    constructor(text, { children = [], shadowRoot = null } = {}) {
      this.textContent = text;
      this.children = children;
      this.shadowRoot = shadowRoot;
      this.disabled = false;
      this.ownerDocument = null;
    }
    getAttribute() {
      return null;
    }
    hasAttribute() {
      return false;
    }
    getClientRects() {
      return [{ width: 200, height: 24 }];
    }
  }
  globalThis.HTMLElement = WaitStubEl;
  try {
    const view = {
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    };
    const fillers = Array.from({ length: 35 }, (_, i) => new WaitStubEl(`Paragraph ${String(i)}`));
    const portal = new WaitStubEl('We\u2019ve sent a sign-in link to alice@acme.com');
    const portalDoc = {
      defaultView: view,
      querySelectorAll(sel) {
        if (sel.includes('password')) return [];
        if (sel.includes('h1')) return [...fillers, portal];
        return [];
      },
    };
    for (const el of [...fillers, portal]) el.ownerDocument = portalDoc;
    assert.equal(hasMagicLinkWaitPrompt(portalDoc), true);
    assert.equal(findMagicLinkWaitAnchor(portalDoc), portal);

    const divCard = new WaitStubEl('Magic link sent!');
    const divDoc = {
      defaultView: view,
      querySelectorAll(sel) {
        if (sel === 'div, span') return [divCard];
        return [];
      },
    };
    divCard.ownerDocument = divDoc;
    assert.equal(hasMagicLinkWaitPrompt(divDoc), true);
    assert.equal(findMagicLinkWaitAnchor(divDoc), divCard);

    const shadowLeaf = new WaitStubEl('We sent an email with a link to sign in.');
    const shadowHost = new WaitStubEl('', {
      shadowRoot: {
        querySelectorAll(sel) {
          if (sel === 'div, span') return [shadowLeaf];
          return [];
        },
      },
    });
    const shadowDoc = {
      defaultView: view,
      querySelectorAll(sel) {
        if (sel === '*') return [shadowHost];
        return [];
      },
    };
    shadowHost.ownerDocument = shadowDoc;
    shadowLeaf.ownerDocument = shadowDoc;
    assert.equal(hasMagicLinkWaitPrompt(shadowDoc), true);
    assert.equal(findMagicLinkWaitAnchor(shadowDoc), shadowLeaf);

    const pwInput = new WaitStubEl('');
    const pwDoc = {
      defaultView: view,
      querySelectorAll(sel) {
        if (sel.includes('password')) return [pwInput];
        if (sel.includes('h1')) return [portal];
        return [];
      },
    };
    pwInput.ownerDocument = pwDoc;
    assert.equal(findMagicLinkWaitAnchor(pwDoc), null);
  } finally {
    globalThis.HTMLElement = prevHtmlElement;
  }
});

test('extractMagicLink rejects random tracker signatures, wrapped unsubscribe URLs, webmail proxies, and auth substrings', () => {
  // SES/Reddit click-tracker URL whose random Base64 signature contains sso/auth/token
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://click.redditmail.com/CL0/https:%2F%2Fwww.reddit.com%2Fr%2Fzen_browser%2Fcomments%2F1you65w%2Fthread%2F/1/010001a291b6c06c/AbCdSsO123auth456token=452">View Reply</a>',
    ),
    null,
  );
  // Percent-encoded unsubscribe path inside a click tracker
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://click.redditmail.com/CL0/https:%2F%2Fwww.reddit.com%2Fmail%2Funsubscribe%2F1qqwyp7qh5?token=abc123456">Unsubscribe</a>',
    ),
    null,
  );
  // Webmail asset/image proxy URLs
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://www.fastmailusercontent.com/imageproxy?url=https%3A%2F%2Fexample.com%2Flogo.png&amp;token=abcdef123456">View</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://ci3.googleusercontent.com/meips/ADKq_token_sso=s0-d-e1-ft">View</a>',
    ),
    null,
  );
  // Non-auth path segments that merely contain auth substrings
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://example.com/author/jane-doe-1234567890">Read bio</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://example.com/blossom-festival-2026?utm_source=email">Festival info</a>',
    ),
    null,
  );
});

test('extractMagicLink rejects GitHub Actions CI emails, login return_to redirects, and URL-only links without auth intent', () => {
  const ciSubject = '[dreamcrafted/two-factor-ninja-app] Run failed: ci - main (7c03fe1)';
  const ciHtml = `
    <p>[dreamcrafted/two-factor-ninja-app] ci workflow run</p>
    <p>Commit message: add sign-in link indicator</p>
    <a href="https://github.com/dreamcrafted/two-factor-ninja-app/actions/runs/50652774944">View results</a>
    <a href="https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fdreamcrafted%2Ftwo-factor-ninja-app%2Factions%2Fruns%2F50652774944">View workflow</a>
    <a href="https://github.com/notifications/unsubscribe-auth/ABCDEF1234567890TOKEN">Unsubscribe</a>
    <a href="https://github.com/notifications/unsubscribe_via_email/ABCDEF1234567890">Manage notifications</a>
  `;
  assert.equal(extractMagicLink(ciSubject, ciHtml), null);

  // Non-auth email with auth-like URL and non-auth anchor text
  assert.equal(
    extractMagicLink(
      'Your monthly billing invoice is ready.',
      '<p>Thanks for your payment.</p><a href="https://app.example.com/auth/callback?token=abc123456">View invoice</a>',
    ),
    null,
  );

  // Legitimate sign-in email with generic anchor text still matches via message-level intent
  assert.equal(
    extractMagicLink(
      'Your sign-in link is ready.',
      '<p>Your sign-in link is ready.</p><a href="https://auth.acme.example/magic?token=xyz123456">Click here</a>',
    ),
    'https://auth.acme.example/magic?token=xyz123456',
  );
});

test('extractMagicLinkFromAnchors handles fromDom entity handling, intent gating, and fallbackText score precedence', () => {
  const ampAnchor = {
    href: 'https://auth.acme.example/magic?token=abc123&amp;state=1',
    text: 'Sign in',
  };
  assert.equal(
    extractMagicLinkFromAnchors([ampAnchor], '', { fromDom: true }),
    'https://auth.acme.example/magic?token=abc123&amp;state=1',
  );
  assert.equal(
    extractMagicLinkFromAnchors([ampAnchor], '', { fromDom: false }),
    'https://auth.acme.example/magic?token=abc123&state=1',
  );

  // fallbackText without auth intent suppresses URL-only anchors
  assert.equal(
    extractMagicLinkFromAnchors(
      [
        {
          href: 'https://auth.acme.example/magic?token=abc123456',
          text: 'View details',
        },
      ],
      'Your monthly billing statement is ready.',
    ),
    null,
  );

  // fallbackText (score 3) beats score-2 anchor (and plain non-opaque anchor), but NOT score-3 anchor
  assert.equal(
    extractMagicLinkFromAnchors(
      [{ href: 'https://acme.example/go', text: 'Sign in' }],
      'Use this sign-in link: https://auth.acme.example/magic?token=fallback123',
    ),
    'https://auth.acme.example/magic?token=fallback123',
  );
  assert.equal(
    extractMagicLinkFromAnchors(
      [
        {
          href: 'https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2',
          text: 'Sign in',
        },
      ],
      'Use this sign-in link: https://auth.acme.example/magic?token=fallback123',
    ),
    'https://auth.acme.example/magic?token=fallback123',
  );
  assert.equal(
    extractMagicLinkFromAnchors(
      [
        {
          href: 'https://auth.acme.example/magic?token=anchor123',
          text: 'Click here',
        },
      ],
      'Use this sign-in link: https://auth.acme.example/magic?token=fallback123',
    ),
    'https://auth.acme.example/magic?token=anchor123',
  );
});

test('isOpenRedirect, malformed %2f pathname, path-only segment length, aroundText rescue, and isSafeMagicLink bounds', () => {
  // Open redirect: cross-host rejected, same-host allowed, non-q params, malformed target rejected
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.example/redirect?url=https://evil.example/phish&amp;token=123">Sign in</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.example/redir?redirect_uri=https://evil.example/cb&amp;token=123">Sign in</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.example/out?next=https://evil.example/home&amp;token=123">Sign in</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.example/redirect?url=https://[bad&amp;token=123">Sign in</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://acme.example/redirect?url=https://acme.example/home&amp;token=abc123456">Sign in</a>',
    ),
    'https://acme.example/redirect?url=https://acme.example/home&token=abc123456',
  );

  // Malformed %2f percent-encoding does not throw
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://click.example.com/CL0/https:%2f%2f%E0%A4%A/auth?token=abc123456">Sign in</a>',
    ),
    'https://click.example.com/CL0/https:%2f%2f%E0%A4%A/auth?token=abc123456',
  );

  // Path-only auth URL requires segment.length >= 10 when no auth query params exist
  assert.equal(
    extractMagicLinkFromAnchors(
      [
        {
          href: 'https://auth.acme.example/login',
          text: 'Click here',
        },
      ],
      'Your sign-in link is ready.',
    ),
    null,
  );
  assert.equal(
    extractMagicLinkFromAnchors(
      [
        {
          href: 'https://auth.acme.example/sign-in-x',
          text: 'Click here',
        },
      ],
      'Your sign-in link is ready.',
    ),
    null,
  );
  assert.equal(
    extractMagicLinkFromAnchors(
      [
        {
          href: 'https://auth.acme.example/sign-in-ok',
          text: 'Click here',
        },
      ],
      'Your sign-in link is ready.',
    ),
    null,
  );
  assert.equal(
    extractMagicLinkFromAnchors(
      [
        {
          href: 'https://auth.acme.example/sign-in-ok987654',
          text: 'Click here',
        },
      ],
      'Your sign-in link is ready.',
    ),
    'https://auth.acme.example/sign-in-ok987654',
  );

  // allowUrlOnly=false rescued by AUTH_TEXT.test(aroundText)
  assert.equal(
    extractMagicLinkFromAnchors(
      [
        {
          href: 'https://auth.acme.example/magic?token=rescued123',
          text: 'Open',
          around: 'Click to sign in to Acme',
        },
      ],
      'Weekly digest',
    ),
    'https://auth.acme.example/magic?token=rescued123',
  );

  // isSafeMagicLink: 0.0.0.0, length 4096/4097, control chars, IPv4-mapped loopback IPv6
  assert.equal(isSafeMagicLink('https://0.0.0.0/magic?token=abc'), false);
  assert.equal(
    isSafeMagicLink('https://[::ffff:127.0.0.1]/magic?token=abc'),
    false,
  );
  assert.equal(isSafeMagicLink('https://auth.acme.com/a\rb?token=1'), false);
  assert.equal(isSafeMagicLink('https://auth.acme.com/a\tb?token=1'), false);
  assert.equal(isSafeMagicLink('https://auth.acme.com/a\x7fb?token=1'), false);
  const basePrefix = 'https://auth.acme.com/magic?token=';
  assert.equal(
    isSafeMagicLink(basePrefix + 'a'.repeat(4096 - basePrefix.length)),
    true,
  );
  assert.equal(
    isSafeMagicLink(basePrefix + 'a'.repeat(4097 - basePrefix.length)),
    false,
  );
});

test('extractMagicLinkFromRoot catches cross-origin iframe SecurityError and uses aria-label/title fallback', () => {
  const crossOriginFrame = {
    tagName: 'IFRAME',
    shadowRoot: null,
    get contentDocument() {
      throw new Error('SecurityError: blocked cross-origin frame');
    },
  };
  const makeAnchor = (href, attrs) => ({
    textContent: '',
    parentElement: { textContent: '' },
    querySelectorAll: () => [],
    getAttribute: (name) => (name === 'href' ? href : (attrs[name] ?? null)),
  });
  const ariaAnchor = makeAnchor('https://auth.acme.example/magic?token=aria123', {
    'aria-label': 'Sign in to Acme',
  });
  const titleAnchor = makeAnchor(
    'https://auth.acme.example/magic?token=title123',
    { title: 'Log in to Acme' },
  );

  const rootAria = {
    textContent: '',
    querySelectorAll(sel) {
      if (sel === 'a[href]') return [ariaAnchor];
      if (sel === '*') return [crossOriginFrame];
      return [];
    },
  };
  assert.equal(
    extractMagicLinkFromRoot(rootAria),
    'https://auth.acme.example/magic?token=aria123',
  );

  const rootTitle = {
    textContent: '',
    querySelectorAll(sel) {
      if (sel === 'a[href]') return [titleAnchor];
      if (sel === '*') return [crossOriginFrame];
      return [];
    },
  };
  assert.equal(
    extractMagicLinkFromRoot(rootTitle),
    'https://auth.acme.example/magic?token=title123',
  );
});

test('submitMagicLinkPage handles aria-disabled, contenteditable variants, hasOtpField block, 2 confirms, and Shadow DOM blocker', () => {
  const prevHtmlElement = globalThis.HTMLElement;
  const prevInput = globalThis.HTMLInputElement;
  const prevTextarea = globalThis.HTMLTextAreaElement;
  class StubEl {
    constructor(
      label,
      { tagName = 'BUTTON', type = '', attrs = {}, shadowRoot = null } = {},
    ) {
      this.textContent = label;
      this.innerText = label;
      this.tagName = tagName;
      this.type = type;
      this.inputMode = '';
      this.readOnly = false;
      this.maxLength = -1;
      this.labels = null;
      this.id = attrs.id ?? '';
      this._attrs = attrs;
      this.disabled = false;
      this.clickedCount = 0;
      this.shadowRoot = shadowRoot;
      this.parentElement = null;
      this.ownerDocument = null;
    }
    hasAttribute(name) {
      return name in this._attrs;
    }
    getAttribute(name) {
      return this._attrs[name] ?? null;
    }
    getClientRects() {
      return [{ width: 100, height: 36 }];
    }
    click() {
      this.clickedCount += 1;
    }
  }
  class StubInput extends StubEl {
    constructor(attrs = {}) {
      super('', { tagName: 'INPUT', type: attrs.type ?? 'text', attrs });
    }
  }
  class StubTextArea extends StubEl {}
  globalThis.HTMLElement = StubEl;
  globalThis.HTMLInputElement = StubInput;
  globalThis.HTMLTextAreaElement = StubTextArea;
  try {
    const view = {
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    };
    const makeDoc = (buttons, { blockers = [], all = [], inputs = [] } = {}) => {
      const doc = {
        activeElement: null,
        defaultView: view,
        getElementById: () => null,
        querySelectorAll(selector) {
          if (selector === 'input, textarea') return inputs;
          if (
            selector.includes('select') ||
            selector.includes('contenteditable')
          ) {
            return blockers;
          }
          if (selector === 'input[type="password"]') return [];
          if (selector.includes('button')) return buttons;
          if (selector === '*') return all;
          return [];
        },
      };
      for (const el of [...buttons, ...blockers, ...all, ...inputs]) {
        el.ownerDocument = doc;
      }
      return doc;
    };

    // aria-disabled="true" button is not clicked
    const ariaDisabled = new StubEl('Sign in', {
      attrs: { 'aria-disabled': 'true' },
    });
    assert.equal(submitMagicLinkPage(makeDoc([ariaDisabled])).clicked, false);
    assert.equal(ariaDisabled.clickedCount, 0);

    // contenteditable="" and "plaintext-only" block; "false" allows
    for (const ce of ['', 'plaintext-only']) {
      const btn = new StubEl('Sign in');
      const ceEl = new StubEl('', {
        tagName: 'DIV',
        attrs: { contenteditable: ce },
      });
      assert.equal(
        submitMagicLinkPage(makeDoc([btn], { blockers: [ceEl] })).clicked,
        false,
      );
      assert.equal(btn.clickedCount, 0);
    }
    const okBtn = new StubEl('Sign in');
    const ceFalse = new StubEl('', {
      tagName: 'DIV',
      attrs: { contenteditable: 'false' },
    });
    assert.deepEqual(
      submitMagicLinkPage(makeDoc([okBtn], { blockers: [ceFalse] })),
      { clicked: true, label: 'Sign in' },
    );

    // hasOtpField(doc) blocks submit
    const otpInput = new StubInput({ autocomplete: 'one-time-code' });
    const otpBtn = new StubEl('Sign in');
    assert.equal(
      submitMagicLinkPage(makeDoc([otpBtn], { inputs: [otpInput] })).clicked,
      false,
    );

    // 2 matching confirm buttons refuse to click
    const btn1 = new StubEl('Sign in');
    const btn2 = new StubEl('Log in');
    assert.equal(submitMagicLinkPage(makeDoc([btn1, btn2])).clicked, false);

    // Shadow DOM blocker refuses to click
    const shadowInput = new StubInput({ type: 'text' });
    const shadowHost = new StubEl('', {
      tagName: 'DIV',
      shadowRoot: {
        querySelectorAll(sel) {
          if (sel.includes('select') || sel.includes('contenteditable')) {
            return [shadowInput];
          }
          return [];
        },
      },
    });
    const hostBtn = new StubEl('Sign in');
    const hostDoc = makeDoc([hostBtn], { all: [shadowHost] });
    shadowInput.ownerDocument = hostDoc;
    assert.equal(submitMagicLinkPage(hostDoc).clicked, false);
  } finally {
    globalThis.HTMLElement = prevHtmlElement;
    globalThis.HTMLInputElement = prevInput;
    globalThis.HTMLTextAreaElement = prevTextarea;
  }
});

test('findMagicLinkWaitAnchor covers leafOnly, 200-node cap, 4-chunk window, invisible nodes, and Shadow DOM depth >3', () => {
  const prevHtmlElement = globalThis.HTMLElement;
  class WaitStubEl {
    constructor(text, { children = [], shadowRoot = null, visible = true, display = 'block' } = {}) {
      this.textContent = text;
      this.children = children;
      this.shadowRoot = shadowRoot;
      this._visible = visible;
      this._display = display;
      this.disabled = false;
      this.ownerDocument = null;
    }
    getAttribute() {
      return null;
    }
    hasAttribute() {
      return false;
    }
    getClientRects() {
      return this._visible ? [{ width: 200, height: 24 }] : [];
    }
  }
  globalThis.HTMLElement = WaitStubEl;
  try {
    const view = {
      getComputedStyle: (el) => ({ display: el._display, visibility: 'visible' }),
    };
    const makeDoc = (handler) => ({
      defaultView: view,
      querySelectorAll: handler,
    });

    // leafOnly skips non-leaf divs in fallback scan
    const nonLeaf = new WaitStubEl('Magic link sent!', {
      children: [new WaitStubEl('child')],
    });
    const docNonLeaf = makeDoc((sel) => (sel === 'div, span' ? [nonLeaf] : []));
    nonLeaf.ownerDocument = docNonLeaf;
    assert.equal(findMagicLinkWaitAnchor(docNonLeaf), null);

    // 200-node cap: index 199 found, index 200 missed
    const fillers200 = Array.from({ length: 200 }, (_, i) => new WaitStubEl(`Item ${String(i)}`));
    const waitEl = new WaitStubEl('Magic link sent!');
    const doc200 = makeDoc((sel) =>
      sel.includes('h1') ? [...fillers200, waitEl] : [],
    );
    for (const el of [...fillers200, waitEl]) el.ownerDocument = doc200;
    assert.equal(findMagicLinkWaitAnchor(doc200), null);

    const doc199 = makeDoc((sel) =>
      sel.includes('h1') ? [...fillers200.slice(0, 199), waitEl] : [],
    );
    for (const el of [...fillers200.slice(0, 199), waitEl]) el.ownerDocument = doc199;
    assert.equal(findMagicLinkWaitAnchor(doc199), waitEl);

    // 4-chunk sliding window matches inside a list with unrelated earlier filler
    const prefix = Array.from(
      { length: 20 },
      () => new WaitStubEl('x'.repeat(150)),
    );
    const chunks = [
      new WaitStubEl('We sent'),
      new WaitStubEl('a magic'),
      new WaitStubEl('sign-in'),
      new WaitStubEl('link to alice@acme.com'),
    ];
    const docWindow = makeDoc((sel) =>
      sel.includes('h1') ? [...prefix, ...chunks] : [],
    );
    for (const el of [...prefix, ...chunks]) el.ownerDocument = docWindow;
    assert.equal(findMagicLinkWaitAnchor(docWindow), chunks[3]);

    // Invisible node is skipped
    const hiddenWait = new WaitStubEl('Magic link sent!', {
      visible: false,
      display: 'none',
    });
    const docHidden = makeDoc((sel) => (sel.includes('h1') ? [hiddenWait] : []));
    hiddenWait.ownerDocument = docHidden;
    assert.equal(findMagicLinkWaitAnchor(docHidden), null);

    // Shadow DOM depth > 3 is skipped; depth === 3 is reached
    const buildShadowChain = (nestingDepth, target) => {
      let current = {
        querySelectorAll: (sel) => (sel.includes('h1') ? [target] : []),
      };
      for (let i = 0; i < nestingDepth; i += 1) {
        const inner = current;
        const host = new WaitStubEl('', { shadowRoot: inner });
        current = {
          querySelectorAll: (sel) => (sel === '*' ? [host] : []),
        };
      }
      return current;
    };
    const deepTarget = new WaitStubEl('Magic link sent!');
    const docDepth3 = {
      defaultView: view,
      ...buildShadowChain(3, deepTarget),
    };
    deepTarget.ownerDocument = docDepth3;
    assert.equal(findMagicLinkWaitAnchor(docDepth3), deepTarget);

    const docDepth4 = {
      defaultView: view,
      ...buildShadowChain(4, deepTarget),
    };
    deepTarget.ownerDocument = docDepth4;
    assert.equal(findMagicLinkWaitAnchor(docDepth4), null);
  } finally {
    globalThis.HTMLElement = prevHtmlElement;
  }
});

test('extractMagicLink rejects static portal login links and transactional CTAs while preserving opaque magic links', () => {
  // Sanitized account statement portal email
  const statementSubject = 'Your Account Statement is Ready';
  const statementHtml = `
    <p>Dear Resident,</p>
    <p>Your latest account statement is now available on the Owner / Resident Portal.</p>
    <a href ="https://resident.portal.example/home">Log In to View Balance</a>
    <p>Thank you for choosing electronic delivery.</p>
  `;
  assert.equal(extractMagicLink(statementSubject, statementHtml), null);

  // Static portal/login URLs with plain "Log In" / "Sign in" anchor text
  const staticUrls = [
    'https://portal.example/',
    'https://portal.example/home',
    'https://portal.example/login',
    'https://portal.example/sign-in',
    'https://portal.example/login?return_to=%2Fbilling',
    'https://portal.example/login?utm_source=email',
    'https://portal.example/account-statement',
    'https://portal.example/OnlineBankingPortal',
    'https://portal.example/statement-2026',
    'https://portal.example/home?tab=balance',
    'https://portal.example/Login.aspx',
  ];
  for (const url of staticUrls) {
    assert.equal(
      extractMagicLink('', `<a href="${url}">Log In</a>`),
      null,
      `expected static URL to be rejected: ${url}`,
    );
    assert.equal(
      extractMagicLink('', `<a href="${url}">Sign in</a>`),
      null,
      `expected static URL to be rejected: ${url}`,
    );
  }

  // Click-tracker URLs with transactional non-auth CTA labels
  const trackerUrls = [
    'https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2',
    'https://go.sparkpostmail.com/f/a/AbCdEfGhIjKlMn~~/AAA0VBA~/DOTmWqHIQF8Tm6NSkNV43GJd',
  ];
  const ctaLabels = [
    'Log In to View Balance',
    'Sign in to view your statement',
    'Log in to pay your bill',
    'Log in to download invoice',
    'Sign in to manage billing',
    'Log in to view messages',
  ];
  for (const url of trackerUrls) {
    for (const label of ctaLabels) {
      assert.equal(
        extractMagicLink('', `<a href="${url}">${label}</a>`),
        null,
        `expected transactional CTA "${label}" on ${url} to be rejected`,
      );
    }
  }

  // Legitimate magic links wrapped in ESP click trackers / opaque payloads still extract
  const legitimateLinks = [
    'https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2',
    'https://go.sparkpostmail.com/f/a/AbCdEfGhIjKlMn~~/AAA0VBA~/DOTmWqHIQF8Tm6NSkNV43GJd',
    'https://email.mg.acme.example/c/eJw1zMsKwjAQBdB_9xK2',
    'https://acme.example/m/550e8400-e29b-41d4-a716-446655440000',
    'https://acme.example/#access_token=eyJhbGciOiJIUzI1NiJ9',
  ];
  for (const url of legitimateLinks) {
    assert.equal(
      extractMagicLink('', `<a href="${url}">Sign in to Acme</a>`),
      url,
      `expected opaque magic link to be accepted: ${url}`,
    );
    assert.equal(
      extractMagicLink('', `<a href="${url}">Log in</a>`),
      url,
      `expected opaque magic link to be accepted: ${url}`,
    );
  }

  // Linear-time safety on a long non-matching path segment
  const longSegment = `https://portal.example/${'a'.repeat(10_000)}!`;
  const start = Date.now();
  assert.equal(
    extractMagicLink('', `<a href="${longSegment}">Sign in</a>`),
    null,
  );
  assert.ok(Date.now() - start < 500);
});

test('extractMagicLink and extractCode reject Chase secure message notification and static auth query links', () => {
  const subject = 'RE: Account inquiry';
  const html = `
    <h1>Sign in to read your new secure message</h1>
    <p>Here's what it's about: RE: Account inquiry</p>
    <p>We encourage you to sign in to read your <a href="https://www.chase.com/digital/login-secure-message">Secure Message</a> because it contains specific information about your account.</p>
    <ul>
      <li>From Chase Mobile, go to your profile and choose "Secure Message Center."</li>
      <li>At <a href="https://www.chase.com/digital/login-secure-message">chase.com/SecureMessages</a>, just sign in to your account.</li>
      <li>The secure message will expire on 03/21/2027.</li>
    </ul>
    <p>Securely access your accounts with the <a href="https://www.chase.com/digital/mobile-banking">Chase Mobile app</a> or <a href="https://secure.chase.com/web/auth/nav?navKey=requestDashboard">chase.com</a>.</p>
    <p>If you have concerns visit <a href="https://www.chase.com/digital/customer-service">chase.com/CustomerService</a> or our <a href="https://www.chase.com/digital/resources/privacy-security">Security Center</a>.</p>
  `;
  const plain =
    'Sign in to read your new secure message. RE: Account inquiry. ' +
    'We encourage you to sign in to read your Secure Message at https://www.chase.com/digital/login-secure-message ' +
    'or https://secure.chase.com/web/auth/nav?navKey=requestDashboard. The secure message will expire on 03/21/2027.';

  assert.equal(extractMagicLink(subject, html), null);
  assert.equal(extractMagicLink(plain, ''), null);
  assert.equal(extractMagicLink(plain, html), null);
  assert.equal(extractCode(`${subject}\n${plain}`), null);

  // Static portal query flags without opaque tokens must also be rejected
  for (const url of [
    'https://portal.example.com/signin?auth=required',
    'https://portal.example.com/account?login=true',
    'https://portal.example.com/dashboard?session=expired',
    'https://secure.example.com/web/auth/nav?navKey=requestDashboard',
  ]) {
    assert.equal(
      extractMagicLink('Sign in to view your account', `<a href="${url}">Sign in</a>`),
      null,
      `expected static portal link to be rejected: ${url}`,
    );
  }
});

test('shannonEntropy scores diversity and rejects repetitive/slug tokens while preserving real tokens', () => {
  assert.equal(shannonEntropy(''), 0);
  assert.equal(shannonEntropy('aaaaaa'), 0);
  assert.equal(shannonEntropy('ababab'), 1);
  assert.ok(Math.abs(shannonEntropy('0123456789abcdef') - 4) < 1e-9);
  assert.ok(shannonEntropy('x9K2mP7qR4tV8wZ1') > 3.5);

  // Repetitive / low-entropy payloads rejected even on click-tracker / auth paths
  const lowEntropyUrls = [
    'https://tracker.acme.example/c/aaaaaaaaaaaa',
    'https://tracker.acme.example/c/abababababab',
    'https://tracker.acme.example/c/0000000000000000',
    'https://tracker.acme.example/c/1111222233334444',
    'https://tracker.acme.example/c/aaaaaaaaaaaa==',
    'https://tracker.acme.example/c/abababababab~~',
    'https://tracker.acme.example/c/abcabcabcabc',
    'https://acme.example/login-secure-message',
    'https://acme.example/customer-service',
    'https://acme.example/privacy-security',
    'https://acme.example/account-settings',
    'https://acme.example/weekly-newsletter-digest',
    'https://acme.example/nav?navKey=requestDashboard',
    'https://acme.example/nav?navKey=viewAccountSummary',
  ];
  for (const url of lowEntropyUrls) {
    assert.equal(
      extractMagicLink('', `<a href="${url}">Sign in</a>`),
      null,
      `expected low-entropy or slug URL to be rejected: ${url}`,
    );
  }

  // Random consonant-heavy uniform-case token accepted; English word rejected
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://auth.acme.example/c/qzvxwkmptlrbnhfjcgyw">Sign in</a>',
    ),
    'https://auth.acme.example/c/qzvxwkmptlrbnhfjcgyw',
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://auth.acme.example/c/accountnotificationsettings">Sign in</a>',
    ),
    null,
  );

  // Critical compatibility cases still pass
  assert.equal(
    extractMagicLink(
      'Click the link below to sign in to Acme.',
      '<p><a href="https://auth.acme.test/magic-confirm?token=promagicclose">Sign in to Acme</a></p>',
    ),
    'https://auth.acme.test/magic-confirm?token=promagicclose',
  );
  assert.equal(
    extractMagicLinkFromAnchors([
      {
        href: 'https://auth.acme.example/callback?code=magic-987654',
        text: 'Continue to Acme',
      },
    ]),
    'https://auth.acme.example/callback?code=magic-987654',
  );
});

test('negative transactional intent suppresses weak sign-in cues unless strong magic-link intent is present', () => {
  // Bank secure message with an opaque session parameter AND misleading aroundText
  assert.equal(
    extractMagicLink(
      'RE: Account inquiry',
      '<p>Sign in to read your new secure message. <a href="https://secure.bank.example/web/auth/nav?navKey=requestDashboard&amp;session=X9k2Lp7Qv4Rm8Wz1">View message</a></p>',
    ),
    null,
  );

  // Order confirmation / shipping alert with auth-shaped URL and generic anchor text
  assert.equal(
    extractMagicLink(
      'Order confirmation — your order has shipped',
      '<p>Sign in to track your package. <a href="https://shop.example/auth/sso?token=8f9e7d6c5b4a3210">Open</a></p>',
    ),
    null,
  );

  // Routine reply / digest / statement notifications
  for (const [subject, body] of [
    [
      'u/alice replied to your comment',
      '<p>u/alice replied to your comment. Sign in to view details. <a href="https://app.example/auth/session?token=aB3dE5gH7jK9mN1p">Open</a></p>',
    ],
    [
      'Your monthly statement is ready',
      '<p>Your monthly statement is ready. Sign in to view details. <a href="https://app.example/auth/session?token=aB3dE5gH7jK9mN1p">Open</a></p>',
    ],
    [
      'Your daily digest — sign in to read more',
      '<p>Your daily digest — sign in to read more. <a href="https://app.example/auth/session?token=aB3dE5gH7jK9mN1p">Open</a></p>',
    ],
    [
      'You have a new message — sign in now',
      '<p>You have a new message — sign in now. <a href="https://app.example/auth/session?token=aB3dE5gH7jK9mN1p">Open</a></p>',
    ],
    [
      'Run failed: ci workflow run',
      '<p>Run failed: ci workflow run. <a href="https://app.example/auth/session?token=aB3dE5gH7jK9mN1p">Open</a></p>',
    ],
  ]) {
    assert.equal(
      extractMagicLink(subject, body),
      null,
      `expected negative intent to suppress: ${subject}`,
    );
  }

  // Subject-only negative intent with distant weak sign-in copy outside around window
  assert.equal(
    extractMagicLink(
      'u/alice replied to your comment',
      `<p>Sign in to view your account.</p><p>${'Discussion preview text. '.repeat(8)}</p><a href="https://app.example/auth/session?token=aB3dE5gH7jK9mN1p">Open</a>`,
    ),
    null,
  );

  // Strong magic-link intent overrides incidental footer words like "newsletter" or "invoice"
  assert.equal(
    extractMagicLink(
      'Your magic link to sign in',
      '<p>Click the link below to sign in to Acme.</p>' +
        '<a href="https://auth.acme.example/magic?token=sTr0ngT0k3n9876">Open Acme</a>' +
        '<p>Manage your newsletter and invoice preferences later.</p>',
    ),
    'https://auth.acme.example/magic?token=sTr0ngT0k3n9876',
  );
});

test('extractMagicLink strips HTML comments before slicing and supports non-English magic-link keywords', () => {
  // Comment larger than MAX_HTML_SCAN_CHARS must not hide the real magic link.
  const commentPadded = `<!-- ${'c'.repeat(70_000)} --><p>Use your magic link to sign in:</p><a href="https://auth.acme.example/magic?token=COMMENTSTRIP123">Sign in</a>`;
  assert.equal(
    extractMagicLink('', commentPadded),
    'https://auth.acme.example/magic?token=COMMENTSTRIP123',
  );

  // Non-English magic-link emails (ES, FR, DE, PT, IT, NL, JA, KO, ZH)
  const cases = [
    [
      'ES',
      'Usa este enlace mágico para iniciar sesión.',
      '<a href="https://auth.acme.example/magic?token=EsToken1234567">Iniciar sesión</a>',
    ],
    [
      'FR',
      'Utilisez ce lien magique pour vous connecter.',
      '<a href="https://auth.acme.example/magic?token=FrToken1234567">Se connecter</a>',
    ],
    [
      'DE',
      'Verwenden Sie diesen Anmeldelink zur Bestätigung.',
      '<a href="https://auth.acme.example/magic?token=DeToken1234567">Anmelden</a>',
    ],
    [
      'PT',
      'Use este link mágico para acessar sua conta.',
      '<a href="https://auth.acme.example/magic?token=PtToken1234567">Entrar</a>',
    ],
    [
      'IT',
      'Usa questo link magico per accedere.',
      '<a href="https://auth.acme.example/magic?token=ItToken1234567">Accedi</a>',
    ],
    [
      'NL',
      'Gebruik deze inloglink om verder te gaan.',
      '<a href="https://auth.acme.example/magic?token=NlToken1234567">Inloggen</a>',
    ],
    [
      'JA',
      'このログインリンクをクリックしてください。',
      '<a href="https://auth.acme.example/magic?token=JaToken1234567">ログイン</a>',
    ],
    [
      'KO',
      '이 로그인 링크를 사용하여 접속하세요.',
      '<a href="https://auth.acme.example/magic?token=KoToken1234567">로그인</a>',
    ],
    [
      'ZH',
      '请使用此登录链接完成验证。',
      '<a href="https://auth.acme.example/magic?token=ZhToken1234567">登录</a>',
    ],
  ];
  for (const [lang, subject, html] of cases) {
    assert.match(
      extractMagicLink(subject, html) ?? '',
      /^https:\/\/auth\.acme\.example\/magic\?token=/,
      `expected ${lang} magic link to extract`,
    );
  }

  // Non-English confirm buttons on confirmation landing pages
  const prevHtmlElement = globalThis.HTMLElement;
  class StubBtn {
    constructor(label) {
      this.textContent = label;
      this.innerText = label;
      this.type = '';
      this.disabled = false;
      this.clickedCount = 0;
      this.shadowRoot = null;
      this.ownerDocument = null;
    }
    hasAttribute() {
      return false;
    }
    getAttribute() {
      return '';
    }
    getClientRects() {
      return [{ width: 100, height: 40 }];
    }
    click() {
      this.clickedCount += 1;
    }
  }
  globalThis.HTMLElement = StubBtn;
  try {
    const view = {
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    };
    for (const label of [
      'Iniciar sesión',
      'Se connecter',
      'Anmelden',
      'Entrar',
      'Accedi',
      'Inloggen',
      'ログイン',
      '로그인',
      '登录',
    ]) {
      const btn = new StubBtn(label);
      const doc = {
        defaultView: view,
        querySelectorAll(sel) {
          if (sel.includes('button')) return [btn];
          return [];
        },
      };
      btn.ownerDocument = doc;
      const res = submitMagicLinkPage(doc);
      assert.equal(res.clicked, true, `expected confirm button "${label}" to click`);
      assert.equal(btn.clickedCount, 1);
    }
  } finally {
    globalThis.HTMLElement = prevHtmlElement;
  }
});
