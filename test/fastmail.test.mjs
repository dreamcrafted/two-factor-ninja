import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractCode } from '../dist-test/extract-code.mjs';
import {
  DEFAULT_JMAP_SESSION_URL,
  FastmailError,
  emailSetFailure,
  inboxIdFrom,
  isMailId,
  isRecentMail,
  mailFrom,
  mailNotice,
  normalizeJmapSessionUrl,
  openSession,
  parseRetryAfterMs,
  parseSession,
  syncInbox,
  trashEmail,
} from '../dist-test/fastmail.mjs';

const MAIL = 'urn:ietf:params:jmap:mail';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const sessionBody = {
  apiUrl: 'https://api.fastmail.com/jmap/api/',
  primaryAccounts: { [MAIL]: 'acc1' },
};

test('parseSession keeps a Fastmail api url', () => {
  const session = parseSession(sessionBody);
  assert.equal(session.apiUrl, 'https://api.fastmail.com/jmap/api/');
  assert.equal(session.accountId, 'acc1');
  assert.equal(session.inboxId, null);
});

test('parseSession accepts other Fastmail hosts', () => {
  for (const apiUrl of [
    'https://jmap.fastmail.com/jmap/api/',
    'https://www.fastmail.com/jmap/api/',
    'https://app.fastmail.com/jmap/api/',
  ]) {
    const session = parseSession({
      apiUrl,
      primaryAccounts: { [MAIL]: 'acc1' },
    });
    assert.equal(session.apiUrl, apiUrl);
  }
});

test('parseSession rejects an unexpected api url', () => {
  assert.throws(
    () =>
      parseSession({
        apiUrl: 'https://evil.example/jmap/',
        primaryAccounts: { [MAIL]: 'acc1' },
      }),
    (error) =>
      error instanceof FastmailError &&
      error.message === 'unexpected api url (evil.example)',
  );
  assert.throws(
    () =>
      parseSession({
        apiUrl: 'https://notfastmail.com/jmap/api/',
        primaryAccounts: { [MAIL]: 'acc1' },
      }),
    (error) => error instanceof FastmailError,
  );
});

test('inboxIdFrom reads the first mailbox id', () => {
  assert.equal(
    inboxIdFrom({
      methodResponses: [['Mailbox/query', { ids: ['inbox1'] }, 'mb']],
    }),
    'inbox1',
  );
  assert.equal(inboxIdFrom({ methodResponses: [] }), null);
});

test('mailFrom joins the subject, preview, and text body', () => {
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm1',
              subject: 'Sign-in',
              preview: 'short',
              from: [{ name: 'Bank', email: 'a@b.c' }],
              receivedAt: '2026-11-04T00:00:00Z',
              textBody: [{ partId: 'p1' }],
              bodyValues: {
                p1: { value: 'Your verification code is 123456' },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].sender, 'Bank');
  assert.equal(hits[0].preview, 'Sign-in');
  assert.match(hits[0].text, /123456/);
});

test('mailNotice shows the subject and the start of the body', () => {
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm1',
              subject: 'Sign-in',
              preview: 'short',
              from: [{ name: 'Bank', email: 'a@b.c' }],
              receivedAt: '2026-11-04T00:00:00Z',
              textBody: [{ partId: 'p1' }],
              bodyValues: {
                p1: { value: 'Your verification code is 123456' },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });
  const notice = mailNotice(hits[0]);
  assert.equal(notice.startsWith('Sign-in\n'), true);
  assert.match(notice, /123456/);
  assert.equal(notice.includes('Sign-in Sign-in'), false);
});

test('mailNotice stays within the toast length', () => {
  const notice = mailNotice({
    preview: 'Sign-in',
    text: `Sign-in ${'word '.repeat(200)}`,
  });
  assert.equal(notice.startsWith('Sign-in\n'), true);
  assert.ok(notice.length <= 240);
  assert.equal(notice.endsWith('\u2026'), true);
});

test('mailFrom reads a code that is only in the html body', () => {
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm1',
              subject: 'Sign-in',
              preview: 'Open this message',
              from: [{ name: 'Bank' }],
              receivedAt: '2026-11-04T00:00:00Z',
              textBody: [],
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<style>.n{color:#111111}</style><script>var x = 999999</script><p>Your verification code is <b>654&#51;21</b></p>',
                },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });
  assert.match(hits[0].text, /654321/);
  assert.doesNotMatch(hits[0].text, /<b>/);
  assert.doesNotMatch(hits[0].text, /999999/);
  assert.doesNotMatch(hits[0].text, /111111/);
});

test('mailFrom extracts a magic link from raw HTML anchors', () => {
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-link',
              subject: 'Sign in to Linear',
              preview: 'Use the link below',
              from: [{ name: 'Linear' }],
              receivedAt: '2026-11-04T00:00:00Z',
              textBody: [],
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p><a href="https://linear.app/auth/magic?token=secret123456">Sign in to Linear</a></p>',
                },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });
  assert.equal(
    hits[0]?.magicLink,
    'https://linear.app/auth/magic?token=secret123456',
  );
});

test('a message from the last two minutes counts as recent', () => {
  const now = Date.parse('2026-11-19T15:00:00Z');
  assert.equal(isRecentMail('2026-11-19T14:59:30Z', now), true);
  assert.equal(isRecentMail('2026-11-19T14:58:00Z', now), true);
  assert.equal(isRecentMail('2026-11-19T14:57:59Z', now), false);
  assert.equal(isRecentMail('', now), false);
  assert.equal(isRecentMail('2026-11-19T15:00:20Z', now), true);
});

test('a JMAP method error is a FastmailError', () => {
  assert.throws(
    () =>
      mailFrom({
        methodResponses: [['error', { type: 'accountNotFound' }, 'g']],
      }),
    (error) => error instanceof FastmailError && error.message === 'accountNotFound',
  );
});

