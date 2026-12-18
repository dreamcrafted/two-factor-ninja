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
