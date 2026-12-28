import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DELETE_DELAY_MS } from '../dist-test/delete-delay.mjs';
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
  assert.equal(
    confirmsSingleMessageDelete('Delete 2 messages?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete these messages?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete all messages?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete selected message?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete(
      'Delete this thread? All messages will be permanently deleted.',
      'Delete',
    ),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete 2 message?', 'Delete'),
    false,
  );
});

test('pickCodeBubble prefers keyword-matched OTP bubble over incidental number bubble', () => {
  const bubbles = [
    { outgoing: false, text: 'Your PIN is 2026' },
    { outgoing: false, text: 'Happy New Year 2026!' },
  ];
  assert.equal(pickCodeBubble(bubbles, '2026'), 0);
});

test('pickCodeBubble never deletes non-OTP bubbles matching only as incidental numbers', () => {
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

test('confirmsSingleMessageDelete blocks multi-number/message(s)/history dialogs and supports localized single-message dialogs', () => {
  assert.equal(
    confirmsSingleMessageDelete('Delete 10 message(s)?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete 12 messages?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete 100 message?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete message(s)?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete message history?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete(
      'Delete this group? Message history will be permanently removed.',
      'Delete',
    ),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete contact message archive?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete entire message backup?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete multiple message items?', 'Delete'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Delete this message for everyone?', 'Delete'),
    false,
  );

  assert.equal(
    confirmsSingleMessageDelete('Delete this message?', 'Delete for me'),
    true,
  );
  assert.equal(
    confirmsSingleMessageDelete('¿Eliminar este mensaje?', 'Eliminar'),
    true,
  );
  assert.equal(
    confirmsSingleMessageDelete('¿Eliminar esta conversación?', 'Eliminar'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Supprimer ce message ?', 'Supprimer'),
    true,
  );
  assert.equal(
    confirmsSingleMessageDelete('Supprimer cette conversation ?', 'Supprimer'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Diese Nachricht löschen?', 'Löschen'),
    true,
  );
  assert.equal(
    confirmsSingleMessageDelete('Diese Nachrichten löschen?', 'Löschen'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('このメッセージを削除しますか？', '削除'),
    true,
  );
  assert.equal(
    confirmsSingleMessageDelete('2件のメッセージを削除しますか？', '削除'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('이 메시지를 삭제할까요?', '삭제'),
    true,
  );
  assert.equal(
    confirmsSingleMessageDelete('Удалить это сообщение?', 'Удалить'),
    true,
  );
  assert.equal(
    confirmsSingleMessageDelete('Удалить все сообщения?', 'Удалить'),
    false,
  );
});

test('confirmsSingleMessageDelete rejects empty and non-Latin global dialogs; textHasCode vs pickCodeBubble; DELETE_DELAY_MS', () => {
  assert.equal(confirmsSingleMessageDelete('', 'Delete'), false);
  assert.equal(confirmsSingleMessageDelete('   ', 'Delete'), false);

  assert.equal(confirmsSingleMessageDelete('删除此对话？', '删除'), false);
  assert.equal(
    confirmsSingleMessageDelete('この会話を削除しますか？', '削除'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('이 대화를 삭제할까요?', '삭제'),
    false,
  );
  assert.equal(
    confirmsSingleMessageDelete('Удалить историю сообщений?', 'Удалить'),
    false,
  );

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

  assert.equal(DELETE_DELAY_MS, 5_000);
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
  assert.equal(confirmsRecoverableChatTrash(realDialog, 'Move to trash'), true);
  assert.equal(
    confirmsRecoverableChatTrash(realDialog, 'Move to trash', '72975'),
    false,
  );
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
  assert.equal(
    confirmsRecoverableChatTrash(
      'Block & report spam for chat with 70924 and move to trash?',
      'Move to trash',
      '70924',
    ),
    false,
  );
  assert.equal(
    confirmsRecoverableChatTrash(realDialog, 'Cancel', '70924'),
    false,
  );
});

test('confirmsSingleMessageDelete supports all 20 languages and rejects plural/bulk/conversation dialogs', () => {
  const cases = [
    [
      'pt_BR',
      'Excluir esta mensagem?',
      'Excluir',
      'Excluir todas as mensagens?',
      'Excluir esta conversa?',
    ],
    [
      'pt_PT',
      'Eliminar esta mensagem?',
      'Eliminar',
      'Eliminar 2 mensagens?',
      'Eliminar esta conversa?',
    ],
    [
      'es',
      '¿Eliminar este mensaje?',
      'Eliminar',
      '¿Eliminar todos los mensajes?',
      '¿Eliminar esta conversación?',
    ],
    [
      'fr',
      'Supprimer ce message ?',
      'Supprimer',
      'Supprimer tous les messages ?',
      'Supprimer cette conversation ?',
    ],
    ['zh_CN', '删除这条消息？', '删除', '删除所有消息？', '删除此对话？'],
    ['zh_TW', '刪除此訊息？', '刪除', '刪除全部訊息？', '刪除此對話？'],
    [
      'de',
      'Diese Nachricht löschen?',
      'Löschen',
      'Alle Nachrichten löschen?',
      'Diese Unterhaltung löschen?',
    ],
    [
      'it',
      'Eliminare questo messaggio?',
      'Elimina',
      'Eliminare tutti i messaggi?',
      'Eliminare questa conversazione?',
    ],
    [
      'ja',
      'このメッセージを削除しますか？',
      '削除',
      'すべてのメッセージを削除しますか？',
      'この会話を削除しますか？',
    ],
    [
      'ko',
      '이 메시지를 삭제할까요?',
      '삭제',
      '모든 메시지를 삭제할까요?',
      '이 대화를 삭제할까요?',
    ],
    [
      'ru',
      'Удалить это сообщение?',
      'Удалить',
      'Удалить все сообщения?',
      'Удалить эту беседу?',
    ],
    [
      'nl',
      'Dit bericht verwijderen?',
      'Verwijderen',
      'Alle berichten verwijderen?',
      'Dit gesprek verwijderen?',
    ],
    [
      'pl',
      'Usunąć tę wiadomość?',
      'Usuń',
      'Usunąć wszystkie wiadomości?',
      'Usunąć tę rozmowę?',
    ],
    [
      'ar',
      'هل تريد حذف هذه الرسالة؟',
      'حذف',
      'هل تريد حذف جميع الرسائل؟',
      'هل تريد حذف هذه المحادثة؟',
    ],
    [
      'hi',
      'क्या आप इस संदेश को मिटाना चाहते हैं?',
      'मिटाएं',
      'क्या आप सभी संदेशों को मिटाना चाहते हैं?',
      'क्या आप इस बातचीत को मिटाना चाहते हैं?',
    ],
    [
      'tr',
      'Bu mesajı silmek istiyor musunuz?',
      'Sil',
      'Tüm mesajları silmek istiyor musunuz?',
      'Bu sohbeti silmek istiyor musunuz?',
    ],
    [
      'id',
      'Hapus pesan ini?',
      'Hapus',
      'Hapus semua pesan?',
      'Hapus percakapan ini?',
    ],
    [
      'vi',
      'Xóa tin nhắn này?',
      'Xóa',
      'Xóa tất cả tin nhắn?',
      'Xóa cuộc trò chuyện này?',
    ],
    [
      'th',
      'ต้องการลบข้อความนี้หรือไม่',
      'ลบ',
      'ต้องการลบข้อความทั้งหมดหรือไม่',
      'ต้องการลบการสนทนานี้หรือไม่',
    ],
    [
      'sv',
      'Vill du radera det här meddelandet?',
      'Radera',
      'Vill du radera alla meddelanden?',
      'Vill du radera den här konversationen?',
    ],
    [
      'uk',
      'Видалити це повідомлення?',
      'Видалити',
      'Видалити всі повідомлення?',
      'Видалити цю розмову?',
    ],
  ];

  for (const [lang, okDialog, button, bulkDialog, chatDialog] of cases) {
    assert.equal(
      confirmsSingleMessageDelete(okDialog, button),
      true,
      `expected ${lang} single-message dialog to confirm`,
    );
    assert.equal(
      confirmsSingleMessageDelete(bulkDialog, button),
      false,
      `expected ${lang} bulk dialog to be rejected`,
    );
    assert.equal(
      confirmsSingleMessageDelete(chatDialog, button),
      false,
      `expected ${lang} chat dialog to be rejected`,
    );
  }
});

test('confirmsRecoverableChatTrash supports all 20 languages, sender verification, and permanent/bulk rejection', () => {
  const cases = [
    [
      'pt_BR',
      'Mover a conversa com 70924 para a lixeira? A conversa será excluída após 30 dias.',
      'Mover para a lixeira',
      'Mover a conversa com 70924 para a lixeira? Esta ação não pode ser desfeita.',
      'Bloquear e denunciar spam e mover a conversa com 70924 para a lixeira?',
    ],
    [
      'pt_PT',
      'Mover a conversa com 70924 para a reciclagem? A conversa será eliminada após 30 dias.',
      'Mover para a reciclagem',
      'Mover a conversa com 70924 para a reciclagem permanentemente?',
      'Mover várias conversas para a reciclagem?',
    ],
    [
      'pt_PT_lixo',
      'Mover a conversa com 70924 para o lixo?',
      'Mover para o lixo',
      'Mover 2 conversas para o lixo?',
      'Mover conversas selecionadas para o lixo?',
    ],
    [
      'es',
      '¿Mover el chat con 70924 a la papelera? Se eliminará en 30 días.',
      'Mover a la papelera',
      '¿Mover el chat con 70924 a la papelera? Esto no se puede deshacer.',
      'Bloquear y denunciar chat con 70924 y mover a la papelera?',
    ],
    [
      'fr',
      'Mettre la conversation avec 70924 à la corbeille ? Elle sera supprimée après 30 jours.',
      'Mettre à la corbeille',
      'Mettre définitivement la conversation avec 70924 à la corbeille ?',
      'Bloquer et signaler la conversation avec 70924 et mettre à la corbeille ?',
    ],
    [
      'zh_CN',
      '将与 70924 的对话移至回收站？30天后将删除。',
      '移至回收站',
      '将与 70924 的对话移至回收站？此操作无法撤销。',
      '将 2 个对话移至回收站？',
    ],
    [
      'zh_TW',
      '將與 70924 的對話移至垃圾桶？30天後將刪除。',
      '移至垃圾桶',
      '將與 70924 的對話移至垃圾桶？此操作無法復原。',
      '將 2 個對話移至垃圾桶？',
    ],
    [
      'de',
      'Chat mit 70924 in den Papierkorb verschieben? Wird nach 30 Tagen gelöscht.',
      'In den Papierkorb verschieben',
      'Chat mit 70924 in den Papierkorb verschieben? Dies kann nicht rückgängig gemacht werden.',
      'Blockieren und melden für Chat mit 70924 und in den Papierkorb?',
    ],
    [
      'it',
      'Spostare la chat con 70924 nel cestino? Verrà eliminata dopo 30 giorni.',
      'Sposta nel cestino',
      'Spostare la chat con 70924 nel cestino? Questa azione non può essere annullata.',
      'Blocca e segnala la chat con 70924 e sposta nel cestino?',
    ],
    [
      'ja',
      '70924とのチャットをゴミ箱に移動しますか？30日後に削除されます。',
      'ゴミ箱に移動',
      '70924とのチャットをゴミ箱に移動しますか？この操作は元に戻せません。',
      '2件のチャットをゴミ箱に移動しますか？',
    ],
    [
      'ko',
      '70924님과의 대화를 휴지통으로 이동할까요? 30일 후 삭제됩니다.',
      '휴지통으로 이동',
      '70924님과의 대화를 휴지통으로 이동할까요? 이 작업은 취소할 수 없습니다.',
      '대화 2개를 휴지통으로 이동할까요?',
    ],
    [
      'ru',
      'Переместить чат с 70924 в корзину? Чат будет удалён через 30 дней.',
      'Переместить в корзину',
      'Переместить чат с 70924 в корзину? Это действие нельзя отменить.',
      'Заблокировать и пожаловаться на чат с 70924 и переместить в корзину?',
    ],
    [
      'nl',
      'Gesprek met 70924 naar de prullenbak verplaatsen? Wordt na 30 dagen verwijderd.',
      'Naar prullenbak verplaatsen',
      'Gesprek met 70924 naar de prullenbak verplaatsen? Dit kan niet ongedaan worden gemaakt.',
      'Blokkeren en melden voor gesprek met 70924 naar de prullenbak?',
    ],
    [
      'pl',
      'Przenieść czat z 70924 do kosza? Zostanie usunięty po 30 dniach.',
      'Przenieś do kosza',
      'Przenieść czat z 70924 do kosza? Tej operacji nie można cofnąć.',
      'Zablokuj i zgłoś czat z 70924 i przenieś do kosza?',
    ],
    [
      'ar',
      'نقل الدردشة مع 70924 إلى سلة المهملات؟ سيتم حذفها بعد 30 يوماً.',
      'نقل إلى المهملات',
      'نقل الدردشة مع 70924 إلى المهملات؟ لا يمكن التراجع عن هذا الإجراء.',
      'حظر والإبلاغ عن الدردشة مع 70924 ونقلها إلى المهملات؟',
    ],
    [
      'hi',
      '70924 के साथ चैट को ट्रैश में ले जाएं? 30 दिनों के बाद हटा दिया जाएगा।',
      'ट्रैश में ले जाएं',
      '70924 के साथ चैट को ट्रैश में ले जाएं? यह स्थायी रूप से हटा दिया जाएगा।',
      '70924 के साथ चैट को ब्लॉक और रिपोर्ट करें और ट्रैश में ले जाएं?',
    ],
    [
      'tr',
      '70924 ile sohbeti çöp kutusuna taşı? 30 gün sonra silinecek.',
      'Çöp kutusuna taşı',
      '70924 ile sohbeti çöp kutusuna taşı? Bu işlem geri alınamaz.',
      '70924 ile sohbeti engelle ve bildir, çöp kutusuna taşı?',
    ],
    [
      'id',
      'Pindahkan chat dengan 70924 ke sampah? Akan dihapus setelah 30 hari.',
      'Pindahkan ke sampah',
      'Pindahkan chat dengan 70924 ke sampah? Tindakan ini tidak dapat diurungkan.',
      'Pindahkan 2 chat ke sampah?',
    ],
    [
      'vi',
      'Chuyển cuộc trò chuyện với 70924 vào thùng rác? Sẽ bị xóa sau 30 ngày.',
      'Chuyển vào thùng rác',
      'Chuyển cuộc trò chuyện với 70924 vào thùng rác? Không thể hoàn tác.',
      'Chuyển 2 cuộc trò chuyện vào thùng rác?',
    ],
    [
      'th',
      'ย้ายแชทกับ 70924 ไปที่ถังขยะหรือไม่? จะถูกลบหลังจาก 30 วัน',
      'ย้ายไปที่ถังขยะ',
      'ย้ายแชทกับ 70924 ไปที่ถังขยะอย่างถาวรหรือไม่?',
      'ย้าย 2 แชทไปที่ถังขยะหรือไม่?',
    ],
    [
      'sv',
      'Flytta chatten med 70924 till papperskorgen? Tas bort efter 30 dagar.',
      'Flytta till papperskorgen',
      'Flytta chatten med 70924 till papperskorgen? Detta kan inte ångras.',
      'Blockera och rapportera chatten med 70924 till papperskorgen?',
    ],
    [
      'uk',
      'Перемістити чат із 70924 у кошик? Чат буде видалено через 30 днів.',
      'Перемістити в кошик',
      'Перемістити чат із 70924 у кошик? Цю дію не можна скасувати.',
      'Заблокувати і поскаржитися на чат із 70924 та перемістити в кошик?',
    ],
  ];

  for (const [lang, okDialog, button, permDialog, bulkOrBlockDialog] of cases) {
    assert.equal(
      confirmsRecoverableChatTrash(okDialog, button, '70924'),
      true,
      `expected ${lang} trash dialog with matching sender to confirm`,
    );
    assert.equal(
      confirmsRecoverableChatTrash(okDialog, button, '99999'),
      false,
      `expected ${lang} trash dialog with mismatched sender to be rejected`,
    );
    assert.equal(
      confirmsRecoverableChatTrash(permDialog, button, '70924'),
      false,
      `expected ${lang} permanent trash dialog to be rejected`,
    );
    assert.equal(
      confirmsRecoverableChatTrash(bulkOrBlockDialog, button, '70924'),
      false,
      `expected ${lang} bulk/block trash dialog to be rejected`,
    );
  }
});