test('syncInbox loads the session, inbox, and message', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url === 'https://api.fastmail.com/jmap/session') {
      assert.equal(init.headers.Authorization, 'Bearer token-value');
      return jsonResponse(sessionBody);
    }
    const body = JSON.parse(init.body);
    const method = body.methodCalls[0][0];
    if (method === 'Mailbox/query') {
      return jsonResponse({
        methodResponses: [['Mailbox/query', { ids: ['inbox1'] }, 'mb']],
      });
    }
    const query = body.methodCalls[0][1];
    assert.equal(query.filter.inMailbox, 'inbox1');
    assert.equal(query.filter.after, '2026-11-03T00:00:00.000Z');
    assert.equal(query.limit, 16);
    const get = body.methodCalls[1][1];
    assert.equal(body.methodCalls[1][0], 'Email/get');
    assert.equal(get.fetchHTMLBodyValues, true);
    assert.equal(get.fetchTextBodyValues, true);
    assert.ok(get.properties.includes('htmlBody'));
    assert.ok(get.properties.includes('header:List-Unsubscribe'));
    assert.ok(get.properties.includes('header:List-Unsubscribe-Post'));
    assert.ok(get.properties.includes('header:Precedence'));
    return jsonResponse({
      methodResponses: [
        ['Email/query', { ids: ['m1'] }, 'q'],
        [
          'Email/get',
          {
            list: [
              {
                id: 'm1',
                subject: 'Your verification code is 123456',
                preview: 'Your verification code is 123456',
                from: [{ email: 'codes@bank.example' }],
                receivedAt: '2026-11-04T00:00:00Z',
                textBody: [{ partId: 'p1' }],
                bodyValues: { p1: { value: 'code 123456' } },
              },
            ],
          },
          'g',
        ],
      ],
    });
  };

  const result = await syncInbox(
    'token-value',
    null,
    '2026-11-03T00:00:00.000Z',
    fetchImpl,
  );
  assert.equal(result.session.inboxId, 'inbox1');
  assert.equal(result.mail[0].sender, 'codes@bank.example');
  assert.match(result.mail[0].text, /123456/);

  calls.length = 0;
  await syncInbox(
    'token-value',
    result.session,
    '2026-11-03T00:00:00.000Z',
    fetchImpl,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.fastmail.com/jmap/api/');
});

test('a mail id is one opaque token', () => {
  assert.equal(isMailId('m1'), true);
  assert.equal(isMailId(''), false);
  assert.equal(isMailId('a b'), false);
  assert.equal(isMailId('__proto__'), false);
});

test('emailSetFailure accepts only that email update', () => {
  assert.equal(
    emailSetFailure(
      { methodResponses: [['Email/set', { updated: { m1: null } }, 'del']] },
      'm1',
    ),
    null,
  );
  assert.equal(
    emailSetFailure(
      {
        methodResponses: [
          ['Email/set', { notUpdated: { m1: { type: 'notFound' } } }, 'del'],
        ],
      },
      'm1',
    ),
    'notFound',
  );
  assert.equal(
    emailSetFailure(
      { methodResponses: [['Email/set', { updated: { other: null } }, 'del']] },
      'm1',
    ),
    'mail delete failed',
  );
});

test('trashEmail moves only that message into trash', async () => {
  const calls = [];
  const session = {
    apiUrl: 'https://api.fastmail.com/jmap/api/',
    accountId: 'acc1',
    inboxId: 'inbox1',
    trashId: null,
  };
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    const method = body.methodCalls[0][0];
    if (method === 'Mailbox/query') {
      assert.equal(body.methodCalls[0][1].filter.role, 'trash');
      return jsonResponse({
        methodResponses: [['Mailbox/query', { ids: ['trash1'] }, 'trash']],
      });
    }
    const update = body.methodCalls[0][1].update;
    const ids = Object.keys(update);
    assert.equal(ids.length, 1);
    assert.deepEqual(update[ids[0]], { mailboxIds: { trash1: true } });
    return jsonResponse({
      methodResponses: [['Email/set', { updated: { [ids[0]]: null } }, 'del']],
    });
  };
  const next = await trashEmail('token-value', session, 'm1', fetchImpl);
  assert.equal(next.trashId, 'trash1');
  assert.equal(calls[0].methodCalls[0][0], 'Mailbox/query');
  assert.equal(calls[1].methodCalls[0][0], 'Email/set');
  assert.deepEqual(Object.keys(calls[1].methodCalls[0][1].update), ['m1']);

  calls.length = 0;
  await trashEmail('token-value', next, 'm2', fetchImpl);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].methodCalls[0][0], 'Email/set');
  assert.deepEqual(Object.keys(calls[0].methodCalls[0][1].update), ['m2']);
});

test('trashEmail does not call Fastmail for a bad id', async () => {
  const fetchImpl = async () => {
    throw new Error('should not fetch');
  };
  await assert.rejects(
    trashEmail('token-value', null, 'bad id', fetchImpl),
    (error) => error instanceof FastmailError && error.message === 'bad message id',
  );
});

test('syncInbox reports a rejected token', async () => {
  const fetchImpl = async () => new Response('no', { status: 401 });
  await assert.rejects(
    syncInbox('bad', null, '2026-11-03T00:00:00.000Z', fetchImpl),
    (error) => error instanceof FastmailError && error.status === 401,
  );
});

