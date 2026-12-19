import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  explainCode,
  extractCode,
  isOtpCode,
} from '../dist-test/extract-code.mjs';

test('verification sentence', () => {
  assert.equal(extractCode('Your verification code is 123456'), '123456');
});

test('code before the keyword', () => {
  assert.equal(extractCode('123456 is your Amazon OTP'), '123456');
});

test('google prefix', () => {
  assert.equal(extractCode('G-482913 is your Google verification code'), '482913');
});

test('colon after the word code', () => {
  assert.equal(extractCode('code: 987654'), '987654');
});

test('digits split by a hyphen', () => {
  assert.equal(extractCode('Your code is 123-456'), '123456');
});

test('ignores a phone number in the same text', () => {
  assert.equal(
    extractCode('Your code is 4321. Call 555-123-4567 if this was not you.'),
    '4321',
  );
});

test('ignores a number that is not a code', () => {
  assert.equal(extractCode('Your package 482913 is out for delivery'), null);
});

test('ignores an area code', () => {
  assert.equal(extractCode('Your area code 41520 was updated'), null);
});

test('ignores a zip code', () => {
  assert.equal(extractCode('Ship to zip code 94107 today'), null);
});

test('short message with a colon and one number', () => {
  assert.equal(extractCode('Acme: 445566'), '445566');
});

test('prefers the number next to the keyword', () => {
  assert.equal(extractCode('Use code 123456 to verify. Reference 99887766.'), '123456');
});

test('uses the only code a sentence after the keyword', () => {
  const text = `Your verification code is${' word'.repeat(20)} 582910`;
  assert.equal(extractCode(text), '582910');
});

test('ignores the only code when the keyword is far away', () => {
  const text = `Your verification code is${' word'.repeat(80)} 582910`;
  assert.equal(extractCode(text), null);
});

test('chinese keyword', () => {
  assert.equal(extractCode('您的验证码是 246810'), '246810');
});

test('pin', () => {
  assert.equal(extractCode('Your PIN is 1938'), '1938');
});

test('blank text', () => {
  assert.equal(extractCode('   '), null);
});

test('reports every number it considered', () => {
  const explained = explainCode('Your code is 111111. Older code 222222.');
  assert.deepEqual(explained.candidates, ['111111', '222222']);
  assert.equal(explained.code, '222222');
});

test('alphanumeric and hyphenated codes are extracted near keywords and non-OTP tokens rejected', () => {
  assert.equal(isOtpCode('123456'), true);
  assert.equal(isOtpCode('AB34CD56'), true);
  assert.equal(isOtpCode('ABCDEF'), false);
  assert.equal(isOtpCode('123'), false);

  assert.equal(
    extractCode('Your verification code is AB34-CD56'),
    'AB34CD56',
  );
  assert.equal(extractCode('Use passcode XK7B2M to continue'), 'XK7B2M');
  assert.equal(
    extractCode('Your code expires in 10MIN. Contact support.'),
    null,
  );
  assert.equal(extractCode('Verify SHA256 checksum for download'), null);
  // Numeric codes remain preferred over alphanumeric fallbacks.
  assert.equal(
    extractCode('Use code 482913. Reference ID: XK7B2M.'),
    '482913',
  );
});

test('extractCode does not merge OTPs with adjacent phone numbers, years, dates, or SSNs', () => {
  assert.equal(extractCode('Your code is 482913. 555-123-4567'), '482913');
  assert.equal(extractCode('Your code is 482913 (555) 123-4567'), '482913');
  assert.equal(extractCode('Your verification code is 482913\n2026 Acme Corp'), '482913');
  assert.equal(
    extractCode('Sign-in code: 482913\n482913 is your verification code'),
    '482913',
  );
  assert.equal(extractCode('Your code is 482913 - 2026-04-19'), '482913');
  assert.equal(extractCode('Your PIN is 4829 10 minutes'), '4829');
  assert.equal(extractCode('Your code is 1234 24/7 support'), '1234');
  assert.equal(extractCode('Your code is 123-45-6789'), null);
  assert.equal(extractCode('Your auth token license AB12-CD34-EF56-GH78'), null);
  assert.equal(extractCode('Your verification code failed. Call TEL-555-123-4567'), null);
});
