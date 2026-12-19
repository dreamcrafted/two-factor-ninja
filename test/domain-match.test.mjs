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

test('P0 #1: matchSenderToHost rejects lookalike TLDs, multi-tenant hosting suffixes, and public IPs', () => {
  // Lookalike TLDs must NOT match canonical brand domains.
  assert.deepEqual(
    matchSenderToHost('GitHub', 'Your GitHub code is 123456', 'github.ru'),
    { status: 'mismatch', brand: 'github' },
  );
  assert.deepEqual(
    matchSenderToHost('PayPal', 'Your PayPal code is 123456', 'paypal.xyz'),
    { status: 'mismatch', brand: 'paypal' },
  );
  assert.deepEqual(
    matchSenderToHost('alerts@barclays.co.uk', 'Code 123456', 'barclays.xyz'),
    { status: 'mismatch', brand: 'barclays' },
  );

  // Multi-tenant hosting platforms must NEVER collapse to the platform brand.
  for (const [sender, preview, host, expectedBrand] of [
    ['GitHub', 'Your GitHub code is 123456', 'evil-phish.github.io', 'github'],
    ['Vercel', 'Your Vercel code is 123456', 'evil-phish.vercel.app', 'vercel'],
    ['Notion', 'Your Notion code is 123456', 'evil-phish.notion.site', 'notion'],
    ['GitLab', 'Your GitLab code is 123456', 'evil-phish.gitlab.io', 'gitlab'],
    ['Bitbucket', 'Your Bitbucket code is 123456', 'evil.bitbucket.io', 'bitbucket'],
    ['Cloudflare', 'Your Cloudflare code is 123456', 'evil.pages.dev', 'cloudflare'],
    ['Cloudflare', 'Your Cloudflare code is 123456', 'evil.workers.dev', 'cloudflare'],
    ['GitHub', 'Your GitHub code is 123456', 'github-login.firebaseapp.com', 'github'],
    ['GitHub', 'Your GitHub code is 123456', 'github-login.herokuapp.com', 'github'],
  ]) {
    assert.deepEqual(
      matchSenderToHost(sender, preview, host),
      { status: 'mismatch', brand: expectedBrand },
      `${host} must be flagged as mismatch`,
    );
  }

  // Public IPv4 / IPv6 addresses must fail closed as mismatch, NOT neutral.
  assert.deepEqual(
    matchSenderToHost('Chase', 'Your Chase code is 123456', '45.33.32.156'),
    { status: 'mismatch', brand: 'chase' },
  );
  assert.deepEqual(
    matchSenderToHost('Coinbase', 'Your Coinbase code is 123456', '[2606:4700::1]'),
    { status: 'mismatch', brand: 'coinbase' },
  );
  assert.deepEqual(
    matchSenderToHost('GitHub', 'Your GitHub code is 123456', '2001:4860:4860::8888'),
    { status: 'mismatch', brand: 'github' },
  );

  // Loopback, RFC1918, ULA, and link-local remain neutral.
  for (const localHost of [
    'localhost',
    'app.localhost',
    '127.0.0.1',
    '10.0.0.5',
    '172.16.4.2',
    '192.168.1.50',
    '169.254.10.20',
    '[::1]',
    '[fd12:3456::1]',
    '[fe80::1]',
  ]) {
    assert.deepEqual(
      matchSenderToHost('GitHub', 'Your GitHub code is 123456', localHost),
      { status: 'neutral', brand: 'github' },
      `${localHost} should stay neutral`,
    );
  }
});