test('fastmail validates session.apiUrl in jmap, scrubs error token prefixes, joins inline tags, and avoids entity double-decode', async () => {
  // Reject caller-provided session with non-Fastmail apiUrl before sending Bearer token.
  let fetched = false;
  await assert.rejects(
    syncInbox(
      'secret-token',
      {
        apiUrl: 'https://evil.example/steal',
        accountId: 'acc1',
        inboxId: 'inbox1',
        trashId: null,
      },
      '2026-11-03T00:00:00.000Z',
      async () => {
        fetched = true;
        return jsonResponse({});
      },
    ),
    (err) => err instanceof FastmailError && /unexpected api url/i.test(err.message),
  );
  assert.equal(fetched, false);

  // Scrub token + Bearer prefix before slicing 120 chars.
  const secretToken = 'fmu1-SUPERSECRETTOKEN1234567890';
  const leakyBody = `${'x'.repeat(95)} invalid Bearer ${secretToken} rejected`;
  await assert.rejects(
    syncInbox(
      secretToken,
      null,
      '2026-11-03T00:00:00.000Z',
      async () => new Response(leakyBody, { status: 401 }),
    ),
    (err) =>
      err instanceof FastmailError &&
      !err.message.includes('fmu1') &&
      !err.message.includes('SUPERSECRET'),
  );

  // Inline phrasing tags do not split codes, entities decode once, and Email/query order is preserved.
  const ordered = mailFrom({
    methodResponses: [
      ['Email/query', { ids: ['m-new', 'm-old'] }, 'q'],
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-old',
              subject: 'Old',
              preview: 'Old',
              from: [{ name: '   ', email: 'noreply@bank.example' }],
              receivedAt: '2026-11-04T00:00:00Z',
              htmlBody: [{ partId: 'p1' }],
              bodyValues: {
                p1: { value: '<p>Code: &amp;lt;test&amp;gt; <span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span></p>' },
              },
            },
            {
              id: 'm-new',
              subject: 'New',
              preview: 'New',
              from: [{ name: 'Acme', email: 'auth@acme.example' }],
              receivedAt: '2026-11-04T00:01:00Z',
              textBody: [{ partId: 'p1' }],
              bodyValues: { p1: { value: 'Your code is 654321' } },
            },
          ],
        },
        'g',
      ],
    ],
  });
  assert.equal(ordered[0].id, 'm-new');
  assert.equal(ordered[0].senderEmail, 'auth@acme.example');
  assert.equal(ordered[1].id, 'm-old');
  assert.equal(ordered[1].sender, 'noreply@bank.example');
  assert.match(ordered[1].text, /123456/);
  assert.match(ordered[1].text, /&lt;test&gt;/);
});

test('P1 #19 & P2 #9: HTML whitespace collapse before slice, inline tag spacing, </style >, entities/zero-width, 429 Retry-After, JSON/id validation, and mailNotice dedup', async () => {
  // 18KB whitespace-padded HTML template still preserves OTP after collapsing before MAIL_TEXT_LIMIT
  const paddedHtml = `<style>body{color:#000}</style >${'   \n  '.repeat(3500)}<p><span>Your</span><span>verification</span><span>code</span><span>482913</span></p>`;
  const paddedHits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-padded',
              subject: 'Verify',
              preview: 'Open to view',
              from: [{ name: 'Acme', email: 'auth@acme.com' }],
              receivedAt: '2026-11-04T00:00:00Z',
              textBody: [],
              htmlBody: [{ partId: 'h1' }],
              bodyValues: { h1: { value: paddedHtml } },
            },
          ],
        },
        'g',
      ],
    ],
  });
  assert.equal(extractCode(paddedHits[0].text), '482913');

  // <td> digit boxes, <b>PIN</b><span>4829</span>, and &ndash;/&thinsp;/&zwnj;/&shy; entities
  const entityHits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-td',
              subject: 'Code',
              preview: '',
              from: [{ name: 'Bank' }],
              receivedAt: '2026-11-04T00:00:00Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p>Your verification code:</p><table><tr><td>4</td><td>8</td><td>2</td><td>9</td><td>1</td><td>3</td></tr></table>',
                },
              },
            },
            {
              id: 'm-pin',
              subject: 'PIN',
              preview: '',
              from: [{ name: 'Bank' }],
              receivedAt: '2026-11-04T00:00:00Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: { h1: { value: '<p><b>PIN</b><span>4829</span></p>' } },
            },
            {
              id: 'm-ent',
              subject: 'Verify',
              preview: '',
              from: [{ name: 'Bank' }],
              receivedAt: '2026-11-04T00:00:00Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p>Your code is 123&ndash;456</p><p>Alt: 654&zwnj;321</p>',
                },
              },
            },
            // Invalid prototype/empty mail IDs are dropped
            { id: '__proto__', subject: 'Bad', preview: '', receivedAt: '' },
            { id: '', subject: 'Empty', preview: '', receivedAt: '' },
          ],
        },
        'g',
      ],
    ],
  });
  assert.equal(entityHits.length, 3);
  assert.equal(extractCode(entityHits[0].text), '482913');
  assert.equal(extractCode(entityHits[1].text), '4829');
  assert.equal(extractCode(entityHits[2].text), '123456');

  // Avoid duplicating identical preview + plainBody + htmlBody in mailNotice
  const dedupHits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-dedup',
              subject: 'Login code',
              preview: 'Your verification code is 482913',
              from: [{ name: 'Acme' }],
              receivedAt: '2026-11-04T00:00:00Z',
              textBody: [{ partId: 't1' }],
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                t1: { value: 'Your verification code is 482913' },
                h1: { value: '<p>Your verification code is 482913</p>' },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });
  const notice = mailNotice(dedupHits[0]);
  assert.equal(notice, 'Login code\nYour verification code is 482913');

  // parseSession rejects empty accountId
  assert.throws(
    () =>
      parseSession({
        apiUrl: 'https://api.fastmail.com/jmap/api/',
        primaryAccounts: { [MAIL]: '' },
      }),
    (err) => err instanceof FastmailError && err.message === 'no mail account',
  );

  // Non-JSON 200 throws FastmailError instead of raw SyntaxError
  await assert.rejects(
    syncInbox(
      'token-value',
      null,
      '2026-11-03T00:00:00.000Z',
      async () => new Response('<html>Maintenance</html>', { status: 200 }),
    ),
    (err) => err instanceof FastmailError && err.message === 'invalid json response',
  );

  // HTTP 429 parses Retry-After into retryAfterMs and sets preserveSession = true
  assert.equal(parseRetryAfterMs('45'), 45_000);
  const now = Date.parse('2026-11-04T12:00:00Z');
  assert.equal(parseRetryAfterMs('Wed, 04 Nov 2026 12:01:30 GMT', now), 90_000);
  await assert.rejects(
    syncInbox(
      'token-value',
      {
        apiUrl: 'https://api.fastmail.com/jmap/api/',
        accountId: 'acc1',
        inboxId: 'inbox1',
        trashId: null,
      },
      '2026-11-03T00:00:00.000Z',
      async () =>
        new Response('rate limited', {
          status: 429,
          headers: { 'Retry-After': '30' },
        }),
    ),
    (err) =>
      err instanceof FastmailError &&
      err.status === 429 &&
      err.retryAfterMs === 30_000 &&
      err.preserveSession === true,
  );
});

