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
import { withDomStubs } from './helpers/dom-stub.mjs';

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
  withDomStubs(
    ({ StubElement, StubHTMLButtonElement, StubHTMLInputElement, makeDoc }) => {
      const confirmBtn = new StubHTMLButtonElement({
        textContent: 'Confirm sign in',
      });
      const cancelBtn = new StubHTMLButtonElement({ textContent: 'Cancel' });
      const root1 = new StubElement();
      root1.append(cancelBtn, confirmBtn);

      const res = submitMagicLinkPage(makeDoc(root1));
      assert.deepEqual(res, { clicked: true, label: 'Confirm sign in' });
      assert.equal(confirmBtn.clickedCount, 1);
      assert.equal(cancelBtn.clickedCount, 0);

      const btnA = new StubHTMLButtonElement({ textContent: 'Sign in' });
      const btnB = new StubHTMLButtonElement({ textContent: 'Continue' });
      const root2 = new StubElement();
      root2.append(btnA, btnB);
      assert.equal(submitMagicLinkPage(makeDoc(root2)).clicked, false);
      assert.equal(btnA.clickedCount, 0);

      const pw = new StubHTMLInputElement({ type: 'password' });
      const btnC = new StubHTMLButtonElement({ textContent: 'Sign in' });
      const root3 = new StubElement();
      root3.append(pw, btnC);
      assert.equal(submitMagicLinkPage(makeDoc(root3)).clicked, false);
      assert.equal(btnC.clickedCount, 0);
    },
  );
});

test('extractMagicLink supports domains containing x.com, query params with settings, ranking, and linear HTML scanning', () => {
  assert.equal(
    extractMagicLink(
      'Sign in: https://www.dropbox.com/login/magic?token=abc123456',
    ),
    'https://www.dropbox.com/login/magic?token=abc123456',
  );
  assert.equal(
    extractMagicLink(
      'Sign in: https://www.netflix.com/login?nftoken=abc123456',
    ),
    'https://www.netflix.com/login?nftoken=abc123456',
  );
  assert.equal(
    extractMagicLink(
      'Sign in: https://dashboard.brex.com/auth/magic?token=abc123456',
    ),
    'https://dashboard.brex.com/auth/magic?token=abc123456',
  );
  assert.equal(
    extractMagicLink(
      'Sign in: https://auth.acme.com/magic?token=abc123456&next=/settings',
    ),
    'https://auth.acme.com/magic?token=abc123456&next=/settings',
  );
  const logoAndMagic =
    '<a href="https://acme.example/">Acme</a><p>Click below to sign in to Acme:</p>' +
    '<a href="https://auth.acme.example/magic?token=REALTOKEN12345">Sign in</a>';
  assert.equal(
    extractMagicLink('', logoAndMagic),
    'https://auth.acme.example/magic?token=REALTOKEN12345',
  );
  const dataHrefHtml =
    '<a href="https://auth.acme.example/magic?token=eyJabc.def." data-href="https://tracker.example/auth?token=WRONG12345">Sign in</a>';
  assert.equal(
    extractMagicLink('', dataHrefHtml),
    'https://auth.acme.example/magic?token=eyJabc.def.',
  );
  const start = Date.now();
  assert.equal(
    extractMagicLink('', '<a href="https://a">'.repeat(20_000)),
    null,
  );
  assert.ok(Date.now() - start < 500);
});

test('isMagicLinkWaitText and hasMagicLinkWaitPrompt recognize email magic-link waiting screens without false positives', () => {
  assert.equal(
    isMagicLinkWaitText('We sent a link to your email, click it to login.'),
    true,
  );
  assert.equal(
    isMagicLinkWaitText(
      'Check your inbox! We emailed you a magic link to sign in.',
    ),
    true,
  );
  assert.equal(
    isMagicLinkWaitText(
      'Check your email. Click the sign-in link we sent to alice@acme.com.',
    ),
    true,
  );
  assert.equal(
    isMagicLinkWaitText(
      'A temporary login link has been sent to your email address.',
    ),
    true,
  );
  assert.equal(isMagicLinkWaitText('Send me a magic link'), false);
  assert.equal(isMagicLinkWaitText('Sign in with email or password'), false);
  assert.equal(
    isMagicLinkWaitText(
      'Check your email preferences to manage weekly digest links.',
    ),
    false,
  );

  withDomStubs(({ StubHTMLElement, makeQueryDoc }) => {
    const blocks = [
      new StubHTMLElement({
        textContent: 'Check your email',
        width: 200,
        height: 24,
      }),
      new StubHTMLElement({
        textContent: 'We sent a sign-in link to you@example.com.',
        width: 200,
        height: 24,
      }),
    ];
    assert.equal(
      hasMagicLinkWaitPrompt(
        makeQueryDoc(
          (selector) => (selector.includes('password') ? [] : blocks),
          blocks,
        ),
      ),
      true,
    );
    const pw = new StubHTMLElement({ width: 200, height: 24 });
    assert.equal(
      hasMagicLinkWaitPrompt(
        makeQueryDoc(
          (selector) => (selector.includes('password') ? [pw] : blocks),
          [...blocks, pw],
        ),
      ),
      false,
    );
  });
});

test('rejects destructive/security-alert links, bare continue-to, and score-1 around-only links', () => {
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
  assert.equal(
    extractMagicLink(
      '',
      '<p>Sign in to Acme</p><a href="https://acme.com/">Acme</a>',
    ),
    null,
  );
});

