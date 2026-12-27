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
  assert.equal(
    extractCode('G-482913 is your Google verification code'),
    '482913',
  );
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
  assert.equal(
    extractCode('Use code 123456 to verify. Reference 99887766.'),
    '123456',
  );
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

  assert.equal(extractCode('Your verification code is AB34-CD56'), 'AB34CD56');
  assert.equal(extractCode('Use passcode XK7B2M to continue'), 'XK7B2M');
  assert.equal(
    extractCode('Your code expires in 10MIN. Contact support.'),
    null,
  );
  assert.equal(extractCode('Verify SHA256 checksum for download'), null);
  assert.equal(extractCode('Use code 482913. Reference ID: XK7B2M.'), '482913');
});

test('extractCode does not merge OTPs with adjacent phone numbers, years, dates, or SSNs', () => {
  assert.equal(extractCode('Your code is 482913. 555-123-4567'), '482913');
  assert.equal(extractCode('Your code is 482913 (555) 123-4567'), '482913');
  assert.equal(
    extractCode('Your verification code is 482913\n2026 Acme Corp'),
    '482913',
  );
  assert.equal(
    extractCode('Sign-in code: 482913\n482913 is your verification code'),
    '482913',
  );
  assert.equal(extractCode('Your code is 482913 - 2026-04-19'), '482913');
  assert.equal(extractCode('Your PIN is 4829 10 minutes'), '4829');
  assert.equal(extractCode('Your code is 1234 24/7 support'), '1234');
  assert.equal(extractCode('Your code is 123-45-6789'), null);
  assert.equal(
    extractCode('Your auth token license AB12-CD34-EF56-GH78'),
    null,
  );
  assert.equal(
    extractCode('Your verification code failed. Call TEL-555-123-4567'),
    null,
  );
});

test('rejects colonFallback/promo/order/error/year/range false positives and extracts alphanumeric & international OTPs', () => {
  assert.equal(extractCode('Your zip code: 94107'), null);
  assert.equal(extractCode('Your order total: $1250.00'), null);
  assert.equal(
    extractCode('View your receipt https://shop.com/order/847291'),
    null,
  );
  assert.equal(extractCode('Meeting at 10:30 AM in 2026'), null);
  assert.equal(extractCode('Use promo code SAVE20 for 20% off'), null);
  assert.equal(
    extractCode('Email verification link below. © 2026 Linear'),
    null,
  );
  assert.equal(
    extractCode('Verify your email: https://linear.app/auth?uid=849201'),
    null,
  );
  assert.equal(extractCode('Error code: 5024 occurred'), null);

  assert.equal(extractCode('Your verification code is AB12345'), 'AB12345');
  assert.equal(extractCode('Your verification code is A1234B'), 'A1234B');
  assert.equal(
    extractCode(
      'Your verification code is XK7B2M. Valid for 10 minutes. © 2026 Acme Inc.',
    ),
    'XK7B2M',
  );

  assert.equal(
    extractCode('Your verification code is 1234\n2026 Acme Corp'),
    '1234',
  );
  assert.equal(
    extractCode('Your verification code is valid for 10-15 minutes:\n\n987654'),
    '987654',
  );

  assert.equal(extractCode('Your verification code is 4 8 2 9 1 3'), '482913');
  assert.equal(extractCode('Your login code is 12 34 56'), '123456');
  assert.equal(extractCode('Your verification code is 123\u200B456'), '123456');
  assert.equal(extractCode('Your verification code is 123\u200C456'), '123456');
  assert.equal(extractCode('Your verification code is 123\u00AD456'), '123456');
  assert.equal(extractCode('Your verification code is 123\u2013456'), '123456');

  assert.equal(extractCode('Ihr Bestätigungscode lautet 482913'), '482913');
  assert.equal(extractCode('Je verificatiecode is 482913'), '482913');
  assert.equal(extractCode('Il tuo codice di verifica è 482913'), '482913');
  assert.equal(extractCode('인증번호는 482913 입니다'), '482913');
  assert.equal(extractCode('Ваш код подтверждения 482913'), '482913');
  assert.equal(
    extractCode(`${'あ'.repeat(130)} 確認コードは 482913 です`),
    '482913',
  );

  assert.equal(
    extractCode('Your verification code failed. Call 800 555 1234'),
    null,
  );
  assert.equal(
    extractCode('Your verification code failed. Call 0800 123 4567'),
    null,
  );
  assert.equal(
    extractCode('Your verification code failed. Call 555-0199'),
    null,
  );

  assert.equal(extractCode('A\n\n\n\n\n\n\n\n\n\n445566 : after'), null);
  assert.equal(extractCode('Acme:\n\n\n445566'), '445566');

  assert.equal(extractCode('Code: 482913-use within 5 min'), '482913');
  assert.equal(extractCode('Your OTP is A7K2'), 'A7K2');
  assert.equal(extractCode('Your verification code is AB34 CD56'), 'AB34CD56');
});

