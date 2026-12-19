import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  COMPANION_HOST_NAME,
  buildNativeHostManifest,
  classifyNativeDisconnect,
  companionToCodeSource,
  isCompanionCodeEvent,
  isCompanionMagicLinkEvent,
  isCompanionPongEvent,
  isCompanionStatusReply,
} from '../dist-test/companion.mjs';

test('isCompanionCodeEvent accepts numeric and alphanumeric iMessage / Apple Mail codes', () => {
  assert.equal(
    isCompanionCodeEvent({
      type: 'companion-code',
      code: '482913',
      sender: 'Apple ID',
      preview: 'Your Apple Account code is 482913',
      source: 'imessage',
      messageId: 'chat-101',
      receivedAt: 1_700_000_000_000,
    }),
    true,
  );
  assert.equal(
    isCompanionCodeEvent({
      type: 'companion-code',
      code: 'AB34CD56',
      sender: 'GitHub',
      preview: 'Code: AB34-CD56',
      source: 'apple-mail',
    }),
    true,
  );
  assert.equal(
    isCompanionCodeEvent({
      type: 'companion-code',
      code: 'bad',
      sender: 'GitHub',
      preview: 'nope',
      source: 'apple-mail',
    }),
    false,
  );
  assert.equal(
    isCompanionCodeEvent({
      type: 'companion-code',
      code: '482913',
      sender: 'GitHub',
      preview: 'ok',
      source: 'unknown-service',
    }),
    false,
  );
});

test('isCompanionMagicLinkEvent validates HTTPS URLs and rejects javascript/http URLs', () => {
  assert.equal(
    isCompanionMagicLinkEvent({
      type: 'companion-magic-link',
      url: 'https://auth.acme.test/login?token=abcdef123456',
      sender: 'Acme',
      preview: 'Sign in link',
      source: 'apple-mail',
    }),
    true,
  );
  assert.equal(
    isCompanionMagicLinkEvent({
      type: 'companion-magic-link',
      url: 'http://auth.acme.test/login?token=abcdef123456',
      sender: 'Acme',
      preview: 'Insecure link',
      source: 'apple-mail',
    }),
    false,
  );
});

test('isCompanionPongEvent and isCompanionStatusReply validate companion status', () => {
  assert.equal(
    isCompanionPongEvent({
      type: 'companion-pong',
      version: '1.0.0',
      platform: 'macos',
      capabilities: ['imessage', 'apple-mail'],
    }),
    true,
  );
  assert.equal(
    isCompanionStatusReply({
      enabled: true,
      state: 'connected',
      version: '1.0.0',
      capabilities: ['imessage'],
      lastError: '',
    }),
    true,
  );
  assert.equal(
    isCompanionStatusReply({
      enabled: true,
      state: 'bogus',
      version: '1.0.0',
      capabilities: [],
      lastError: '',
    }),
    false,
  );
});

test('companionToCodeSource, classifyNativeDisconnect, and buildNativeHostManifest behave accurately', () => {
  assert.equal(companionToCodeSource('imessage'), 'sms');
  assert.equal(companionToCodeSource('apple-mail'), 'mail');

  assert.equal(
    classifyNativeDisconnect('Specified native messaging host not found.'),
    'not-installed',
  );
  assert.equal(
    classifyNativeDisconnect('No such native application com.darkfill.companion'),
    'not-installed',
  );
  assert.equal(
    classifyNativeDisconnect('Native host exited cleanly'),
    'disconnected',
  );

  const chromeManifest = buildNativeHostManifest(
    'chrome',
    '/Applications/Darkfill Companion.app/Contents/MacOS/darkfill-host',
    'abcdefghijklmnopqrstuvwxyzabcdef',
  );
  assert.equal(chromeManifest.name, COMPANION_HOST_NAME);
  assert.deepEqual(chromeManifest.allowed_origins, [
    'chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef/',
  ]);

  const firefoxManifest = buildNativeHostManifest(
    'firefox',
    '/Applications/Darkfill Companion.app/Contents/MacOS/darkfill-host',
    'darkfill@localhost',
  );
  assert.deepEqual(firefoxManifest.allowed_extensions, ['darkfill@localhost']);
});

