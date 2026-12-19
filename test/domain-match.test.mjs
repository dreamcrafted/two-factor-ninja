import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchSenderToHost } from '../dist-test/domain-match.mjs';

test('matchSenderToHost matches expected brand domains and aliases', () => {
  assert.deepEqual(
    matchSenderToHost('GitHub', 'Your GitHub code is 123456', 'github.com'),
    { status: 'match', brand: 'github' },
  );
  assert.deepEqual(
    matchSenderToHost('Microsoft', 'Code 123456', 'login.live.com'),
    { status: 'match', brand: 'microsoft' },
  );
  assert.deepEqual(
    matchSenderToHost(
      '72975',
      'Venmo: 894243 is your code for login. Don\'t share your code.',
      'id.venmo.com',
    ),
    { status: 'match', brand: 'venmo' },
  );
  assert.deepEqual(
    matchSenderToHost(
      '72975',
      'Venmo: 894243 is your code for login.',
      'www.paypal.com',
    ),
    { status: 'match', brand: 'venmo' },
  );
});

test('matchSenderToHost flags cross-brand mismatches on public domains', () => {
  assert.deepEqual(
    matchSenderToHost('Slack', 'Your Slack code is 123456', 'login.github.test'),
    { status: 'mismatch', brand: 'slack' },
  );
});

test('matchSenderToHost stays neutral on localhost/IPs or unknown generic senders', () => {
  assert.deepEqual(
    matchSenderToHost('Slack', 'Your Slack code is 123456', '127.0.0.1'),
    { status: 'neutral', brand: 'slack' },
  );
  assert.deepEqual(
    matchSenderToHost('Bank Alert', 'Your code is 123456', 'example.com'),
    { status: 'neutral', brand: null },
  );
  assert.deepEqual(
    matchSenderToHost('noreply@gmail.com', 'Your code is 123456', 'acme.com'),
    { status: 'neutral', brand: null },
  );
});

test('matchSenderToHost rejects subdomain, substring, and accounts spoofing and avoids prototype crashes', () => {
  assert.deepEqual(
    matchSenderToHost('GitHub', 'Your GitHub code is 123456', 'github.evil.com'),
    { status: 'mismatch', brand: 'github' },
  );
  assert.deepEqual(
    matchSenderToHost('GitHub', 'Your GitHub code is 123456', 'mygithub-login.evil.com'),
    { status: 'mismatch', brand: 'github' },
  );
  assert.deepEqual(
    matchSenderToHost('Google', 'G-123456 is your Google verification code', 'accounts.evil.com'),
    { status: 'mismatch', brand: 'google' },
  );
  assert.deepEqual(
    matchSenderToHost('Amazon', 'Your Amazon OTP is 123456', 'claws.com'),
    { status: 'mismatch', brand: 'amazon' },
  );
  assert.deepEqual(
    matchSenderToHost('Microsoft', 'Your Microsoft code is 123456', 'deliver.com'),
    { status: 'mismatch', brand: 'microsoft' },
  );
  assert.deepEqual(
    matchSenderToHost('Chase', 'Your Chase code is 123456', 'purchase.com'),
    { status: 'mismatch', brand: 'chase' },
  );
  // Prototype property names as sender domains must not throw.
  assert.deepEqual(
    matchSenderToHost('noreply@constructor.com', 'Code 123456', 'constructor.com'),
    { status: 'match', brand: 'constructor' },
  );
  // Multi-part public suffixes resolve the registrable brand label.
  assert.deepEqual(
    matchSenderToHost('alerts@barclays.co.uk', 'Code 123456', 'online.barclays.co.uk'),
    { status: 'match', brand: 'barclays' },
  );
  assert.deepEqual(
    matchSenderToHost('alerts@barclays.co.uk', 'Code 123456', 'evil.co.uk'),
    { status: 'mismatch', brand: 'barclays' },
  );
  // IPv6 loopback stays neutral.
  assert.deepEqual(
    matchSenderToHost('GitHub', 'Your GitHub code is 123456', '[::1]'),
    { status: 'neutral', brand: 'github' },
  );
  // Generic webmail sender email does not hijack brand detection from preview.
  assert.deepEqual(
    matchSenderToHost('me@fastmail.com', 'Your GitHub code is 123456', 'github.com'),
    { status: 'match', brand: 'github' },
  );
});