test('exclusion branches: bare 2-digit ranges, currency/decimal prices, range units, years, and ALNUM_SPACE', () => {
  assert.equal(extractCode('Delivery window 10-15'), null);
  assert.equal(extractCode('Meeting: 10-15'), null);
  assert.equal(extractCode('code: 10-15'), '1015');

  assert.equal(extractCode('Your balance code: 1234 USD'), null);
  assert.equal(extractCode('Amount: 2500 EUR'), null);
  assert.equal(extractCode('Discount code: 1000%'), null);
  assert.equal(extractCode('Your total 1234.56 has been charged'), null);

  assert.equal(extractCode('Your code expires in 10-15 minutes'), null);
  assert.equal(extractCode('Code valid for 1000-2000 seconds'), null);

  assert.equal(extractCode('Your account verification renewed in 2026'), null);
  assert.equal(extractCode('Your PIN is 2026'), '2026');

  assert.equal(extractCode('CODE 1234'), '1234');
  assert.equal(extractCode('USE 1234'), null);
  assert.deepEqual(explainCode('Please use CODE 1234 now').candidates, [
    '1234',
  ]);
  assert.deepEqual(explainCode('Please USE 1234 now').candidates, ['1234']);
});

test('closestCode tie-breaks, colonFallback guards, and isOtpCode bounds', () => {
  assert.equal(extractCode('XK7B2M code 482913'), '482913');
  assert.equal(extractCode('111111 code 222222'), '222222');
  assert.equal(extractCode('AB12 code CD34'), 'CD34');

  const longText = `Acme: 445566 ${'x'.repeat(115)}`;
  assert.ok(longText.length > 120);
  assert.equal(extractCode(longText), null);
  assert.equal(extractCode('Acme: 445566 and 778899'), null);
  assert.equal(extractCode('Acme: hello. 445566'), null);
  assert.equal(extractCode('Acme: $445566'), null);
  assert.equal(extractCode('Acme: €445566'), null);
  assert.equal(extractCode('At 10:30 use 445566'), null);

  assert.equal(isOtpCode('123'), false);
  assert.equal(isOtpCode('123456789'), false);
  assert.equal(isOtpCode('ab34cd56'), false);
  assert.equal(isOtpCode(123456), false);
  assert.equal(isOtpCode(null), false);
  assert.equal(isOtpCode(undefined), false);
  assert.equal(isOtpCode({}), false);
});

test('extractCode ignores OTP keywords inside URLs and 4-digit years inside numeric dates', () => {
  assert.equal(
    extractCode(
      'The secure message will expire on 03/21/2027. Visit https://secure.chase.com/web/auth/nav?navKey=requestDashboard',
    ),
    null,
  );
  assert.equal(
    extractCode(
      'Your statement ref 482913 is ready at https://secure.example.com/web/auth/dashboard',
    ),
    null,
  );

  assert.equal(extractCode('Your security code expires on 03/21/2027.'), null);
  assert.equal(extractCode('Verification expires on 21.03.2027.'), null);
  assert.equal(extractCode('Your verification expires 03/2027.'), null);
  assert.equal(extractCode('Security check on 2027/03/21.'), null);

  assert.equal(extractCode('Your PIN is 2027'), '2027');
});

test('extractCode rejects plain numeric durations, US state ZIP codes, and corporate-suffix years', () => {
  assert.equal(extractCode('Your code expires in 3600 seconds'), null);
  assert.equal(extractCode('Verification timeout: 1200 mins'), null);
  assert.equal(extractCode('Your OTP layout width is 1024 px'), null);

  assert.equal(
    extractCode('Verification help: 548 Market St, San Francisco, CA 94107'),
    null,
  );
  assert.equal(extractCode('Security notice sent from Austin TX 78701'), null);
  assert.equal(
    extractCode('Verification help: 548 Market St, San Francisco, ca 94107'),
    null,
  );
  assert.equal(extractCode('Your verification code IS 94107'), '94107');
  assert.equal(extractCode('Your PIN 94107'), '94107');

  assert.equal(extractCode('Verification notice. Acme Inc. 2026'), null);
  assert.equal(extractCode('Security code help. Example LLC, 2025'), null);
  assert.equal(extractCode('Auth service by Widget GmbH 2027'), null);
  assert.equal(extractCode('Your code is 482913. Acme Inc. 2026'), '482913');
});

test('extractCode recovers truncated password-reset previews without false positives', () => {
  const truncatedPreviews = [
    'Fedex.com Password Reset Request\nDear William, We received your request to reset your fedex.com password. 509913 is your fedex.com',
    'Fedex.com Password Reset Request\nDear William, We received your request to reset your fedex.com password. 509913 is your',
    'Fedex.com Password Reset Request\nDear William, We received your request to reset your fedex.com password. 509913 is y',
    'Fedex.com Password Reset Request\nDear William, We received your request to reset your fedex.com password. 509913 is',
    'Fedex.com Password Reset Request\nDear William, We received your request to reset your fedex.com password. 509913',
    'Fedex.com Password Reset Request\nDear William, We received your request to reset your fedex.com password. 509913…',
  ];
  for (const preview of truncatedPreviews) {
    assert.equal(extractCode(preview), '509913', preview);
  }

  assert.equal(
    extractCode('Password Reset Request\nThank you. ID ENS 1082'),
    null,
  );
  assert.equal(
    extractCode('Password Reset Request\n© 2026 FedEx. All rights reserved.'),
    null,
  );
  assert.equal(
    extractCode(
      'Password Reset Request\n548 Market St, San Francisco, CA 94107',
    ),
    null,
  );
  assert.equal(
    extractCode(
      'Password Reset Request\n509913 is your order number for this shipment.',
    ),
    null,
  );
  assert.equal(
    extractCode(
      'We received a request. Visit https://example.com/password-reset/help. 509913 is your',
    ),
    null,
  );
});