test('classifyNativeDisconnect separates forbidden permission errors and buildNativeHostManifest validates inputs', () => {
  assert.equal(
    classifyNativeDisconnect('Access to the specified native messaging host is forbidden.'),
    'disconnected',
  );
  assert.throws(() =>
    buildNativeHostManifest('chrome', 'relative/path', 'abcdefghijklmnopqrstuvwxyzabcdef'),
  );
  assert.throws(() =>
    buildNativeHostManifest('chrome', '/usr/local/bin/host', 'bad-id/../../evil'),
  );
  assert.throws(() =>
    buildNativeHostManifest('firefox', '/usr/local/bin/host', 'bad id with spaces'),
  );
});

test('P1 #26 & P3: companion validators reject control/BiDi chars, duplicate capabilities, extreme timestamps, UNC/traversal paths, and invalid Firefox IDs', () => {
  // Control chars & BiDi override rejected across event fields
  assert.equal(
    isCompanionCodeEvent({
      type: 'companion-code',
      code: '482913',
      sender: 'Apple\nID',
      preview: 'Your code is 482913',
      source: 'imessage',
    }),
    false,
  );
  assert.equal(
    isCompanionCodeEvent({
      type: 'companion-code',
      code: '482913',
      sender: 'Apple ID',
      preview: 'Your code \u202E482913',
      source: 'imessage',
    }),
    false,
  );
  assert.equal(
    isCompanionCodeEvent({
      type: 'companion-code',
      code: '482913',
      sender: 'Apple ID',
      preview: 'Your code is 482913',
      source: 'imessage',
      receivedAt: 1e300,
    }),
    false,
  );

  // Duplicate capabilities rejected
  assert.equal(
    isCompanionPongEvent({
      type: 'companion-pong',
      version: '1.0.0',
      platform: 'macos',
      capabilities: ['imessage', 'imessage'],
    }),
    false,
  );
  assert.equal(
    isCompanionStatusReply({
      enabled: true,
      state: 'connected',
      version: '1.0.0',
      capabilities: ['imessage', 'imessage'],
      lastError: '',
    }),
    false,
  );

  // UNC paths & traversal rejected
  assert.throws(() =>
    buildNativeHostManifest('firefox', '//evil.example/share/host.exe', 'darkfill@localhost'),
  );
  assert.throws(() =>
    buildNativeHostManifest('firefox', '\\\\evil.example\\share\\host.exe', 'darkfill@localhost'),
  );
  assert.throws(() =>
    buildNativeHostManifest('firefox', '/usr/bin/../../../tmp/evil', 'darkfill@localhost'),
  );

  // Invalid Firefox IDs rejected; Pro Gecko ID & valid UUID accepted
  assert.throws(() =>
    buildNativeHostManifest('firefox', '/usr/local/bin/host', '@'),
  );
  assert.throws(() =>
    buildNativeHostManifest('firefox', '/usr/local/bin/host', '{------------------------------------}'),
  );
  const proManifest = buildNativeHostManifest(
    'firefox',
    '/Applications/Two Factor Ninja Companion.app/Contents/MacOS/darkfill-host',
    'twofactorninja-pro@dreamcrafted.github.io',
  );
  assert.deepEqual(proManifest.allowed_extensions, [
    'twofactorninja-pro@dreamcrafted.github.io',
  ]);
  const uuidManifest = buildNativeHostManifest(
    'firefox',
    '/usr/local/bin/host',
    '{12345678-1234-1234-1234-123456789abc}',
  );
  assert.deepEqual(uuidManifest.allowed_extensions, [
    '{12345678-1234-1234-1234-123456789abc}',
  ]);
});