test('P1 #4 & P2 #6: Microsoft Entra, bidirectional aliases, SSO IdP subdomains, preview restrictions, spoofing, ccTLDs, and short brands', () => {
  // Microsoft Entra / msauth / cloud.microsoft
  assert.deepEqual(
    matchSenderToHost('Microsoft', 'Your Microsoft code is 123456', 'login.microsoftonline.com'),
    { status: 'match', brand: 'microsoft' },
  );
  assert.deepEqual(
    matchSenderToHost('Microsoft', 'Code 123456', 'aadcdn.msauth.net'),
    { status: 'match', brand: 'microsoft' },
  );
  assert.deepEqual(
    matchSenderToHost('Microsoft', 'Code 123456', 'aadcdn.msftauth.net'),
    { status: 'match', brand: 'microsoft' },
  );
  assert.deepEqual(
    matchSenderToHost('Microsoft', 'Code 123456', 'outlook.cloud.microsoft'),
    { status: 'match', brand: 'microsoft' },
  );

  // Bidirectional brand aliases
  assert.deepEqual(
    matchSenderToHost('ChatGPT <noreply@chatgpt.com>', 'Code 123456', 'auth.openai.com'),
    { status: 'match', brand: 'openai' },
  );
  assert.deepEqual(
    matchSenderToHost('Claude <noreply@claude.ai>', 'Code 123456', 'console.anthropic.com'),
    { status: 'match', brand: 'anthropic' },
  );
  assert.deepEqual(
    matchSenderToHost('YouTube <noreply@youtube.com>', 'Code 123456', 'accounts.google.com'),
    { status: 'match', brand: 'google' },
  );
  assert.deepEqual(
    matchSenderToHost('noreply@americanexpress.com', 'Code 123456', 'amex.com'),
    { status: 'match', brand: 'amex' },
  );

  // Corporate SSO IdP tenant subdomains
  assert.deepEqual(
    matchSenderToHost('noreply@acme.com', 'Code 123456', 'acme.okta.com'),
    { status: 'match', brand: 'acme' },
  );
  assert.deepEqual(
    matchSenderToHost('noreply@acme.com', 'Code 123456', 'acme.us.auth0.com'),
    { status: 'match', brand: 'acme' },
  );
  assert.deepEqual(
    matchSenderToHost('noreply@acme.com', 'Code 123456', 'evil-acme.okta.com'),
    { status: 'mismatch', brand: 'acme' },
  );
  assert.deepEqual(
    matchSenderToHost('noreply@acme.com', 'Code 123456', 'evil.us.auth0.com'),
    { status: 'mismatch', brand: 'acme' },
  );

  // Restricted preview fallback (no false mismatches on Apple Pay / Google Play / bare "wise")
  assert.deepEqual(
    matchSenderToHost('Acme Bank', 'Your code for Apple Pay is 482913', 'acmebank.com'),
    { status: 'neutral', brand: null },
  );
  assert.deepEqual(
    matchSenderToHost('72975', 'Be wise and never share your code 482913', 'mybank.com'),
    { status: 'neutral', brand: null },
  );
  assert.deepEqual(
    matchSenderToHost('MyBank', 'Download our app on Google Play. Code 482913', 'mybank.com'),
    { status: 'neutral', brand: null },
  );
  assert.deepEqual(
    matchSenderToHost('72975', 'Wise: 482913 is your verification code', 'wise.com'),
    { status: 'match', brand: 'wise' },
  );

  // Last angle-bracketed email wins against spoofed display-name email
  assert.deepEqual(
    matchSenderToHost('support@evil.com <noreply@barclays.co.uk>', 'Code 123456', 'evil.com'),
    { status: 'mismatch', brand: 'barclays' },
  );
  assert.deepEqual(
    matchSenderToHost('support@evil.com <noreply@barclays.co.uk>', 'Code 123456', 'online.barclays.co.uk'),
    { status: 'match', brand: 'barclays' },
  );

  // Expanded multi-part ccTLDs
  assert.deepEqual(
    matchSenderToHost('Amazon', 'Your Amazon OTP is 123456', 'www.amazon.com.sa'),
    { status: 'match', brand: 'amazon' },
  );
  assert.deepEqual(
    matchSenderToHost('alerts@maybank.com.my', 'Code 123456', 'evil.com'),
    { status: 'mismatch', brand: 'maybank' },
  );
  assert.deepEqual(
    matchSenderToHost('alerts@maybank.com.my', 'Code 123456', 'www.maybank.com.my'),
    { status: 'match', brand: 'maybank' },
  );
  assert.deepEqual(
    matchSenderToHost('alerts@service.nhs.uk', 'Code 123456', 'evil.uk'),
    { status: 'mismatch', brand: 'service' },
  );
  assert.deepEqual(
    matchSenderToHost('alerts@cra.gc.ca', 'Code 123456', 'evil.ca'),
    { status: 'mismatch', brand: 'cra' },
  );

  // Short brands (<4 chars) protected with stoplist
  for (const [email, goodHost, brand] of [
    ['alerts@ibm.com', 'login.ibm.com', 'ibm'],
    ['noreply@x.com', 'x.com', 'x'],
    ['alerts@td.com', 'online.td.com', 'td'],
    ['alerts@ing.com', 'login.ing.com', 'ing'],
    ['alerts@ubs.com', 'ebanking.ubs.com', 'ubs'],
    ['alerts@dhl.com', 'auth.dhl.com', 'dhl'],
  ]) {
    assert.deepEqual(
      matchSenderToHost(email, 'Code 123456', 'evil.com'),
      { status: 'mismatch', brand },
    );
    assert.deepEqual(
      matchSenderToHost(email, 'Code 123456', goodHost),
      { status: 'match', brand },
    );
  }
  assert.deepEqual(
    matchSenderToHost('noreply@app.com', 'Code 123456', 'evil.com'),
    { status: 'neutral', brand: null },
  );
});