test('mailFrom skips HTML parts duplicated in textBody and strips raw HTML/CSS hex colors', () => {
  const redditHtml = `
    <html>
      <head>
        <!-- verification code placeholder comment -->
        <style>.meta { color: #809399; background: #000001; }</style>
      </head>
      <body>
        <p>Research before posting. &bull; 1 votes &middot; 6s ago</p>
        <a href="https://click.redditmail.com/CL0/https:%2F%2Fwww.reddit.com%2Fr%2Fzen_browser%2Fcomments%2F1you65w%2Fthread%2F/1/010001/AbCdSsO123auth456token=452">View Reply</a>
        <div>548 Market St., #16093, San Francisco, CA 94104-5401</div>
      </body>
    </html>
  `;
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-html-only',
              subject: 'u/alice replied to your comment in r/zen_browser',
              preview: 'Research before posting.',
              from: [{ name: 'Reddit', email: 'noreply@redditmail.com' }],
              receivedAt: '2026-12-20T04:30:02Z',
              textBody: [{ partId: '1', type: 'text/html' }],
              htmlBody: [{ partId: '1', type: 'text/html' }],
              bodyValues: { '1': { value: redditHtml } },
            },
          ],
        },
        'g',
      ],
    ],
  });
  assert.equal(hits.length, 1);
  assert.doesNotMatch(hits[0].text, /<style|<html|#809399|#000001/i);
  assert.match(hits[0].text, /•/);
  assert.match(hits[0].text, /·/);
  assert.equal(extractCode(hits[0].text), null);
  assert.equal(hits[0].magicLink, null);
});

test('mailFrom converts text/html parts inside textBody even when htmlBody is absent', () => {
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-html-in-textbody',
              subject: 'Your sign-in code',
              preview: 'Use 482913 to continue',
              from: [{ name: 'Acme', email: 'no-reply@acme.example' }],
              receivedAt: '2026-12-20T04:30:02Z',
              textBody: [{ partId: '1', type: 'text/html' }],
              bodyValues: {
                '1': {
                  value:
                    '<html><style>p{color:#123456}</style><body><p>Your code is <strong>482913</strong></p></body></html>',
                },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });
  assert.equal(hits.length, 1);
  assert.doesNotMatch(hits[0].text, /<html|<style|#123456/i);
  assert.equal(extractCode(hits[0].text), '482913');
});

test('parseRetryAfterMs handles past dates, >1h clamp, and invalid values', () => {
  const now = Date.parse('2026-11-04T12:00:00Z');
  assert.equal(parseRetryAfterMs('Wed, 04 Nov 2026 11:59:00 GMT', now), 0);
  assert.equal(parseRetryAfterMs('Wed, 04 Nov 2026 15:00:00 GMT', now), 3_600_000);
  assert.equal(parseRetryAfterMs('9999', now), 3_600_000);
  assert.equal(parseRetryAfterMs('0', now), 0);
  assert.equal(parseRetryAfterMs('-5', now), null);
  assert.equal(parseRetryAfterMs('', now), null);
  assert.equal(parseRetryAfterMs('   ', now), null);
  assert.equal(parseRetryAfterMs(null, now), null);
  assert.equal(parseRetryAfterMs(undefined, now), null);
  assert.equal(parseRetryAfterMs('not-a-date', now), null);
  assert.equal(parseRetryAfterMs('12s', now), null);
});

test('failedResponse handles HTTP 503 rate-limit, URL-encoded token scrubbing, and response.text throw', async () => {
  const session = {
    apiUrl: 'https://api.fastmail.com/jmap/api/',
    accountId: 'acc1',
    inboxId: 'inbox1',
    trashId: null,
  };

  await assert.rejects(
    syncInbox(
      'token-value',
      session,
      '2026-11-03T00:00:00.000Z',
      async () =>
        new Response('service unavailable', {
          status: 503,
          headers: { 'Retry-After': '15' },
        }),
    ),
    (err) =>
      err instanceof FastmailError &&
      err.status === 503 &&
      err.retryAfterMs === 15_000 &&
      err.preserveSession === true,
  );

  // URL-encoded token substring is scrubbed from error messages
  const rawToken = 'fmu1-abc+def/ghi=123';
  const encodedToken = encodeURIComponent(rawToken);
  await assert.rejects(
    syncInbox(
      rawToken,
      session,
      '2026-11-03T00:00:00.000Z',
      async () =>
        new Response(`rejected param=${encodedToken} please retry`, {
          status: 400,
        }),
    ),
    (err) =>
      err instanceof FastmailError &&
      !err.message.includes(encodedToken) &&
      !err.message.includes(rawToken) &&
      err.message.includes('param=token'),
  );

  // response.text() throwing falls back to the caller-provided fallback message
  const brokenResponse = {
    ok: false,
    status: 502,
    headers: new Headers(),
    text: async () => {
      throw new Error('stream aborted');
    },
  };
  await assert.rejects(
    syncInbox('token-value', null, '2026-11-03T00:00:00.000Z', async () => brokenResponse),
    (err) =>
      err instanceof FastmailError &&
      err.status === 502 &&
      err.message === 'session failed' &&
      err.preserveSession === false,
  );
  await assert.rejects(
    syncInbox('token-value', session, '2026-11-03T00:00:00.000Z', async () => brokenResponse),
    (err) =>
      err instanceof FastmailError &&
      err.status === 502 &&
      err.message === 'jmap failed' &&
      err.preserveSession === false,
  );
});