test('submitMagicLinkPage blocks checkbox/radio/select/contenteditable and refuses bare Continue', () => {
  withDomStubs(
    ({
      StubElement,
      StubHTMLElement,
      StubHTMLButtonElement,
      StubHTMLInputElement,
      makeDoc,
    }) => {
      const cont = new StubHTMLButtonElement({ textContent: 'Continue' });
      const rootCont = new StubElement();
      rootCont.append(cont);
      assert.equal(submitMagicLinkPage(makeDoc(rootCont)).clicked, false);
      assert.equal(cont.clickedCount, 0);

      for (const blocker of [
        new StubHTMLInputElement({ type: 'checkbox' }),
        new StubHTMLInputElement({ type: 'radio' }),
        new StubHTMLElement({ tagName: 'SELECT' }),
        new StubHTMLElement({ tagName: 'DIV', contenteditable: 'true' }),
      ]) {
        const btn = new StubHTMLButtonElement({ textContent: 'Sign in' });
        const root = new StubElement();
        root.append(btn, blocker);
        assert.equal(submitMagicLinkPage(makeDoc(root)).clicked, false);
        assert.equal(btn.clickedCount, 0);
      }
    },
  );
});

test('hardened HTML anchor scanner, entity decoding, open-redirect/IP/control-char checks, wait prompts, and iframe fallback', () => {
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

  assert.equal(
    isMagicLinkWaitText('We\u2019ve sent a sign-in link to alice@acme.com'),
    true,
  );
  assert.equal(
    isMagicLinkWaitText('We sent an email with a link to sign in.'),
    true,
  );
  assert.equal(isMagicLinkWaitText('Magic link sent!'), true);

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

  withDomStubs(({ StubHTMLElement, makeQueryDoc }) => {
    const fillers = Array.from(
      { length: 35 },
      (_, i) =>
        new StubHTMLElement({
          textContent: `Paragraph ${String(i)}`,
          width: 200,
          height: 24,
        }),
    );
    const portal = new StubHTMLElement({
      textContent: 'We\u2019ve sent a sign-in link to alice@acme.com',
      width: 200,
      height: 24,
    });
    const portalDoc = makeQueryDoc(
      (sel) => {
        if (sel.includes('password')) return [];
        if (sel.includes('h1')) return [...fillers, portal];
        return [];
      },
      [...fillers, portal],
    );
    assert.equal(hasMagicLinkWaitPrompt(portalDoc), true);
    assert.equal(findMagicLinkWaitAnchor(portalDoc), portal);

    const divCard = new StubHTMLElement({
      textContent: 'Magic link sent!',
      width: 200,
      height: 24,
    });
    const divDoc = makeQueryDoc(
      (sel) => (sel === 'div, span' ? [divCard] : []),
      [divCard],
    );
    assert.equal(hasMagicLinkWaitPrompt(divDoc), true);
    assert.equal(findMagicLinkWaitAnchor(divDoc), divCard);

    const shadowLeaf = new StubHTMLElement({
      textContent: 'We sent an email with a link to sign in.',
      width: 200,
      height: 24,
    });
    const shadowHost = new StubHTMLElement({
      shadowRoot: {
        querySelectorAll: (sel) => (sel === 'div, span' ? [shadowLeaf] : []),
      },
      width: 200,
      height: 24,
    });
    const shadowDoc = makeQueryDoc(
      (sel) => (sel === '*' ? [shadowHost] : []),
      [shadowHost, shadowLeaf],
    );
    assert.equal(hasMagicLinkWaitPrompt(shadowDoc), true);
    assert.equal(findMagicLinkWaitAnchor(shadowDoc), shadowLeaf);

    const pwInput = new StubHTMLElement({ width: 200, height: 24 });
    const pwDoc = makeQueryDoc(
      (sel) => {
        if (sel.includes('password')) return [pwInput];
        if (sel.includes('h1')) return [portal];
        return [];
      },
      [pwInput],
    );
    assert.equal(findMagicLinkWaitAnchor(pwDoc), null);
  });
});

