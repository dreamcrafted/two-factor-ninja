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

test('P1 #12c: pickCodeBubble never deletes non-OTP bubbles matching only as incidental numbers', () => {
  assert.equal(
    pickCodeBubble(
      [
        {
          outgoing: false,
          text: 'Your order #482913 has shipped and arrives Friday.',
        },
      ],
      '482913',
    ),
    null,
  );
  assert.equal(
    pickCodeBubble(
      [{ outgoing: false, text: 'Your package 482913 is out for delivery.' }],
      '482913',
    ),
    null,
  );
});

test('P1 #13 & P2 #7: confirmsSingleMessageDelete blocks 10-19/100+/message(s)/history dialogs and supports localized single-message dialogs', () => {
  assert.equal(confirmsSingleMessageDelete('Delete 10 message(s)?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete 12 messages?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete 100 message?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete message(s)?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete message history?', 'Delete'), false);
  assert.equal(
    confirmsSingleMessageDelete(
      'Delete this group? Message history will be permanently removed.',
      'Delete',
    ),
    false,
  );
  assert.equal(confirmsSingleMessageDelete('Delete contact message archive?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete entire message backup?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete multiple message items?', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('Delete this message for everyone?', 'Delete'), false);

  // "Delete for me" and localized single-message dialogs
  assert.equal(confirmsSingleMessageDelete('Delete this message?', 'Delete for me'), true);
  assert.equal(confirmsSingleMessageDelete('¿Eliminar este mensaje?', 'Eliminar'), true);
  assert.equal(confirmsSingleMessageDelete('¿Eliminar esta conversación?', 'Eliminar'), false);
  assert.equal(confirmsSingleMessageDelete('Supprimer ce message ?', 'Supprimer'), true);
  assert.equal(confirmsSingleMessageDelete('Supprimer cette conversation ?', 'Supprimer'), false);
  assert.equal(confirmsSingleMessageDelete('Diese Nachricht löschen?', 'Löschen'), true);
  assert.equal(confirmsSingleMessageDelete('Diese Nachrichten löschen?', 'Löschen'), false);
  assert.equal(confirmsSingleMessageDelete('このメッセージを削除しますか？', '削除'), true);
  assert.equal(confirmsSingleMessageDelete('2件のメッセージを削除しますか？', '削除'), false);
  assert.equal(confirmsSingleMessageDelete('이 메시지를 삭제할까요?', '삭제'), true);
  assert.equal(confirmsSingleMessageDelete('Удалить это сообщение?', 'Удалить'), true);
  assert.equal(confirmsSingleMessageDelete('Удалить все сообщения?', 'Удалить'), false);
});