test('trashEmail and syncInbox cover missing mailboxes, notUpdated, and session-less trash', async () => {
  const session = {
    apiUrl: 'https://api.fastmail.com/jmap/api/',
    accountId: 'acc1',
    inboxId: null,
    trashId: null,
  };

  // syncInbox throws 'no inbox' when Mailbox/query returns empty
  await assert.rejects(
    syncInbox('tok', session, '2026-11-03T00:00:00.000Z', async () =>
      jsonResponse({
        methodResponses: [['Mailbox/query', { ids: [] }, 'mb']],
      }),
    ),
    (err) => err instanceof FastmailError && err.message === 'no inbox',
  );

  // trashEmail throws 'no trash' when Mailbox/query returns empty
  await assert.rejects(
    trashEmail('tok', session, 'm1', async () =>
      jsonResponse({
        methodResponses: [['Mailbox/query', { ids: [] }, 'trash']],
      }),
    ),
    (err) => err instanceof FastmailError && err.message === 'no trash',
  );

  // trashEmail throws FastmailError when Email/set reports notUpdated
  await assert.rejects(
    trashEmail('tok', { ...session, trashId: 'trash1' }, 'm1', async () =>
      jsonResponse({
        methodResponses: [
          ['Email/set', { notUpdated: { m1: { type: 'forbidden' } } }, 'del'],
        ],
      }),
    ),
    (err) => err instanceof FastmailError && err.message === 'forbidden',
  );

  // emailSetFailure handles missing detail.type and bounds long reasons to 80 chars
  assert.equal(
    emailSetFailure(
      { methodResponses: [['Email/set', { notUpdated: { m1: {} } }, 'del']] },
      'm1',
    ),
    'rejected',
  );
  assert.equal(
    emailSetFailure(
      {
        methodResponses: [
          ['Email/set', { notUpdated: { m1: { type: 'x'.repeat(120) } } }, 'del'],
        ],
      },
      'm1',
    ).length,
    80,
  );

  // session-less trashEmail calls openSession first
  const seenUrls = [];
  const next = await trashEmail('tok', null, 'm1', async (url, init) => {
    seenUrls.push(url);
    if (url === 'https://api.fastmail.com/jmap/session') {
      return jsonResponse(sessionBody);
    }
    const body = JSON.parse(init.body);
    if (body.methodCalls[0][0] === 'Mailbox/query') {
      return jsonResponse({
        methodResponses: [['Mailbox/query', { ids: ['trash1'] }, 'trash']],
      });
    }
    return jsonResponse({
      methodResponses: [['Email/set', { updated: { m1: null } }, 'del']],
    });
  });
  assert.equal(seenUrls[0], 'https://api.fastmail.com/jmap/session');
  assert.equal(next.trashId, 'trash1');
});

test('parseSession rejects non-HTTPS, credentialed, and unparseable apiUrl', () => {
  assert.throws(
    () =>
      parseSession({
        apiUrl: 'http://api.fastmail.com/jmap/api/',
        primaryAccounts: { [MAIL]: 'acc1' },
      }),
    (err) => err instanceof FastmailError && /unexpected api url/i.test(err.message),
  );
  assert.throws(
    () =>
      parseSession({
        apiUrl: 'https://user:pass@api.fastmail.com/jmap/api/',
        primaryAccounts: { [MAIL]: 'acc1' },
      }),
    (err) => err instanceof FastmailError && /unexpected api url/i.test(err.message),
  );
  assert.throws(
    () =>
      parseSession({
        apiUrl: 'not-a-valid-url',
        primaryAccounts: { [MAIL]: 'acc1' },
      }),
    (err) =>
      err instanceof FastmailError &&
      err.message === 'unexpected api url (unparseable)',
  );
  assert.throws(
    () => parseSession(null),
    (err) => err instanceof FastmailError && err.message === 'bad session',
  );
});

test('readJson/failedResponse preserveSession behavior for 200 invalid JSON vs 401/500', async () => {
  const session = {
    apiUrl: 'https://api.fastmail.com/jmap/api/',
    accountId: 'acc1',
    inboxId: 'inbox1',
    trashId: null,
  };
  await assert.rejects(
    syncInbox(
      'tok',
      session,
      '2026-11-03T00:00:00.000Z',
      async () => new Response('{broken', { status: 200 }),
    ),
    (err) =>
      err instanceof FastmailError &&
      err.status === 200 &&
      err.preserveSession === true,
  );
  await assert.rejects(
    syncInbox(
      'tok',
      session,
      '2026-11-03T00:00:00.000Z',
      async () => new Response('{broken', { status: 500 }),
    ),
    (err) =>
      err instanceof FastmailError &&
      err.status === 500 &&
      err.preserveSession === false,
  );
  await assert.rejects(
    syncInbox(
      'tok',
      session,
      '2026-11-03T00:00:00.000Z',
      async () => new Response('{broken', { status: 401 }),
    ),
    (err) =>
      err instanceof FastmailError &&
      err.status === 401 &&
      err.preserveSession === false,
  );
});