test('extractMagicLink rejects random tracker signatures, wrapped unsubscribe URLs, webmail proxies, and auth substrings', () => {
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://click.redditmail.com/CL0/https:%2F%2Fwww.reddit.com%2Fr%2Fzen_browser%2Fcomments%2F1you65w%2Fthread%2F/1/010001a291b6c06c/AbCdSsO123auth456token=452">View Reply</a>',
    ),
    null,
  );
  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://click.redditmail.com/CL0/https:%2F%2Fwww.reddit.com%2Fmail%2Funsubscribe%2F1qqwyp7qh5?token=abc123456">Unsubscribe</a>',
    ),
    null,
  );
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
  const ciSubject =
    '[dreamcrafted/two-factor-ninja-app] Run failed: ci - main (7c03fe1)';
  const ciHtml = `
    <p>[dreamcrafted/two-factor-ninja-app] ci workflow run</p>
    <p>Commit message: add sign-in link indicator</p>
    <a href="https://github.com/dreamcrafted/two-factor-ninja-app/actions/runs/50652774944">View results</a>
    <a href="https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fdreamcrafted%2Ftwo-factor-ninja-app%2Factions%2Fruns%2F50652774944">View workflow</a>
    <a href="https://github.com/notifications/unsubscribe-auth/ABCDEF1234567890TOKEN">Unsubscribe</a>
    <a href="https://github.com/notifications/unsubscribe_via_email/ABCDEF1234567890">Manage notifications</a>
  `;
  assert.equal(extractMagicLink(ciSubject, ciHtml), null);

  assert.equal(
    extractMagicLink(
      'Your monthly billing invoice is ready.',
      '<p>Thanks for your payment.</p><a href="https://app.example.com/auth/callback?token=abc123456">View invoice</a>',
    ),
    null,
  );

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

  assert.equal(
    extractMagicLink(
      '',
      '<a href="https://click.example.com/CL0/https:%2f%2f%E0%A4%A/auth?token=abc123456">Sign in</a>',
    ),
    'https://click.example.com/CL0/https:%2f%2f%E0%A4%A/auth?token=abc123456',
  );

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
  const ariaAnchor = makeAnchor(
    'https://auth.acme.example/magic?token=aria123',
    {
      'aria-label': 'Sign in to Acme',
    },
  );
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
  withDomStubs(
    ({
      StubElement,
      StubShadowRoot,
      StubHTMLElement,
      StubHTMLButtonElement,
      StubHTMLInputElement,
      makeDoc,
    }) => {
      const ariaDisabled = new StubHTMLButtonElement({
        textContent: 'Sign in',
        'aria-disabled': 'true',
      });
      const rootAria = new StubElement();
      rootAria.append(ariaDisabled);
      assert.equal(submitMagicLinkPage(makeDoc(rootAria)).clicked, false);
      assert.equal(ariaDisabled.clickedCount, 0);

      for (const ce of ['', 'plaintext-only']) {
        const btn = new StubHTMLButtonElement({ textContent: 'Sign in' });
        const ceEl = new StubHTMLElement({
          tagName: 'DIV',
          contenteditable: ce,
        });
        const root = new StubElement();
        root.append(btn, ceEl);
        assert.equal(submitMagicLinkPage(makeDoc(root)).clicked, false);
        assert.equal(btn.clickedCount, 0);
      }
      const okBtn = new StubHTMLButtonElement({ textContent: 'Sign in' });
      const ceFalse = new StubHTMLElement({
        tagName: 'DIV',
        contenteditable: 'false',
      });
      const rootFalse = new StubElement();
      rootFalse.append(okBtn, ceFalse);
      assert.deepEqual(submitMagicLinkPage(makeDoc(rootFalse)), {
        clicked: true,
        label: 'Sign in',
      });

      const otpInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
      });
      const otpBtn = new StubHTMLButtonElement({ textContent: 'Sign in' });
      const rootOtp = new StubElement();
      rootOtp.append(otpInput, otpBtn);
      assert.equal(submitMagicLinkPage(makeDoc(rootOtp)).clicked, false);

      const btn1 = new StubHTMLButtonElement({ textContent: 'Sign in' });
      const btn2 = new StubHTMLButtonElement({ textContent: 'Log in' });
      const rootTwo = new StubElement();
      rootTwo.append(btn1, btn2);
      assert.equal(submitMagicLinkPage(makeDoc(rootTwo)).clicked, false);

      const shadowHost = new StubHTMLElement({ tagName: 'DIV' });
      const shadowRoot = new StubShadowRoot(shadowHost);
      shadowHost.shadowRoot = shadowRoot;
      const shadowInput = new StubHTMLInputElement({ type: 'text' });
      shadowRoot.append(shadowInput);
      const hostBtn = new StubHTMLButtonElement({ textContent: 'Sign in' });
      const rootShadow = new StubElement();
      rootShadow.append(hostBtn, shadowHost);
      assert.equal(submitMagicLinkPage(makeDoc(rootShadow)).clicked, false);
    },
  );
});

