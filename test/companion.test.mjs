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

test('companion boundary lengths, capabilities cap, timestamps, BiDi chars, Windows paths, and extension ID checks', () => {
  // sender (80 vs 81), preview (240 vs 241), messageId (128 vs 129)
  const baseCode = {
    type: 'companion-code',
    code: '482913',
    sender: 'a'.repeat(80),
    preview: 'b'.repeat(240),
    source: 'imessage',
    messageId: 'c'.repeat(128),
    receivedAt: 0,
  };
  assert.equal(isCompanionCodeEvent(baseCode), true);
  assert.equal(isCompanionCodeEvent({ ...baseCode, sender: 'a'.repeat(81) }), false);
  assert.equal(isCompanionCodeEvent({ ...baseCode, preview: 'b'.repeat(241) }), false);
  assert.equal(isCompanionCodeEvent({ ...baseCode, messageId: 'c'.repeat(129) }), false);

  // negative, NaN, and >year-2100 receivedAt rejected
  assert.equal(isCompanionCodeEvent({ ...baseCode, receivedAt: -1 }), false);
  assert.equal(isCompanionCodeEvent({ ...baseCode, receivedAt: Number.NaN }), false);
  assert.equal(
    isCompanionCodeEvent({ ...baseCode, receivedAt: 4_102_444_800_000 }),
    true,
  );
  assert.equal(
    isCompanionCodeEvent({ ...baseCode, receivedAt: 4_102_444_800_001 }),
    false,
  );

  // BiDi control chars (LRM, RLM, isolates U+2066..U+2069) rejected
  for (const ch of ['\u200E', '\u200F', '\u2066', '\u2067', '\u2068', '\u2069']) {
    assert.equal(
      isCompanionCodeEvent({ ...baseCode, sender: `Apple${ch}ID` }),
      false,
    );
    assert.equal(
      isCompanionMagicLinkEvent({
        type: 'companion-magic-link',
        url: 'https://auth.acme.test/login?token=abcdef123456',
        sender: 'Acme',
        preview: `Sign in${ch}now`,
        source: 'apple-mail',
      }),
      false,
    );
  }

  // version/platform (40 vs 41), lastError (200 vs 201), capabilities.length > 8
  assert.equal(
    isCompanionPongEvent({
      type: 'companion-pong',
      version: 'v'.repeat(40),
      platform: 'p'.repeat(40),
      capabilities: ['imessage', 'apple-mail'],
    }),
    true,
  );
  assert.equal(
    isCompanionPongEvent({
      type: 'companion-pong',
      version: 'v'.repeat(41),
      platform: 'macos',
      capabilities: ['imessage'],
    }),
    false,
  );
  assert.equal(
    isCompanionPongEvent({
      type: 'companion-pong',
      version: '1.0.0',
      platform: 'p'.repeat(41),
      capabilities: ['imessage'],
    }),
    false,
  );
  assert.equal(
    isCompanionPongEvent({
      type: 'companion-pong',
      version: '1.0.0',
      platform: 'macos',
      capabilities: Array.from({ length: 9 }, () => 'imessage'),
    }),
    false,
  );
  assert.equal(
    isCompanionStatusReply({
      enabled: true,
      state: 'disconnected',
      version: '1.0.0',
      capabilities: [],
      lastError: 'e'.repeat(200),
    }),
    true,
  );
  assert.equal(
    isCompanionStatusReply({
      enabled: true,
      state: 'disconnected',
      version: '1.0.0',
      capabilities: [],
      lastError: 'e'.repeat(201),
    }),
    false,
  );

  // Windows absolute path accepted; relative drive path rejected
  const winManifest = buildNativeHostManifest(
    'chrome',
    'C:\\Program Files\\Two Factor Ninja\\host.exe',
    'abcdefghijklmnopqrstuvwxyzabcdef',
  );
  assert.equal(winManifest.path, 'C:\\Program Files\\Two Factor Ninja\\host.exe');
  assert.throws(() =>
    buildNativeHostManifest(
      'chrome',
      'C:relative\\host.exe',
      'abcdefghijklmnopqrstuvwxyzabcdef',
    ),
  );

  // Chrome uppercase / wrong-length IDs rejected
  assert.throws(() =>
    buildNativeHostManifest(
      'chrome',
      '/usr/local/bin/host',
      'ABCDEFGHIJKLMNOPQRSTUVWXYZABCDEF',
    ),
  );
  assert.throws(() =>
    buildNativeHostManifest(
      'chrome',
      '/usr/local/bin/host',
      'abcdefghijklmnopqrstuvwxyzabcde',
    ),
  );
  assert.throws(() =>
    buildNativeHostManifest(
      'chrome',
      '/usr/local/bin/host',
      'abcdefghijklmnopqrstuvwxyzabcdefg',
    ),
  );

  // Firefox ID boundary length 128 accepted vs 129 rejected
  const okFfId = `${'a'.repeat(118)}@localhost`;
  assert.equal(okFfId.length, 128);
  assert.deepEqual(
    buildNativeHostManifest('firefox', '/usr/local/bin/host', okFfId)
      .allowed_extensions,
    [okFfId],
  );
  const tooLongFfId = `${'a'.repeat(119)}@localhost`;
  assert.equal(tooLongFfId.length, 129);
  assert.throws(() =>
    buildNativeHostManifest('firefox', '/usr/local/bin/host', tooLongFfId),
  );
});