test('isMailId rejects prototype keys, length >200, and control characters', () => {
  assert.equal(isMailId('constructor'), false);
  assert.equal(isMailId('prototype'), false);
  assert.equal(isMailId('__proto__'), false);
  assert.equal(isMailId('a'.repeat(200)), true);
  assert.equal(isMailId('a'.repeat(201)), false);
  assert.equal(isMailId('id\n1'), false);
  assert.equal(isMailId('id\t1'), false);
  assert.equal(isMailId('id\x001'), false);
  assert.equal(isMailId('id\x7f1'), false);
});

test('htmlToText handles unclosed style/script, non-boundary <scriptx>, surrogate entities, and xhtml in textBody', () => {
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-unclosed-script',
              subject: 'Verify',
              preview: '',
              from: [{ name: 'Acme' }],
              receivedAt: '2026-12-20T04:30:02Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value: '<p>Your code is 123456</p><script>var secret = 999999',
                },
              },
            },
            {
              id: 'm-unclosed-style',
              subject: 'Verify',
              preview: '',
              from: [{ name: 'Acme' }],
              receivedAt: '2026-12-20T04:30:02Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value: '<p>Your code is 654321</p><style>body{color:#888888',
                },
              },
            },
            {
              id: 'm-scriptx',
              subject: 'Verify',
              preview: '',
              from: [{ name: 'Acme' }],
              receivedAt: '2026-12-20T04:30:02Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value: '<scriptx><p>Your verification code is 246810</p></scriptx>',
                },
              },
            },
            {
              id: 'm-surrogate',
              subject: 'Verify',
              preview: '',
              from: [{ name: 'Acme' }],
              receivedAt: '2026-12-20T04:30:02Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value: '<p>Code 135790 &#xD800; &#55296; &#x110000;</p>',
                },
              },
            },
            {
              id: 'm-xhtml',
              subject: 'Verify',
              preview: '',
              from: [{ name: 'Acme' }],
              receivedAt: '2026-12-20T04:30:02Z',
              textBody: [{ partId: 'x1', type: 'application/xhtml+xml' }],
              bodyValues: {
                x1: {
                  value:
                    '<html><style>p{color:#111111}</style><body><p>Your code is 975310</p></body></html>',
                },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });
  assert.equal(hits.length, 5);
  assert.equal(extractCode(hits[0].text), '123456');
  assert.doesNotMatch(hits[0].text, /999999/);
  assert.equal(extractCode(hits[1].text), '654321');
  assert.doesNotMatch(hits[1].text, /888888/);
  assert.equal(extractCode(hits[2].text), '246810');
  assert.match(hits[3].text, /&#xD800;/);
  assert.match(hits[3].text, /&#55296;/);
  assert.match(hits[3].text, /&#x110000;/);
  assert.equal(extractCode(hits[3].text), '135790');
  assert.doesNotMatch(hits[4].text, /<style|<html|#111111/i);
  assert.equal(extractCode(hits[4].text), '975310');
});

test('mailFrom flags bulk/list headers and suppresses magicLink while leaving transactional emails untouched', () => {
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-list-unsub',
              subject: 'Sign in to Acme Digest',
              preview: 'Weekly roundup',
              from: [{ name: 'Acme Digest', email: 'digest@acme.example' }],
              receivedAt: '2026-12-20T04:30:02Z',
              'header:List-Unsubscribe': '<mailto:unsub@acme.example>',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p><a href="https://auth.acme.example/magic?token=REALTOKEN12345">Sign in</a></p>',
                },
              },
            },
            {
              id: 'm-list-unsub-post',
              subject: 'One-click unsubscribe list',
              preview: 'Community thread',
              from: [{ name: 'Forum', email: 'noreply@forum.example' }],
              receivedAt: '2026-12-20T04:30:03Z',
              'header:List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p><a href="https://auth.forum.example/magic?token=FORUMTOKEN1234">Sign in</a></p>',
                },
              },
            },
            {
              id: 'm-prec-bulk',
              subject: 'Special offer',
              preview: 'Use link',
              from: [{ name: 'Shop', email: 'promo@shop.example' }],
              receivedAt: '2026-12-20T04:30:04Z',
              'header:Precedence': 'bulk',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p><a href="https://auth.shop.example/magic?token=PROMOTOKEN1234">Sign in</a></p>',
                },
              },
            },
            {
              id: 'm-prec-list',
              subject: 'Mailing list post',
              preview: 'List digest',
              from: [{ name: 'List', email: 'list@lists.example' }],
              receivedAt: '2026-12-20T04:30:05Z',
              'header:Precedence': 'List',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p><a href="https://auth.lists.example/magic?token=LISTTOKEN12345">Sign in</a></p>',
                },
              },
            },
            {
              id: 'm-prec-junk',
              subject: 'Automated bulk mail',
              preview: 'Bulk notice',
              from: [{ name: 'Bulk', email: 'bulk@news.example' }],
              receivedAt: '2026-12-20T04:30:06Z',
              'header:Precedence': 'junk',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p><a href="https://auth.news.example/magic?token=JUNKTOKEN12345">Sign in</a></p>',
                },
              },
            },
            {
              id: 'm-transactional',
              subject: 'Your sign-in link',
              preview: 'Use this link',
              from: [{ name: 'Acme', email: 'auth@acme.example' }],
              receivedAt: '2026-12-20T04:30:07Z',
              'header:List-Unsubscribe': null,
              'header:List-Unsubscribe-Post': '   ',
              'header:Precedence': 'normal',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p><a href="https://auth.acme.example/magic?token=VALIDTOKEN1234">Sign in to Acme</a></p>',
                },
              },
            },
            {
              id: 'm-auto-submitted',
              subject: 'Your magic link to sign in',
              preview: 'Auto-generated transactional auth',
              from: [{ name: 'Linear', email: 'login@linear.example' }],
              receivedAt: '2026-12-20T04:30:08Z',
              'header:Auto-Submitted': 'auto-generated',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p><a href="https://linear.example/auth/magic?token=AUTOAUTH123456">Sign in</a></p>',
                },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });

  assert.equal(hits.length, 7);
  for (let i = 0; i < 5; i += 1) {
    assert.equal(hits[i].isBulk, true, `expected bulk flag on ${hits[i].id}`);
    assert.equal(hits[i].magicLink, null, `expected null magicLink on ${hits[i].id}`);
  }
  assert.equal(hits[5].isBulk, undefined);
  assert.equal('isBulk' in hits[5], false);
  assert.equal(
    hits[5].magicLink,
    'https://auth.acme.example/magic?token=VALIDTOKEN1234',
  );
  assert.equal(hits[6].isBulk, undefined);
  assert.equal(
    hits[6].magicLink,
    'https://linear.example/auth/magic?token=AUTOAUTH123456',
  );
});