test('findMagicLinkWaitAnchor covers leafOnly, 200-node cap, 4-chunk window, invisible nodes, and Shadow DOM depth >3', () => {
  withDomStubs(({ StubHTMLElement, makeQueryDoc }) => {
    const nonLeaf = new StubHTMLElement({
      textContent: 'Magic link sent!',
      width: 200,
      height: 24,
    });
    nonLeaf.children = [
      new StubHTMLElement({ textContent: 'child', width: 200, height: 24 }),
    ];
    const docNonLeaf = makeQueryDoc(
      (sel) => (sel === 'div, span' ? [nonLeaf] : []),
      [nonLeaf],
    );
    assert.equal(findMagicLinkWaitAnchor(docNonLeaf), null);

    const fillers200 = Array.from(
      { length: 200 },
      (_, i) =>
        new StubHTMLElement({
          textContent: `Item ${String(i)}`,
          width: 200,
          height: 24,
        }),
    );
    const waitEl = new StubHTMLElement({
      textContent: 'Magic link sent!',
      width: 200,
      height: 24,
    });
    const doc200 = makeQueryDoc(
      (sel) => (sel.includes('h1') ? [...fillers200, waitEl] : []),
      [...fillers200, waitEl],
    );
    assert.equal(findMagicLinkWaitAnchor(doc200), null);

    const doc199 = makeQueryDoc(
      (sel) =>
        sel.includes('h1') ? [...fillers200.slice(0, 199), waitEl] : [],
      [...fillers200.slice(0, 199), waitEl],
    );
    assert.equal(findMagicLinkWaitAnchor(doc199), waitEl);

    const prefix = Array.from(
      { length: 20 },
      () =>
        new StubHTMLElement({
          textContent: 'x'.repeat(150),
          width: 200,
          height: 24,
        }),
    );
    const chunks = [
      new StubHTMLElement({ textContent: 'We sent', width: 200, height: 24 }),
      new StubHTMLElement({ textContent: 'a magic', width: 200, height: 24 }),
      new StubHTMLElement({ textContent: 'sign-in', width: 200, height: 24 }),
      new StubHTMLElement({
        textContent: 'link to alice@acme.com',
        width: 200,
        height: 24,
      }),
    ];
    const docWindow = makeQueryDoc(
      (sel) => (sel.includes('h1') ? [...prefix, ...chunks] : []),
      [...prefix, ...chunks],
    );
    assert.equal(findMagicLinkWaitAnchor(docWindow), chunks[3]);

    const hiddenWait = new StubHTMLElement({
      textContent: 'Magic link sent!',
      width: 0,
      height: 0,
      display: 'none',
    });
    const docHidden = makeQueryDoc(
      (sel) => (sel.includes('h1') ? [hiddenWait] : []),
      [hiddenWait],
    );
    assert.equal(findMagicLinkWaitAnchor(docHidden), null);

    const buildShadowChain = (nestingDepth, target) => {
      let current = {
        querySelectorAll: (sel) => (sel.includes('h1') ? [target] : []),
      };
      for (let i = 0; i < nestingDepth; i += 1) {
        const inner = current;
        const host = new StubHTMLElement({
          shadowRoot: inner,
          width: 200,
          height: 24,
        });
        current = {
          querySelectorAll: (sel) => (sel === '*' ? [host] : []),
        };
      }
      return current;
    };
    const deepTarget = new StubHTMLElement({
      textContent: 'Magic link sent!',
      width: 200,
      height: 24,
    });
    const docDepth3 = makeQueryDoc(
      buildShadowChain(3, deepTarget).querySelectorAll,
      [deepTarget],
    );
    assert.equal(findMagicLinkWaitAnchor(docDepth3), deepTarget);

    const docDepth4 = makeQueryDoc(
      buildShadowChain(4, deepTarget).querySelectorAll,
      [deepTarget],
    );
    assert.equal(findMagicLinkWaitAnchor(docDepth4), null);
  });
});

