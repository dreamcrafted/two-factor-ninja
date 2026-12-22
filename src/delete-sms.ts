import { explainCode } from './extract-code';

export interface BubbleChoice {
  outgoing: boolean;
  text: string;
}

/** The message text contains this code as its own number, not inside a longer one. */
export function textHasCode(text: string, code: string): boolean {
  const explained = explainCode(text);
  return explained.code === code || explained.candidates.includes(code);
}

/**
 * Last incoming bubble where `code` is the keyword-extracted OTP (`explained.code`).
 * Outgoing texts and non-OTP bubbles where the digits only appear incidentally
 * (e.g. "Order #482913") are never selected for deletion.
 */
export function pickCodeBubble(
  bubbles: readonly BubbleChoice[],
  code: string,
): number | null {
  let exactMatch: number | null = null;
  for (let index = 0; index < bubbles.length; index += 1) {
    const bubble = bubbles[index];
    if (!bubble || bubble.outgoing) continue;
    const explained = explainCode(bubble.text);
    if (explained.code === code) {
      exactMatch = index;
    }
  }
  return exactMatch;
}

const CONFIRM_DELETE_BUTTON_RE =
  /^(?:delete(?:\s+(?:for\s+me|message))?|eliminar(?:\s+para\s+m[ií])?|borrar|supprimer(?:\s+pour\s+moi)?|l[öo]schen|f[üu]r\s+mich\s+l[öo]schen|elimina(?:\s+per\s+me)?|excluir(?:\s+para\s+mim)?|apagar|verwijderen|usu[ńn]|удалить|削除|삭제|删除|刪除)$/i;

const MULTI_NUMBER_RE = /(?<!\d)(?:[2-9]\d*|1\d+)(?!\d)/;

const GLOBAL_REJECT_DIALOG_RE =
  /\bmessages?\s*\(\s*s\s*\)|\b(?:messages|conversations?|chats?|threads?|all|selected|history|groups?|contacts?|archive[ds]?|entire|items?|backup|multiple|several|these|those|everyone|both|mensajes|conversaci[oó]n(?:es)?|hilos?|todos?|seleccionados?|historial|grupos?|discussions?|fils?|tous|toutes|s[eé]lectionn[eé]s?|historique|nachrichten|unterhaltungen?|alle[ns]?|ausgew[äa]hlte[ns]?|verlauf|gruppen?|messaggi|conversazioni?|tutti|selezionati|cronologia|gruppi?|mensagens|conversas?|selecionad[oa]s?|hist[oó]rico|berichten|gesprekken?|geselecteerde|geschiedenis|groepen?|wiadomo[śs]ci|rozmow[ęya]|czat|wszystkie|zaznaczone|histori[ęa]|grup[ęya])\b|сообщения|сообщений|бесед|чат|все|выбранн|истори|групп|スレッド|会話|すべて|選択した|履歴|グループ|대화|채팅|모든|선택한|기록|그룹|对话|對話|会话|會話|聊天|全部|所有|已选|已選|记录|記錄|历史|歷史|群组|群組/i;

const SINGULAR_MESSAGE_RE =
  /\b(?:message|mensaje|nachricht|messaggio|mensagem|bericht|wiadomo[śs][ćc])\b|сообщение|メッセージ|메시지|消息|訊息|短信|簡訊/i;

/**
 * A confirm control may be clicked only when it deletes one single message.
 * Plural, bulk, history, conversation, chat, and thread dialogs stay closed.
 */
export function confirmsSingleMessageDelete(
  dialogText: string,
  buttonText: string,
): boolean {
  const button = buttonText.replace(/\s+/g, ' ').trim();
  if (!CONFIRM_DELETE_BUTTON_RE.test(button)) return false;
  const dialog = dialogText.replace(/\s+/g, ' ').trim();
  if (dialog.length === 0) return false;
  if (MULTI_NUMBER_RE.test(dialog)) return false;
  if (GLOBAL_REJECT_DIALOG_RE.test(dialog)) return false;
  return SINGULAR_MESSAGE_RE.test(dialog);
}

/**
 * Allows falling back to recoverable 30-day thread Trash only when every
 * loaded bubble is incoming (zero outgoing replies) and a keyword-matched OTP
 * bubble matches `code`.
 */
export function canTrashIncomingOnlyThread(
  bubbles: readonly BubbleChoice[],
  code: string,
): boolean {
  if (bubbles.length === 0) return false;
  if (bubbles.some((bubble) => bubble.outgoing)) return false;
  return pickCodeBubble(bubbles, code) !== null;
}

const CONFIRM_TRASH_BUTTON_RE =
  /^(?:move\s+to\s+trash|trash|mover\s+a\s+la\s+papelera|mettre\s+[àa]\s+la\s+corbeille|in\s+den\s+papierkorb(?:\s+verschieben)?|sposta\s+nel\s+cestino|mover\s+para\s+a\s+lixeira|naar\s+prullenbak\s+verplaatsen|ゴミ箱に移動|휴지통으로\s*이동|移至回收站|移至垃圾桶)$/i;

const TRASH_DIALOG_RE =
  /\b(?:trash|bin|papelera|corbeille|papierkorb|cestino|lixeira|prullenbak)\b|ゴミ箱|휴지통|回收站|垃圾桶/i;

const SINGULAR_CHAT_RE =
  /\b(?:chat|conversation|thread|conversaci[oó]n|unterhaltung|conversazione|conversa|gesprek)\b|チャット|会話|대화|对话|對話/i;

const PERMANENT_OR_BULK_TRASH_REJECT_RE =
  /\b(?:cannot\s+be\s+undone|permanently|forever|irreversible|conversations|chats|threads|all\s+messages|multiple|selected|everyone|block\s*(?:&|and)\s*report)\b/i;

const MOVE_CHAT_WITH_SENDER_RE = /move\s+chat\s+with\s+(.+?)\s+to\s+trash/i;

/**
 * Confirms a recoverable single-thread Trash dialog (e.g. Google Messages Web
 * "Move chat with 70924 to trash? Chat will be deleted after 30 days..."),
 * rejecting permanent deletes, bulk/plural selections, spam-block dialogs, and
 * mismatched senders.
 */
export function confirmsRecoverableChatTrash(
  dialogText: string,
  buttonText: string,
  expectedSender?: string,
): boolean {
  const button = buttonText.replace(/\s+/g, ' ').trim();
  if (!CONFIRM_TRASH_BUTTON_RE.test(button)) return false;
  const dialog = dialogText.replace(/\s+/g, ' ').trim();
  if (dialog.length === 0) return false;
  if (PERMANENT_OR_BULK_TRASH_REJECT_RE.test(dialog)) return false;
  if (!TRASH_DIALOG_RE.test(dialog) || !SINGULAR_CHAT_RE.test(dialog)) {
    return false;
  }
  const normalizedExpected = (expectedSender ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (normalizedExpected.length > 0 && normalizedExpected !== 'messages') {
    const match = MOVE_CHAT_WITH_SENDER_RE.exec(dialog);
    if (match?.[1]) {
      const dialogSender = match[1].replace(/\s+/g, ' ').trim().toLowerCase();
      if (dialogSender !== normalizedExpected) return false;
    }
  }
  return true;
}