test('fastmail joins pretty-printed td/th OTP cells and strips HTML comments before slicing', () => {
  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-pretty-td',
              subject: 'Verify',
              preview: '',
              from: [{ name: 'Acme', email: 'auth@acme.example' }],
              receivedAt: '2026-12-20T04:30:00Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p>Your verification code:</p><table><tr>\n  <td><span>4</span></td>\n  <td><span>8</span></td>\n  <td><span>2</span></td>\n  <td><span>9</span></td>\n  <td><span>1</span></td>\n  <td><span>3</span></td>\n</tr></table>',
                },
              },
            },
            {
              id: 'm-pretty-th',
              subject: 'Verify',
              preview: '',
              from: [{ name: 'Acme', email: 'auth@acme.example' }],
              receivedAt: '2026-12-20T04:30:01Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value:
                    '<p>Your login code:</p><table><tr><th>7</th>\n<th>3</th>\n<th>1</th>\n<th>9</th>\n<th>0</th>\n<th>4</th></tr></table>',
                },
              },
            },
            {
              id: 'm-comment-padded',
              subject: 'Magic link',
              preview: 'Sign in',
              from: [{ name: 'Linear', email: 'auth@linear.example' }],
              receivedAt: '2026-12-20T04:30:02Z',
              htmlBody: [{ partId: 'h1' }],
              bodyValues: {
                h1: {
                  value: `<!-- ${'x'.repeat(70_000)} --><p>Your verification code is 567890</p><a href="https://linear.example/auth/magic?token=AFTERCOMMENT123">Sign in to Linear</a>`,
                },
              },
            },
          ],
        },
        'g',
      ],
    ],
  });

  assert.equal(extractCode(hits[0].text), '482913');
  assert.equal(extractCode(hits[1].text), '731904');
  assert.equal(extractCode(hits[2].text), '567890');
  assert.equal(
    hits[2].magicLink,
    'https://linear.example/auth/magic?token=AFTERCOMMENT123',
  );
});

test('syncInbox splits Email/query and skips Email/get when seenIds covers all results', async () => {
  const session = {
    apiUrl: 'https://api.fastmail.com/jmap/api/',
    accountId: 'acc1',
    inboxId: 'inbox1',
    trashId: null,
  };
  const calls = [];
  const fetchAllSeen = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.methodCalls.map((c) => c[0]));
    return jsonResponse({
      methodResponses: [['Email/query', { ids: ['m1', 'm2'] }, 'q']],
    });
  };

  const skipped = await syncInbox(
    'token-value',
    session,
    '2026-11-03T00:00:00.000Z',
    fetchAllSeen,
    { seenIds: new Set(['m1', 'm2']) },
  );
  assert.deepEqual(calls, [['Email/query']]);
  assert.deepEqual(skipped.mail, []);
  assert.equal(skipped.queriedCount, 2);

  calls.length = 0;
  const fetchPartial = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.methodCalls);
    if (body.methodCalls[0][0] === 'Email/query') {
      return jsonResponse({
        methodResponses: [['Email/query', { ids: ['m3', 'm2', 'm1'] }, 'q']],
      });
    }
    assert.deepEqual(body.methodCalls[0][1].ids, ['m3', 'm2']);
    return jsonResponse({
      methodResponses: [
        [
          'Email/get',
          {
            list: [
              {
                id: 'm2',
                subject: 'Second',
                preview: 'code 222222',
                from: [{ email: 'a@example.com' }],
                receivedAt: '2026-11-04T00:01:00Z',
              },
              {
                id: 'm3',
                subject: 'First',
                preview: 'code 333333',
                from: [{ email: 'a@example.com' }],
                receivedAt: '2026-11-04T00:02:00Z',
              },
            ],
          },
          'g',
        ],
      ],
    });
  };

  const partial = await syncInbox(
    'token-value',
    session,
    '2026-11-03T00:00:00.000Z',
    fetchPartial,
    { seenIds: new Set(['m1']) },
  );
  assert.equal(calls.length, 2);
  assert.deepEqual(
    partial.mail.map((m) => m.id),
    ['m3', 'm2'],
  );
  assert.equal(partial.queriedCount, 3);
});