test('extractMagicLink rejects static portal login links and transactional CTAs while preserving opaque magic links', () => {
  const statementSubject = 'Your Account Statement is Ready';
  const statementHtml = `
    <p>Dear Resident,</p>
    <p>Your latest account statement is now available on the Owner / Resident Portal.</p>
    <a href ="https://resident.portal.example/home">Log In to View Balance</a>
    <p>Thank you for choosing electronic delivery.</p>
  `;
  assert.equal(extractMagicLink(statementSubject, statementHtml), null);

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

  for (const url of [
    'https://portal.example.com/signin?auth=required',
    'https://portal.example.com/account?login=true',
    'https://portal.example.com/dashboard?session=expired',
    'https://secure.example.com/web/auth/nav?navKey=requestDashboard',
  ]) {
    assert.equal(
      extractMagicLink(
        'Sign in to view your account',
        `<a href="${url}">Sign in</a>`,
      ),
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
  assert.equal(
    extractMagicLink(
      'RE: Account inquiry',
      '<p>Sign in to read your new secure message. <a href="https://secure.bank.example/web/auth/nav?navKey=requestDashboard&amp;session=X9k2Lp7Qv4Rm8Wz1">View message</a></p>',
    ),
    null,
  );

  assert.equal(
    extractMagicLink(
      'Order confirmation — your order has shipped',
      '<p>Sign in to track your package. <a href="https://shop.example/auth/sso?token=8f9e7d6c5b4a3210">Open</a></p>',
    ),
    null,
  );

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

  assert.equal(
    extractMagicLink(
      'u/alice replied to your comment',
      `<p>Sign in to view your account.</p><p>${'Discussion preview text. '.repeat(8)}</p><a href="https://app.example/auth/session?token=aB3dE5gH7jK9mN1p">Open</a>`,
    ),
    null,
  );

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
  const commentPadded = `<!-- ${'c'.repeat(70_000)} --><p>Use your magic link to sign in:</p><a href="https://auth.acme.example/magic?token=COMMENTSTRIP123">Sign in</a>`;
  assert.equal(
    extractMagicLink('', commentPadded),
    'https://auth.acme.example/magic?token=COMMENTSTRIP123',
  );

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

  withDomStubs(({ StubElement, StubHTMLButtonElement, makeDoc }) => {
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
      const btn = new StubHTMLButtonElement({ textContent: label });
      const root = new StubElement();
      root.append(btn);
      const res = submitMagicLinkPage(makeDoc(root));
      assert.equal(
        res.clicked,
        true,
        `expected confirm button "${label}" to click`,
      );
      assert.equal(btn.clickedCount, 1);
    }
  });
});

test('extractMagicLink supports all 20 languages (including PT-BR/PT-PT and ZH-CN/ZH-TW) and enforces localized safety filters', () => {
  const positiveCases = [
    [
      'pt_BR',
      'Use este link mágico para fazer login na sua conta.',
      '<a href="https://auth.acme.example/magic?token=PtBrTok123456">Entrar</a>',
    ],
    [
      'pt_PT',
      'Utilize esta ligação mágica para iniciar sessão.',
      '<a href="https://auth.acme.example/magic?token=PtPtTok123456">Iniciar sessão</a>',
    ],
    [
      'es',
      'Usa este enlace de inicio de sesión para continuar.',
      '<a href="https://auth.acme.example/magic?token=EsTok12345678">Iniciar sesión</a>',
    ],
    [
      'fr',
      'Utilisez ce lien de connexion pour accéder à votre compte.',
      '<a href="https://auth.acme.example/magic?token=FrTok12345678">Se connecter</a>',
    ],
    [
      'zh_CN',
      '请使用此魔法链接登录您的账户。',
      '<a href="https://auth.acme.example/magic?token=ZhCnTok123456">登录</a>',
    ],
    [
      'zh_TW',
      '請使用此魔法連結登入您的帳戶。',
      '<a href="https://auth.acme.example/magic?token=ZhTwTok123456">登入</a>',
    ],
    [
      'de',
      'Nutzen Sie diesen Bestätigungslink für Ihre Anmeldung.',
      '<a href="https://auth.acme.example/magic?token=DeTok12345678">Anmelden</a>',
    ],
    [
      'it',
      'Usa questo link di accesso per entrare nel tuo account.',
      '<a href="https://auth.acme.example/magic?token=ItTok12345678">Accedi</a>',
    ],
    [
      'ja',
      'このマジックリンクでサインインしてください。',
      '<a href="https://auth.acme.example/magic?token=JaTok12345678">サインイン</a>',
    ],
    [
      'ko',
      '이 매직 링크로 계정에 로그인하세요.',
      '<a href="https://auth.acme.example/magic?token=KoTok12345678">로그인</a>',
    ],
    [
      'ru',
      'Используйте эту ссылку для входа в аккаунт.',
      '<a href="https://auth.acme.example/magic?token=RuTok12345678">Войти</a>',
    ],
    [
      'nl',
      'Gebruik deze magische link om in te loggen.',
      '<a href="https://auth.acme.example/magic?token=NlTok12345678">Inloggen</a>',
    ],
    [
      'pl',
      'Użyj tego linku do logowania, aby wejść na konto.',
      '<a href="https://auth.acme.example/magic?token=PlTok12345678">Zaloguj się</a>',
    ],
    [
      'ar',
      'استخدم رابط تسجيل الدخول هذا للوصول إلى حسابك.',
      '<a href="https://auth.acme.example/magic?token=ArTok12345678">تسجيل الدخول</a>',
    ],
    [
      'hi',
      'अपने खाते में प्रवेश करने के लिए इस लॉगिन लिंक का उपयोग करें।',
      '<a href="https://auth.acme.example/magic?token=HiTok12345678">लॉग इन करें</a>',
    ],
    [
      'tr',
      'Hesabınıza erişmek için bu giriş bağlantısını kullanın.',
      '<a href="https://auth.acme.example/magic?token=TrTok12345678">Giriş yap</a>',
    ],
    [
      'id',
      'Gunakan tautan masuk ini untuk mengakses akun Anda.',
      '<a href="https://auth.acme.example/magic?token=IdTok12345678">Masuk</a>',
    ],
    [
      'vi',
      'Sử dụng liên kết đăng nhập này để truy cập tài khoản của bạn.',
      '<a href="https://auth.acme.example/magic?token=ViTok12345678">Đăng nhập</a>',
    ],
    [
      'th',
      'ใช้ลิงก์เข้าสู่ระบบนี้เพื่อเข้าใช้งานบัญชีของคุณ',
      '<a href="https://auth.acme.example/magic?token=ThTok12345678">เข้าสู่ระบบ</a>',
    ],
    [
      'sv',
      'Använd den här inloggningslänken för att komma åt ditt konto.',
      '<a href="https://auth.acme.example/magic?token=SvTok12345678">Logga in</a>',
    ],
    [
      'uk',
      'Скористайтеся цим посиланням для входу у свій акаунт.',
      '<a href="https://auth.acme.example/magic?token=UkTok12345678">Увійти</a>',
    ],
  ];

  for (const [lang, subject, html] of positiveCases) {
    assert.match(
      extractMagicLink(subject, html) ?? '',
      /^https:\/\/auth\.acme\.example\/magic\?token=/,
      `expected ${lang} magic link to extract`,
    );
  }

  // Localized DESTRUCTIVE_TEXT must be rejected even on auth-shaped token URLs.
  const destructiveLabels = [
    ['pt_BR', 'Redefinir senha'],
    ['pt_PT', 'Terminar sessão'],
    ['es', 'Restablecer contraseña'],
    ['fr', 'Réinitialiser le mot de passe'],
    ['zh_CN', '重置密码'],
    ['zh_TW', '重設密碼'],
    ['de', 'Passwort zurücksetzen'],
    ['it', 'Reimposta password'],
    ['ja', 'パスワードをリセット'],
    ['ko', '비밀번호 재설정'],
    ['ru', 'Сбросить пароль'],
    ['nl', 'Wachtwoord resetten'],
    ['pl', 'Zresetuj hasło'],
    ['ar', 'إعادة تعيين كلمة المرور'],
    ['ar_cancel', 'إلغاء'],
    ['hi', 'पासवर्ड रीसेट करें'],
    ['tr', 'Şifreyi sıfırla'],
    ['id', 'Atur ulang kata sandi'],
    ['vi', 'Đặt lại mật khẩu'],
    ['th', 'รีเซ็ตรหัสผ่าน'],
    ['sv', 'Återställ lösenord'],
    ['uk', 'Скинути пароль'],
  ];
  for (const [lang, label] of destructiveLabels) {
    assert.equal(
      extractMagicLink(
        '',
        `<a href="https://auth.acme.example/verify?token=Destruct12345">${label}</a>`,
      ),
      null,
      `expected ${lang} destructive CTA "${label}" to be rejected`,
    );
  }

  // Localized BARE_URL_SECURITY_ALERT_RE must reject bare URLs in security alerts.
  const bareAlerts = [
    ['pt_BR', 'Se não foi você, proteja sua conta:'],
    ['pt_PT', 'Detetámos um novo início de sessão:'],
    ['es', 'Si no fuiste tú, revisa tu cuenta:'],
    ['fr', "Si ce n'était pas vous, sécurisez votre compte:"],
    ['zh_CN', '如果不是您本人操作，请查看：'],
    ['zh_TW', '若非您本人操作，請檢查：'],
    ['de', 'Falls Sie das nicht waren, melden Sie es hier:'],
    ['it', 'Se non sei stato tu, proteggi il tuo account:'],
    ['ja', '身に覚えがない場合はこちら:'],
    ['ko', '본인이 아닌 경우 즉시 확인하세요:'],
    ['ru', 'Если это были не вы, проверьте активность:'],
    ['nl', 'Als jij dit niet was, controleer je account:'],
    ['pl', 'Jeśli to nie Ty, zabezpiecz konto:'],
    ['ar', 'إذا لم تكن أنت، يرجى تأمين حسابك:'],
    ['hi', 'यदि यह आप नहीं थे, तो अपना खाता सुरक्षित करें:'],
    ['tr', 'Bu siz değilseniz hesabınızı güvenceye alın:'],
    ['id', 'Jika ini bukan Anda, amankan akun Anda:'],
    ['vi', 'Nếu đây không phải bạn, hãy bảo vệ tài khoản:'],
    ['th', 'หากไม่ใช่คุณ โปรดตรวจสอบบัญชีของคุณ:'],
    ['sv', 'Om det inte var du, skydda ditt konto:'],
    ['uk', 'Якщо це були не ви, захистіть акаунт:'],
  ];
  for (const [lang, prefix] of bareAlerts) {
    assert.equal(
      extractMagicLink(
        `${prefix} https://auth.acme.example/verify?token=AlertTok12345`,
      ),
      null,
      `expected ${lang} security alert bare URL to be rejected`,
    );
  }

  // Localized NON_AUTH_CTA_TEXT must reject transactional CTAs even on tracker URLs.
  const nonAuthCtas = [
    ['pt_BR', 'Entrar para ver saldo'],
    ['pt_PT', 'Iniciar sessão para ver fatura'],
    ['es', 'Iniciar sesión para ver factura'],
    ['fr', 'Se connecter pour voir la facture'],
    ['zh_CN', '登录查看账单'],
    ['zh_TW', '登入查看帳單'],
    ['de', 'Anmelden und Rechnung ansehen'],
    ['it', 'Accedi per visualizza fattura'],
    ['ja', 'ログインして請求書を表示'],
    ['ko', '로그인하여 청구서 보기'],
    ['ru', 'Войти чтобы посмотреть баланс'],
    ['nl', 'Inloggen om factuur bekijken'],
    ['pl', 'Zaloguj się, aby zobaczyć fakturę'],
    ['ar', 'تسجيل الدخول لـ عرض الفاتورة'],
    ['hi', 'लॉग इन करें और बिल देखें'],
    ['tr', 'Giriş yap ve fatura görüntüle'],
    ['id', 'Masuk untuk lihat tagihan'],
    ['vi', 'Đăng nhập để xem hóa đơn'],
    ['th', 'เข้าสู่ระบบเพื่อดูใบแจ้งหนี้'],
    ['sv', 'Logga in för att visa faktura'],
    ['uk', 'Увійти, щоб переглянути рахунок'],
  ];
  for (const [lang, label] of nonAuthCtas) {
    assert.equal(
      extractMagicLink(
        '',
        `<a href="https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2">${label}</a>`,
      ),
      null,
      `expected ${lang} non-auth CTA "${label}" to be rejected`,
    );
  }

  // Localized NEGATIVE_TRANSACTIONAL_INTENT_RE suppresses weak sign-in intent.
  const negTransactional = [
    ['pt_BR', 'Sua fatura mensal está pronta. Entrar para conferir.'],
    ['pt_PT', 'A sua fatura está disponível. Iniciar sessão para consultar.'],
    ['es', 'Tu factura está disponible. Iniciar sesión para revisar.'],
    ['fr', 'Votre facture mensuelle est prête. Se connecter pour voir.'],
    ['zh_CN', '您的账单已生成，请登录查看。'],
    ['zh_TW', '您的帳單已就緒，請登入查看。'],
    ['de', 'Ihre Rechnung ist bereit. Anmelden zum Prüfen.'],
    ['it', 'La tua fattura è pronta. Accedi per consultare.'],
    ['ja', '請求書が発行されました。ログインして確認してください。'],
    ['ko', '청구서가 준비되었습니다. 로그인하여 확인하세요.'],
    ['ru', 'Выписка готова. Войти в личный кабинет.'],
    ['nl', 'Uw factuur staat klaar. Inloggen om te bekijken.'],
    ['pl', 'Twoja faktura jest gotowa. Zaloguj się, aby sprawdzić.'],
    ['ar', 'كشف الحساب جاهز. تسجيل الدخول للمراجعة.'],
    ['hi', 'आपका स्टेटमेंट तैयार है। लॉग इन करें।'],
    ['tr', 'Hesap özeti hazır. Giriş yap ve incele.'],
    ['id', 'Konfirmasi pesanan Anda. Masuk untuk melihat.'],
    ['vi', 'Hóa đơn của bạn đã sẵn sàng. Đăng nhập để kiểm tra.'],
    ['th', 'ใบแจ้งหนี้ของคุณพร้อมแล้ว เข้าสู่ระบบเพื่อดูรายละเอียด'],
    ['sv', 'Din faktura är klar. Logga in för att kontrollera.'],
    ['uk', 'Ваша виписка готова. Увійти для перегляду.'],
  ];
  for (const [lang, text] of negTransactional) {
    assert.equal(
      extractMagicLink(
        text,
        `<p>${text}</p><a href="https://app.example/auth/session?token=aB3dE5gH7jK9mN1p">Open</a>`,
      ),
      null,
      `expected ${lang} negative transactional intent to suppress weak link`,
    );
  }
});

test('submitMagicLinkPage supports explicit confirm labels and refuses ambiguous labels across all 20 languages', () => {
  const explicitLabels = [
    ['pt_BR', 'Fazer login'],
    ['pt_PT', 'Iniciar sessão'],
    ['es', 'Iniciar sesión'],
    ['fr', 'Se connecter'],
    ['zh_CN', '确认登录'],
    ['zh_TW', '確認登入'],
    ['de', 'Anmeldung bestätigen'],
    ['it', 'Conferma accesso'],
    ['ja', 'ログインを確認'],
    ['ko', '로그인 확인'],
    ['ru', 'Войти'],
    ['nl', 'Inloggen bevestigen'],
    ['pl', 'Zaloguj się'],
    ['ar', 'تسجيل الدخول'],
    ['hi', 'लॉग इन करें'],
    ['tr', 'Giriş yap'],
    ['id', 'Masuk'],
    ['vi', 'Đăng nhập'],
    ['th', 'เข้าสู่ระบบ'],
    ['sv', 'Logga in'],
    ['uk', 'Увійти'],
  ];

  const ambiguousLabels = [
    ['pt_BR', 'Continuar'],
    ['pt_PT', 'Seguinte'],
    ['es', 'Siguiente'],
    ['fr', 'Continuer'],
    ['zh_CN', '继续'],
    ['zh_TW', '繼續'],
    ['de', 'Weiter'],
    ['it', 'Avanti'],
    ['ja', '続行'],
    ['ko', '계속'],
    ['ru', 'Продолжить'],
    ['nl', 'Doorgaan'],
    ['pl', 'Kontynuuj'],
    ['ar', 'متابعة'],
    ['hi', 'जारी रखें'],
    ['tr', 'Devam et'],
    ['id', 'Lanjutkan'],
    ['vi', 'Tiếp tục'],
    ['th', 'ดำเนินการต่อ'],
    ['sv', 'Fortsätt'],
    ['uk', 'Продовжити'],
  ];

  withDomStubs(({ StubElement, StubHTMLButtonElement, makeDoc }) => {
    for (const [lang, label] of explicitLabels) {
      const btn = new StubHTMLButtonElement({ textContent: label });
      const root = new StubElement();
      root.append(btn);
      const res = submitMagicLinkPage(makeDoc(root));
      assert.equal(
        res.clicked,
        true,
        `expected ${lang} explicit confirm "${label}" to click`,
      );
      assert.equal(btn.clickedCount, 1);
    }

    for (const [lang, label] of ambiguousLabels) {
      // Bare ambiguous button alone must NOT click.
      const bareBtn = new StubHTMLButtonElement({ textContent: label });
      const rootBare = new StubElement();
      rootBare.append(bareBtn);
      assert.equal(
        submitMagicLinkPage(makeDoc(rootBare)).clicked,
        false,
        `expected ${lang} ambiguous label "${label}" alone not to click`,
      );
      assert.equal(bareBtn.clickedCount, 0);

      // Ambiguous button alongside an explicit Sign in button must block click.
      const signInBtn = new StubHTMLButtonElement({ textContent: 'Sign in' });
      const ambigBtn = new StubHTMLButtonElement({ textContent: label });
      const rootMixed = new StubElement();
      rootMixed.append(signInBtn, ambigBtn);
      assert.equal(
        submitMagicLinkPage(makeDoc(rootMixed)).clicked,
        false,
        `expected ${lang} ambiguous label "${label}" to block mixed confirm page`,
      );
      assert.equal(signInBtn.clickedCount, 0);
    }
  });
});

test('isMagicLinkWaitText recognizes magic-link waiting screens and avoids false positives across all 20 languages', () => {
  const waitPrompts = [
    ['pt_BR', 'Enviamos um link de acesso para o seu e-mail.'],
    ['pt_PT', 'Enviámos uma ligação mágica para o seu e-mail.'],
    ['es', 'Hemos enviado un enlace de inicio de sesión a tu correo.'],
    ['fr', 'Nous avons envoyé un lien de connexion à votre adresse e-mail.'],
    ['zh_CN', '魔法链接已发送！'],
    ['zh_TW', '我們已將登入連結傳送至您的電子郵件。'],
    ['de', 'Wir haben Ihnen einen Anmeldelink per E-Mail gesendet.'],
    ['it', 'Abbiamo inviato un link di accesso alla tua email.'],
    ['ja', 'ログインリンクをメールで送信しました。'],
    ['ko', '이메일로 로그인 링크를 보냈습니다.'],
    ['ru', 'Мы отправили ссылку для входа на вашу электронную почту.'],
    ['nl', 'We hebben een inloglink naar je e-mail gestuurd.'],
    ['pl', 'Wysłaliśmy link do logowania na Twój adres e-mail.'],
    ['ar', 'لقد أرسلنا رابط تسجيل الدخول إلى بريدك الإلكتروني.'],
    ['hi', 'हमने आपके ईमेल पर एक लॉगिन लिंक भेजा है।'],
    ['tr', 'E-posta adresinize bir giriş bağlantısı gönderdik.'],
    ['id', 'Kami telah mengirim tautan masuk ke email Anda.'],
    ['vi', 'Chúng tôi đã gửi liên kết đăng nhập đến email của bạn.'],
    ['th', 'เราได้ส่งลิงก์เข้าสู่ระบบไปยังอีเมลของคุณแล้ว'],
    ['sv', 'Vi har skickat en inloggningslänk till din e-post.'],
    ['uk', 'Ми надіслали посилання для входу на вашу електронну пошту.'],
  ];

  for (const [lang, prompt] of waitPrompts) {
    assert.equal(
      isMagicLinkWaitText(prompt),
      true,
      `expected ${lang} wait prompt to match: ${prompt}`,
    );
  }

  const nonWaitPrompts = [
    ['pt_BR', 'Entrar com e-mail e senha'],
    ['es', 'Envíame un enlace mágico'],
    ['fr', 'Envoyer un lien magique'],
    ['de', 'Mit E-Mail und Passwort anmelden'],
    ['ru', 'Войти с помощью пароля'],
    ['uk', 'Увійти за допомогою пароля'],
    ['pl', 'Zaloguj się za pomocą hasła'],
    ['ar', 'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور'],
    ['hi', 'ईमेल और पासवर्ड से लॉग इन करें'],
    ['tr', 'E-posta ve şifre ile giriş yapın'],
    ['id', 'Masuk dengan email dan kata sandi'],
    ['vi', 'Đăng nhập bằng email và mật khẩu'],
    ['th', 'เข้าสู่ระบบด้วยอีเมลและรหัสผ่าน'],
    ['sv', 'Logga in med e-post och lösenord'],
    ['ja', 'メールアドレスとパスワードでログイン'],
    ['ko', '이메일과 비밀번호로 로그인'],
    ['zh_CN', '使用邮箱和密码登录'],
  ];

  for (const [lang, text] of nonWaitPrompts) {
    assert.equal(
      isMagicLinkWaitText(text),
      false,
      `expected ${lang} non-wait text not to match: ${text}`,
    );
  }
});

test('MAGIC_WAIT_CLICK_RE enforces word boundaries and avoids English prose false positives', () => {
  const redditParagraphs = [
    "First and foremost: You should pay for your email, it's the most important service you have online and you should have a business relationship with the operator of it. Most people will recommend paid email services, and it is unquestionably worth it.",
    "Second: Buy your own domain name, point it at your new email service. That way, you can easily migrate your email somewhere else in the future by pointing your domain name at someone else's service. I recommend you buy your own domain name for email regardless of what provider you choose.",
    'I am generally a fan of Fastmail, they\'re good people, been around a long time, and have human-operated ticket support. The CEO has answered one of my help desk tickets before. The name "fast" is accurate: it will load a folder of 20,000 emails near instantly and you can scroll smoothly across all of them. (If you want a referral link, let me know). Note that the human support can look at your emails with your permission, which is helpful, but obviously requires you trust them.',
    "Proton and Tuta are popular for end-to-end encrypted email. You do not have to trust them not to look at your email, because they can't. However, the downside to that is that the amount of services and features available to you are quite minimal because building features that work on encrypted mail is a lot more difficult.",
  ];

  assert.equal(isMagicLinkWaitText(redditParagraphs.join(' ')), false);

  withDomStubs(({ StubHTMLElement, makeQueryDoc }) => {
    const nodes = redditParagraphs.map(
      (textContent) =>
        new StubHTMLElement({
          textContent,
          width: 400,
          height: 80,
        }),
    );
    const doc = makeQueryDoc((sel) => (sel.includes('h1') ? nodes : []), nodes);
    assert.equal(findMagicLinkWaitAnchor(doc), null);
  });

  const falsePositives = [
    'Fastmail costs $5/mo for email. Let me know if you want a referral link.',
    'Bam! Great email client — here is a link.',
    'Open default email settings and copy your referral link.',
    'Open desktop email app using this link.',
    'Follow its email policy and check the link.',
    'Click the button in freemail to view the link.',
  ];
  for (const text of falsePositives) {
    assert.equal(
      isMagicLinkWaitText(text),
      false,
      `expected English prose not to match wait prompt: ${text}`,
    );
  }

  const truePositives = [
    'Nhấp vào liên kết trong email để đăng nhập.',
    'Bấm vào liên kết trong email để xác minh.',
    'Mở liên kết trong email để tiếp tục.',
    'Mở email của bạn và nhấp vào liên kết để đăng nhập.',
    'Nhap vao lien ket trong email de dang nhap.',
    'Mo lien ket trong email de dang nhap.',
    'Klik op de link in je e-mail om in te loggen.',
    'Open de link in je e-mail om door te gaan.',
    'Click the link in your email to sign in.',
    'Open it, then check your email for the link.',
    'اضغط على الرابط في البريد الإلكتروني لتسجيل الدخول.',
  ];
  for (const text of truePositives) {
    assert.equal(
      isMagicLinkWaitText(text),
      true,
      `expected legitimate wait prompt to match: ${text}`,
    );
  }
});
