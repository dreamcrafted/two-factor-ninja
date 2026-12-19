import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  confirmsSingleMessageDelete,
  pickCodeBubble,
  textHasCode,
} from '../dist-test/delete-sms.mjs';

test('a bubble matches the copied code and not a longer number', () => {
  assert.equal(textHasCode('Your code is 123456', '123456'), true);
  assert.equal(textHasCode('Call 1234567890', '123456'), false);
  assert.equal(textHasCode('code 123-456', '123456'), true);
});

test('the newest incoming message is the one to delete', () => {
  const bubbles = [
    { outgoing: false, text: 'Your code is 111111' },
    { outgoing: true, text: 'Your code is 222222' },
    { outgoing: false, text: 'hello' },
    { outgoing: false, text: 'Your code is 222222' },
  ];
  assert.equal(pickCodeBubble(bubbles, '222222'), 3);
  assert.equal(pickCodeBubble(bubbles, '111111'), 0);
  assert.equal(pickCodeBubble(bubbles, '999999'), null);
});

test('only a single-message delete dialog can be confirmed', () => {
  assert.equal(
    confirmsSingleMessageDelete('Delete this message?', 'Delete'),
    true,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete this conversation?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Move this chat to trash?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete this message?', 'Cancel'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete this message?', 'Move to trash'),
    false,
  );
});

test('confirmsSingleMessageDelete rejects plural, bulk, and thread dialogs', () => {
  assert.equal(confirmsSingleMessageDelete('Delete 2 messages?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete these messages?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete all messages?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete selected message?', 'Delete'), false);
  assert.equal(
    confirmsSingleMessageDelete('Delete this thread? All messages will be permanently deleted.', 'Delete'),
    false,
  );
  assert.equal(confirmsSingleMessageDelete('Delete 2 message?', 'Delete'), false);
});

test('pickCodeBubble prefers keyword-matched OTP bubble over incidental number bubble', () => {
  const bubbles = [
    { outgoing: false, text: 'Your PIN is 2026' },
    { outgoing: false, text: 'Happy New Year 2026!' },
  ];
  assert.equal(pickCodeBubble(bubbles, '2026'), 0);
});