test('normalizeJmapSessionUrl, openSession, parseSession, and syncInbox support custom HTTPS JMAP servers', async () => {
  assert.equal(normalizeJmapSessionUrl(), DEFAULT_JMAP_SESSION_URL);
  assert.equal(normalizeJmapSessionUrl('   '), DEFAULT_JMAP_SESSION_URL);
  assert.equal(normalizeJmapSessionUrl(null), DEFAULT_JMAP_SESSION_URL);
  assert.equal(
    normalizeJmapSessionUrl('https://jmap.example.org/.well-known/jmap'),
    'https://jmap.example.org/.well-known/jmap',
  );
  for (const bad of [
    'http://jmap.example.org/jmap/session',
    'https://user:pass@jmap.example.org/jmap/session',
    'not-a-url',
  ]) {
    assert.throws(
      () => normalizeJmapSessionUrl(bad),
      (err) => err instanceof FastmailError && /unexpected session url/i.test(err.message),
    );
  }

  const customSessionUrl = 'https://jmap.example.org/.well-known/jmap';
  const sameDomainSession = parseSession(
    {
      apiUrl: 'https://api.example.org/jmap/api/',
      primaryAccounts: { [MAIL]: 'acc-custom' },
    },
    customSessionUrl,
  );
  assert.equal(sameDomainSession.apiUrl, 'https://api.example.org/jmap/api/');

  assert.throws(
    () =>
      parseSession(
        {
          apiUrl: 'https://evil.other/jmap/api/',
          primaryAccounts: { [MAIL]: 'acc-custom' },
        },
        customSessionUrl,
      ),
    (err) => err instanceof FastmailError && /unexpected api url/i.test(err.message),
  );
  assert.throws(
    () =>
      parseSession(
        {
          apiUrl: 'http://api.example.org/jmap/api/',
          primaryAccounts: { [MAIL]: 'acc-custom' },
        },
        customSessionUrl,
      ),
    (err) => err instanceof FastmailError && /unexpected api url/i.test(err.message),
  );

  // Default Fastmail session still rejects non-Fastmail apiUrl
  assert.throws(
    () =>
      parseSession(
        {
          apiUrl: 'https://api.example.org/jmap/api/',
          primaryAccounts: { [MAIL]: 'acc1' },
        },
        DEFAULT_JMAP_SESSION_URL,
      ),
    (err) => err instanceof FastmailError && /unexpected api url/i.test(err.message),
  );

  // openSession + syncInbox with custom sessionUrl
  const fetchedUrls = [];
  const fetchCustom = async (url, init) => {
    fetchedUrls.push(url);
    if (url === customSessionUrl) {
      return jsonResponse({
        apiUrl: 'https://api.example.org/jmap/api/',
        primaryAccounts: { [MAIL]: 'acc-custom' },
      });
    }
    const body = JSON.parse(init.body);
    if (body.methodCalls[0][0] === 'Mailbox/query') {
      return jsonResponse({
        methodResponses: [['Mailbox/query', { ids: ['in1'] }, 'mb']],
      });
    }
    return jsonResponse({
      methodResponses: [
        ['Email/query', { ids: [] }, 'q'],
        ['Email/get', { list: [] }, 'g'],
      ],
    });
  };
  const opened = await openSession('tok', fetchCustom, customSessionUrl);
  assert.equal(opened.apiUrl, 'https://api.example.org/jmap/api/');
  const synced = await syncInbox(
    'tok',
    opened,
    '2026-11-03T00:00:00.000Z',
    fetchCustom,
    { sessionUrl: customSessionUrl },
  );
  assert.equal(synced.session.inboxId, 'in1');
  assert.deepEqual(fetchedUrls, [
    customSessionUrl,
    'https://api.example.org/jmap/api/',
    'https://api.example.org/jmap/api/',
  ]);
});

test('mailFrom handles FedEx HTML-only password reset email and strips style noise', () => {
  const emspPadding = '&emsp;'.repeat(56);
  const fedexHtml = `<html lang="en">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
<title>FedEx</title>
<!--[if gte mso 9]><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style type="text/css">body .showonmobile { display: none; }</style>
</head>
<body>
${emspPadding}
<table><tr><td>Dear William,</td></tr></table>
<table><tr><td>We received your request to reset your <a href="https://www.fedex.com">fedex.com</a> password.</td></tr></table>
<table><tr><td>509913 is your <a href="https://www.fedex.com">fedex.com</a> verification code.</td></tr></table>
<table><tr><td>This code will expire in 10 minutes and will only work one time. Do not share this code with anyone.</td></tr></table>
<table><tr><td>©2026 FedEx. All rights reserved.</td></tr></table>
<table><tr><td>ID ENS 1082</td></tr></table>
</body>
</html>`;

  const hits = mailFrom({
    methodResponses: [
      [
        'Email/get',
        {
          list: [
            {
              id: 'm-fedex-reset',
              subject: 'Fedex.com Password Reset Request',
              preview:
                'Dear William, We received your request to reset your fedex.com password. 509913 is y',
              from: [
                {
                  name: 'FedEx.com Online Services',
                  email: 'onlineservice@fedex.com',
                },
              ],
              receivedAt: '2026-12-22T16:40:33Z',
              textBody: [{ partId: '1', type: 'text/html' }],
              htmlBody: [{ partId: '1', type: 'text/html' }],
              bodyValues: { '1': { value: fedexHtml } },
            },
          ],
        },
        'g',
      ],
    ],
  });

  assert.equal(hits.length, 1);
  assert.equal(extractCode(hits[0].text), '509913');
  assert.equal(hits[0].magicLink, null);
  assert.equal(hits[0].isBulk, undefined);
  const notice = mailNotice(hits[0]);
  assert.doesNotMatch(notice, /showonmobile/i);
  assert.equal(
    notice.startsWith('Fedex.com Password Reset Request\n'),
    true,
  );
  assert.match(notice, /Dear William,/);
  assert.match(notice, /509913 is your fedex\.com verification code/);
});
