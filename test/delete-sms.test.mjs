import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  canTrashIncomingOnlyThread,
  confirmsRecoverableChatTrash,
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

test('confirmsSingleMessageDelete rejects empty and non-Latin global dialogs; textHasCode vs pickCodeBubble; DELETE_DELAY_MS', () => {
  // Empty / whitespace-only dialogs rejected
  assert.equal(confirmsSingleMessageDelete('', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('   ', 'Delete'), false);

  // Non-Latin global reject terms
  assert.equal(confirmsSingleMessageDelete('删除此对话？', '删除'), false);
  assert.equal(confirmsSingleMessageDelete('この会話を削除しますか？', '削除'), false);
  assert.equal(confirmsSingleMessageDelete('이 대화를 삭제할까요?', '삭제'), false);
  assert.equal(confirmsSingleMessageDelete('Удалить историю сообщений?', 'Удалить'), false);

  // Secondary candidate matches textHasCode but NOT pickCodeBubble
  const twoNumberBubble = 'Your code is 123456. Also 998877.';
  assert.equal(textHasCode(twoNumberBubble, '998877'), true);
  assert.equal(
    pickCodeBubble([{ outgoing: false, text: twoNumberBubble }], '998877'),
    null,
  );
  assert.equal(
    pickCodeBubble([{ outgoing: false, text: twoNumberBubble }], '123456'),
    0,
  );

  // DELETE_DELAY_MS constant check (without requiring dist-test bundling for delete-delay.ts)
  const delaySource = readFileSync(
    new URL('../src/delete-delay.ts', import.meta.url),
    'utf8',
  );
  const match = /export\s+const\s+DELETE_DELAY_MS\s*=\s*([\d_]+)\s*;/.exec(
    delaySource,
  );
  assert.ok(match && match[1]);
  assert.equal(Number(match[1].replaceAll('_', '')), 5_000);
});

test('canTrashIncomingOnlyThread allows incoming-only OTP threads and blocks outgoing/empty/non-OTP', () => {
  assert.equal(
    canTrashIncomingOnlyThread(
      [
        {
          outgoing: false,
          text: "Venmo: 697478 is your code for login. Don't share your code.",
        },
      ],
      '697478',
    ),
    true,
  );
  assert.equal(
    canTrashIncomingOnlyThread(
      [
        { outgoing: false, text: 'Venmo: 111111 is your code for login.' },
        { outgoing: false, text: 'Venmo: 697478 is your code for login.' },
      ],
      '697478',
    ),
    true,
  );
  assert.equal(
    canTrashIncomingOnlyThread(
      [
        { outgoing: false, text: 'Venmo: 697478 is your code for login.' },
        { outgoing: true, text: 'ok' },
      ],
      '697478',
    ),
    false,
  );
  assert.equal(canTrashIncomingOnlyThread([], '697478'), false);
  assert.equal(
    canTrashIncomingOnlyThread(
      [{ outgoing: false, text: 'Order #697478 shipped.' }],
      '697478',
    ),
    false,
  );
});

test('confirmsRecoverableChatTrash confirms exact Google Messages trash dialog and rejects unsafe variants', () => {
  const realDialog =
    'Move chat with 70924 to trash? Chat will be deleted after 30 days. You can block this number to stop receiving new messages. Restore or delete the chat on your phone.';

  assert.equal(
    confirmsRecoverableChatTrash(realDialog, 'Move to trash', '70924'),
    true,
  );
  assert.equal(
    confirmsRecoverableChatTrash(realDialog, 'Move to trash'),
    true,
  );
  // Wrong sender rejected
  assert.equal(
    confirmsRecoverableChatTrash(realDialog, 'Move to trash', '72975'),
    false,
  );
  // Permanent deletes rejected
  assert.equal(
    confirmsRecoverableChatTrash(
      'Delete this conversation? This cannot be undone.',
      'Delete',
      '70924',
    ),
    false,
  );
  assert.equal(
    confirmsRecoverableChatTrash(
      'Delete this conversation? This cannot be undone.',
      'Move to trash',
      '70924',
    ),
    false,
  );
  // Bulk / plural rejected
  assert.equal(
    confirmsRecoverableChatTrash(
      'Move 2 chats to trash?',
      'Move to trash',
      '70924',
    ),
    false,
  );
  assert.equal(
    confirmsRecoverableChatTrash(
      'Move selected conversations to trash?',
      'Move to trash',
      '70924',
    ),
    false,
  );
  // Block & report spam rejected
  assert.equal(
    confirmsRecoverableChatTrash(
      'Block & report spam for chat with 70924 and move to trash?',
      'Move to trash',
      '70924',
    ),
    false,
  );
  // Non-trash button rejected
  assert.equal(
    confirmsRecoverableChatTrash(realDialog, 'Cancel', '70924'),
    false,
  );
});
