import { explainCode } from './extract-code';

export interface BubbleChoice {
  outgoing: boolean;
  text: string;
}

export function textHasCode(text: string, code: string): boolean {
  const explained = explainCode(text);
  return explained.code === code || explained.candidates.includes(code);
}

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

const WB_START = '(?<![\\p{L}\\p{N}\\p{M}_])';
const WB_END = '(?![\\p{L}\\p{N}\\p{M}_])';

function buildWordPattern(
  spaced: readonly string[],
  unspaced: readonly string[] = [],
): RegExp {
  const parts: string[] = [];
  if (spaced.length > 0) {
    parts.push(`${WB_START}(?:${spaced.join('|')})${WB_END}`);
  }
  if (unspaced.length > 0) {
    parts.push(`(?:${unspaced.join('|')})`);
  }
  return new RegExp(parts.join('|'), 'iu');
}

const CONFIRM_DELETE_BUTTON_RE = new RegExp(
  `^(?:${[
    // EN
    'delete(?:\\s+(?:for\\s+me|message))?',
    // ES
    'eliminar(?:\\s+para\\s+m[ií])?',
    'borrar(?:\\s+para\\s+m[ií])?',
    // PT (BR & PT)
    'excluir(?:\\s+para\\s+mim)?',
    'apagar(?:\\s+para\\s+mim)?',
    'eliminar(?:\\s+para\\s+mim)?',
    // FR
    'supprimer(?:\\s+pour\\s+moi)?',
    // DE
    'l[öo]schen',
    'f[üu]r\\s+mich\\s+l[öo]schen',
    'nachricht\\s+l[öo]schen',
    // IT
    'elimina(?:\\s+per\\s+me)?',
    'cancella(?:\\s+per\\s+me)?',
    // NL
    'verwijderen',
    'verwijder(?:\\s+voor\\s+mij)?',
    'voor\\s+mij\\s+verwijderen',
    // PL
    'usu[ńn](?:\\s+(?:u\\s+mnie|dla\\s+mnie|wiadomo[śs][ćc]))?',
    // RU
    'удалить(?:\\s+(?:у\\s+меня|для\\s+меня|сообщение))?',
    // UK
    'видалити(?:\\s+(?:у\\s+мене|для\\s+мене|повідомлення))?',
    // SV
    'radera(?:\\s+f[öo]r\\s+mig)?',
    'ta\\s+bort(?:\\s+f[öo]r\\s+mig)?',
    // TR
    's[iİ]l',
    '(?:benden|benim\\s+[iİ][çc]in)\\s+s[iİ]l',
    'mesaj[ıiI]\\s+s[iİ]l',
    // ID
    'hapus(?:\\s+(?:untuk\\s+saya|pesan))?',
    // VI
    'x[óo]a(?:\\s+(?:cho\\s+t[ôo]i|tin\\s+nh[ắa]n))?',
    // AR
    'حذف(?:\\s+(?:لي|لدي|الرسالة))?',
    'مسح',
    // HI
    '(?:मेरे\\s+लिए\\s+)?(?:मिटाएं|मिटाएँ|हटाएं|हटाएँ|डिलीट\\s+करें)',
    // TH
    'ลบ(?:สำหรับฉัน|ข้อความ)?',
    // JA
    '削除',
    '自分のみ削除',
    'メッセージを削除',
    // KO
    '삭제',
    '나에게서\\s*삭제',
    '메시지\\s*삭제',
    // ZH (CN & TW)
    '删除',
    '刪除',
    '为自己删除',
    '為自己刪除',
    '删除消息',
    '刪除訊息',
  ].join('|')})$`,
  'iu',
);

const MULTI_NUMBER_RE =
  /(?<![0-9٠-٩०-९๐-๙０-９])(?:[2-9][0-9]*|1[0-9]+|[٢-٩][٠-٩]*|١[٠-٩]+|[२-९][०-९]*|१[०-९]+|[๒-๙][๐-๙]*|๑[๐-๙]+|[２-９][０-９]*|１[０-９]+)(?![0-9٠-٩०-९๐-๙０-９])/u;

const GLOBAL_REJECT_DIALOG_RE = buildWordPattern(
  [
    // EN
    'messages?\\s*\\(\\s*s\\s*\\)',
    'messages',
    'conversations?',
    'chats?',
    'threads?',
    'all',
    'selected',
    'history',
    'groups?',
    'contacts?',
    'archive[ds]?',
    'entire',
    'items?',
    'backup',
    'multiple',
    'several',
    'these',
    'those',
    'everyone',
    'both',
    // ES
    'mensajes',
    'conversaci[oó]n(?:es)?',
    'hilos?',
    'tod[oa]s',
    'seleccionad[oa]s?',
    'historial',
    'grupos?',
    'contactos?',
    'archivad[oa]s?',
    'copia\\s+de\\s+seguridad',
    'vari[oa]s',
    'm[úu]ltiples',
    'est[oa]s',
    'es[oa]s',
    'para\\s+todos',
    // PT (BR & PT)
    'mensagens',
    'conversas?',
    'bate-papos?',
    't[óo]picos?',
    'selecionad[oa]s?',
    'hist[oó]rico',
    'contatos?',
    'arquivad[oa]s?',
    'inteir[oa]',
    'itens',
    'c[óo]pia\\s+de\\s+seguran[çc]a',
    'm[úu]ltipl[oa]s',
    'ess[ae]s',
    'ambos',
    // FR
    'discussions?',
    'fils?',
    'tous',
    'toutes',
    's[eé]lectionn[eé]e?s?',
    'historique',
    'groupes?',
    'sauvegarde',
    'plusieurs',
    'ces',
    'tout\\s+le\\s+monde',
    // DE
    'nachrichten',
    'unterhaltungen?',
    'konversationen?',
    'alle[ns]?',
    'ausgew[äa]hlte[ns]?',
    'verlauf',
    'gruppen?',
    'kontakte?',
    'archiv(?:iert)?',
    'gesamte[ns]?',
    'mehrere',
    'f[üu]r\\s+alle',
    // IT
    'messaggi',
    'conversazioni?',
    'tutti',
    'tutte',
    'selezionat[ei]',
    'cronologia',
    'gruppi?',
    'contatti?',
    'archivi[oa]?',
    'pi[ùu]\\s+messaggi',
    'questi',
    'per\\s+tutti',
    // NL
    'berichten',
    'gesprekken?',
    'conversaties?',
    'geselecteerde',
    'geschiedenis',
    'groepen?',
    'contacten',
    'archief',
    'meerdere',
    'deze\\s+berichten',
    'voor\\s+iedereen',
    // PL
    'wiadomo[śs]ci',
    'rozm[óo]w',
    'rozmow[ęya]',
    'czat(?:y|[óo]w)?',
    'w[ąa]t(?:ek|ki|k[óo]w)',
    'wszystki(?:e|ch)',
    'zaznaczon(?:e|ych)',
    'wybran(?:e|ych)',
    'histori[ęai]',
    'grup[ęya]?',
    'kontakt(?:y|[óo]w)?',
    'archiwum',
    'kopi[ęa]\\s+zapasow[ąa]',
    'kilka',
    'wiele',
    'dla\\s+wszystkich',
    // RU
    'сообщения',
    'сообщений',
    'сообщениям',
    'сообщениями',
    'сообщениях',
    'бесед[аеуыой]?',
    'переписк[аеуиой]?',
    'чат(?:а|е|ом|ы|ов)?',
    'все(?:х|ми)?',
    'выбранн(?:ые|ых|ое|ую)',
    'истори[яиюей]',
    'групп[аеуыой]?',
    'контакт(?:ы|ов)?',
    'архив(?:а|е|ов)?',
    'резервн(?:ая|ую|ой|ые)',
    'несколько',
    'эти',
    'для\\s+всех',
    'обоих',
    // UK
    'повідомлень',
    'розмов[аеиуою]?',
    'бесід[аеиуою]?',
    'ланцюж(?:ок|ка|ки|ків)',
    'усі(?:х|ма)?',
    'всі(?:х|ма)?',
    'вибран(?:і|их|е|у)',
    'обран(?:і|их|е|у)',
    'історі[яюєї]',
    'контакт(?:и|ів)?',
    'архів(?:у|ів)?',
    'кілька',
    'декілька',
    'ці',
    'цих',
    'для\\s+(?:всіх|усіх)',
    'обох',
    // SV
    'meddelanden(?:a)?',
    'konversation(?:en|er|erna)?',
    'chatt(?:en|ar|arna)?',
    'tr[åa]d(?:en|ar|arna)?',
    'alla',
    'valda',
    'markerade',
    'historik(?:en)?',
    'grupp(?:en|er|erna)?',
    'kontakt(?:en|er|erna)?',
    'arkiv(?:et)?',
    'hela',
    's[äa]kerhetskopia',
    'flera',
    'dessa',
    'f[öo]r\\s+alla',
    // TR
    'mesajlar(?:[ıiI]|n[ıiI])?',
    '[iİ]let[iİ]ler(?:[iİ])?',
    'sohbet(?:[iİ]|e|ler|ler[iİ])?',
    'g[öo]r[üu][şs]me(?:y[iİ]|ler|ler[iİ])?',
    't[üu]m(?:[üu]n[üu])?',
    'heps[iİ](?:n[iİ])?',
    'se[çc][iİ]l(?:[iİ]|en)',
    'ge[çc]m[iİ][şs](?:[iİ])?',
    'grup(?:lar)?',
    'grubu',
    'k[iİ][şs][iİ]ler',
    'ar[şs][iİ]v',
    'yedek',
    'b[iİ]rden\\s+fazla',
    'herkes\\s+[iİ][çc][iİ]n',
    // ID
    'pesan-pesan',
    'percakapan',
    'obrolan',
    'utas',
    'semua',
    'dipilih',
    'terpilih',
    'riwayat',
    'grup',
    'kontak',
    'arsip',
    'seluruh',
    'cadangan',
    'beberapa',
    'untuk\\s+semua',
    // VI
    'cu[ộo]c\\s+tr[òo]\\s+chuy[ệe]n',
    'cu[ộo]c\\s+h[ộo]i\\s+tho[ạa]i',
    'đo[ạa]n\\s+chat',
    'chu[ỗo]i\\s+tin',
    't[ấa]t\\s+c[ảa]',
    '[đd][ãa]\\s+ch[ọo]n',
    'l[ịi]ch\\s+s[ửu]',
    'nh[óo]m',
    'danh\\s+b[ạa]',
    'l[ưu]u\\s+tr[ữu]',
    'sao\\s+l[ưu]u',
    'nhi[ềe]u',
    'c[áa]c',
    'nh[ữ]ng',
    'cho\\s+m[ọo]i\\s+ng[ưu][ờo]i',
    // AR
    '(?:ال)?رسائل',
    '(?:ال)?محادث(?:ة|ات)',
    '(?:ال)?دردش(?:ة|ات)',
    '(?:ال)?مجموع(?:ة|ات)',
    '(?:ال)?سجل',
    '(?:ال)?كل',
    'جميع',
    '(?:ال)?محدد(?:ة|ين)?',
    'جهات\\s+الاتصال',
    '(?:ال)?[أا]رشيف',
    'نسخ(?:ة)?\\s+احتياط(?:ي|ية)',
    'عد[ةّ]',
    'متعدد(?:ة)?',
    'للجميع',
    'لدى\\s+الجميع',
    // HI
    'संदेशों',
    'मैसेजों',
    'बातचीत',
    'चैट',
    'थ्रेड',
    'सभी',
    'सारे',
    'चुने\\s+गए',
    'चयनित',
    'इतिहास',
    'हिस्ट्री',
    'ग्रुप',
    'समूह',
    'संपर्क',
    'आर्काइव',
    'बैकअप',
    'कई',
    'ये\\s+संदेश',
    'इन\\s+संदेशों',
    'सबके\\s+लिए',
    'सभी\\s+के\\s+लिए',
  ],
  [
    // TH
    'การสนทนา',
    'สนทนา',
    'แชท',
    'แชต',
    'เธรด',
    'ทั้งหมด',
    'ที่เลือก',
    'ประวัติ',
    'กลุ่ม',
    'รายชื่อ',
    'เก็บถาวร',
    'สำรองข้อมูล',
    'หลาย',
    'เหล่านี้',
    'เหล่านั้น',
    'ทุกคน',
    // JA
    'スレッド',
    '会話',
    'チャット',
    'すべて',
    '全て',
    '選択した',
    '履歴',
    'グループ',
    '連絡先',
    'アーカイブ',
    'バックアップ',
    '複数',
    '全員',
    // KO
    '대화',
    '채팅',
    '스레드',
    '모든',
    '모두',
    '선택한',
    '기록',
    '그룹',
    '연락처',
    '보관함',
    '백업',
    '여러',
    // ZH (CN & TW)
    '对话',
    '對話',
    '会话',
    '會話',
    '聊天',
    '全部',
    '所有',
    '已选',
    '已選',
    '所选',
    '所選',
    '记录',
    '記錄',
    '历史',
    '歷史',
    '群组',
    '群組',
    '联系人',
    '聯絡人',
    '归档',
    '封存',
    '备份',
    '備份',
    '多个',
    '多個',
    '这些',
    '這些',
    '所有人',
  ],
);

const SINGULAR_MESSAGE_RE = buildWordPattern(
  [
    // EN / FR
    'message',
    // ES
    'mensaje',
    // DE
    'nachricht',
    // IT
    'messaggio',
    // PT
    'mensagem',
    // NL
    'bericht',
    // PL
    'wiadomo[śs][ćc]',
    // RU
    'сообщение',
    // UK
    'повідомлення',
    // SV
    'meddelande(?:t)?',
    // TR
    'mesaj(?:[ıiI])?',
    '[iİ]let[iİ](?:y[iİ])?',
    // ID
    'pesan',
    // VI
    'tin\\s+nh[ắa]n',
    // AR
    '(?:ال)?رسالة',
    // HI
    'संदेश',
    'मैसेज',
  ],
  [
    // TH
    'ข้อความ',
    // JA
    'メッセージ',
    // KO
    '메시지',
    // ZH (CN & TW)
    '消息',
    '訊息',
    '短信',
    '簡訊',
  ],
);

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

export function canTrashIncomingOnlyThread(
  bubbles: readonly BubbleChoice[],
  code: string,
): boolean {
  if (bubbles.length === 0) return false;
  if (bubbles.some((bubble) => bubble.outgoing)) return false;
  return pickCodeBubble(bubbles, code) !== null;
}

const CONFIRM_TRASH_BUTTON_RE = new RegExp(
  `^(?:${[
    // EN
    'move\\s+to\\s+trash',
    'move\\s+to\\s+bin',
    'trash',
    // ES
    '(?:mover|enviar)\\s+a\\s+la\\s+papelera',
    'papelera',
    // PT (BR & PT)
    'mover\\s+para\\s+(?:a\\s+)?(?:lixeira|reciclagem)',
    'mover\\s+para\\s+o\\s+lixo',
    'lixeira',
    'reciclagem',
    // FR
    '(?:mettre|d[ée]placer)\\s+(?:[àa]|dans)\\s+la\\s+corbeille',
    'corbeille',
    // DE
    'in\\s+(?:den\\s+)?papierkorb(?:\\s+verschieben)?',
    'papierkorb',
    // IT
    'sposta(?:re)?\\s+nel\\s+cestino',
    'cestino',
    // NL
    '(?:verplaats(?:en)?\\s+)?naar\\s+(?:de\\s+)?prullenbak(?:\\s+verplaatsen)?',
    'prullenbak',
    // PL
    '(?:przenie[śs][ćc]?\\s+)?do\\s+kosza',
    // RU
    '(?:переместить\\s+)?в\\s+корзину',
    // UK
    '(?:перемістити\\s+)?(?:в|у|до)\\s+(?:кошик[а]?|смітник[а]?)',
    // SV
    '(?:flytta|l[äa]gg)\\s+(?:till|i)\\s+papperskorgen',
    // TR
    '[çc][öo]p\\s+kutusuna\\s+(?:ta[şs][ıiI]|at)',
    // ID
    '(?:pindahkan|buang)\\s+ke\\s+sampah',
    'ke\\s+sampah',
    // VI
    '(?:chuy[ểe]n|đ[ưu]a|b[ỏo])\\s+v[àa]o\\s+th[ùu]ng\\s+r[áa]c',
    // AR
    '(?:نقل\\s+)?[إا]لى\\s+(?:سلة\\s+)?(?:المهملات|المحذوفات)',
    // HI
    '(?:ट्रैश|बिन|कचरे)\\s+में\\s+(?:ले\\s+(?:जाएं|जाएँ)|भेजें|डालें)',
    // TH
    '(?:ย้ายไป(?:ที่|ยัง)|ทิ้งลง)ถังขยะ',
    // JA
    '(?:ゴミ箱|ごみ箱)(?:に移動|に入れる)',
    // KO
    '휴지통(?:으로\\s*이동|에\\s*버리기)',
    // ZH (CN & TW)
    '移(?:至|到)(?:回收站|垃圾桶|垃圾筒)',
  ].join('|')})$`,
  'iu',
);

const TRASH_DIALOG_RE = buildWordPattern(
  [
    // EN
    'trash',
    'bin',
    // ES
    'papelera',
    // PT (BR & PT)
    'lixeira',
    'reciclagem',
    'lixo',
    // FR
    'corbeille',
    // DE
    'papierkorb',
    // IT
    'cestino',
    // NL
    'prullenbak',
    // PL
    'kosz(?:a|u)?',
    // RU
    'корзин[аеуы]',
    // UK
    'кошик[ау]?',
    'смітник[ау]?',
    // SV
    'papperskorg(?:en)?',
    // TR
    '[çc][öo]p\\s+kutusu(?:na|nda)?',
    // ID
    'sampah',
    // VI
    'th[ùu]ng\\s+r[áa]c',
    // AR
    '(?:ال)?مهملات',
    '(?:ال)?محذوفات',
    // HI
    'ट्रैश',
    'बिन',
    'कचरे',
    'कचरा',
  ],
  [
    // TH
    'ถังขยะ',
    // JA
    'ゴミ箱',
    'ごみ箱',
    // KO
    '휴지통',
    // ZH (CN & TW)
    '回收站',
    '垃圾桶',
    '垃圾筒',
  ],
);

const SINGULAR_CHAT_RE = buildWordPattern(
  [
    // EN / DE / IT / NL / PL / ID / ES / PT
    'chat',
    // EN / FR
    'conversation',
    // EN / DE
    'thread',
    // ES
    'conversaci[oó]n',
    'hilo',
    // PT (BR & PT)
    'conversa',
    'bate-papo',
    // FR
    'discussion',
    'fil',
    // DE
    'unterhaltung',
    'konversation',
    // IT
    'conversazione',
    // NL
    'gesprek',
    'conversatie',
    // PL
    'czat(?:u|em)?',
    'rozmow[ęae]',
    'w[ąa]t(?:ek|ku)',
    // RU
    'чат(?:а|е|ом)?',
    'бесед[аеуой]',
    'переписк[аеуой]',
    // UK
    'чат(?:у|і|ом)?',
    'розмов[аеуою]',
    'бесід[аеуою]',
    // SV
    'chatt(?:en)?',
    'konversation(?:en)?',
    'tr[åa]d(?:en)?',
    // TR
    'sohbet(?:[iİ]|e)?',
    'g[öo]r[üu][şs]me(?:y[iİ]|ye)?',
    // ID
    'percakapan',
    'obrolan',
    // VI
    'cu[ộo]c\\s+tr[òo]\\s+chuy[ệe]n',
    'cu[ộo]c\\s+h[ộo]i\\s+tho[ạa]i',
    'đo[ạa]n\\s+chat',
    // AR
    '(?:ال)?دردشة',
    '(?:ال)?محادثة',
    // HI
    'चैट',
    'बातचीत',
  ],
  [
    // TH
    'แชท',
    'แชต',
    'การสนทนา',
    // JA
    'チャット',
    '会話',
    'スレッド',
    // KO
    '대화',
    '채팅',
    '스레드',
    // ZH (CN & TW)
    '对话',
    '對話',
    '会话',
    '會話',
    '聊天',
  ],
);

const MULTI_CHAT_COUNT_RE =
  /(?:(?<![0-9٠-٩०-९๐-๙０-９])(?:[2-9][0-9]*|1[0-9]+|[٢-٩][٠-٩]*|١[٠-٩]+|[२-९][०-९]*|१[०-९]+|[๒-๙][๐-๙]*|๑[๐-๙]+|[２-９][０-９]*|１[０-９]+)\s*(?:件の|개(?:의)?|个|個)?\s*(?:chats?|conversations?|threads?|conversaciones|hilos|discussions|unterhaltungen|conversazioni|conversas|gesprekken|rozm[óo]w|czat[óo]w|чат(?:а|ов|и|ів)|розмов|бесед|sohbet(?:ler)?|percakapan|obrolan|cu[ộo]c\s+tr[òo]\s+chuy[ệe]n|konversationer|chattar|محادث(?:ة|ات)|دردش(?:ة|ات)|चैट|बातचीत|แชท|แชต|การสนทนา|チャット|会話|대화|채팅|对话|對話|会话|會話)|(?:대화|채팅|チャット|会話|对话|對話|แชท|แชต)\s*(?:[2-9][0-9]*|1[0-9]+|[２-９][０-９]*|１[０-９]+))/iu;

const PERMANENT_OR_BULK_TRASH_REJECT_RE = buildWordPattern(
  [
    // EN
    'cannot\\s+be\\s+undone',
    "can't\\s+be\\s+undone",
    'permanently',
    'forever',
    'irreversible',
    'conversations',
    'chats',
    'threads',
    'all\\s+(?:messages|chats|conversations)',
    'multiple',
    'selected',
    'everyone',
    'block\\s*(?:&|and)\\s*report',
    // ES
    'no\\s+se\\s+puede\\s+deshacer',
    'permanentemente',
    'para\\s+siempre',
    'irreversible',
    'conversaciones',
    'hilos',
    'todos\\s+los\\s+(?:mensajes|chats)',
    'todas\\s+las\\s+conversaciones',
    'm[úu]ltiples',
    'vari[oa]s',
    'seleccionad[oa]s',
    'para\\s+todos',
    'bloquear\\s+y\\s+(?:denunciar|notificar|reportar)',
    // PT (BR & PT)
    'n[ãa]o\\s+pode\\s+ser\\s+desfeit[oa]',
    'n[ãa]o\\s+[ée]\\s+poss[íi]vel\\s+desfazer',
    'para\\s+sempre',
    'irrevers[íi]vel',
    'conversas',
    'todas\\s+as\\s+(?:mensagens|conversas)',
    'todos\\s+os\\s+chats',
    'm[úu]ltipl[oa]s',
    'selecionad[oa]s',
    'bloquear\\s+e\\s+denunciar',
    // FR
    'irr[ée]versible',
    'ne\\s+peut\\s+(?:pas\\s+)?[êe]tre\\s+annul[ée]e?',
    'd[ée]finitivement',
    'pour\\s+toujours',
    'discussions',
    'tous\\s+les\\s+(?:messages|chats)',
    'toutes\\s+les\\s+(?:conversations|discussions)',
    'plusieurs',
    's[ée]lectionn[ée]e?s',
    'pour\\s+tout\\s+le\\s+monde',
    'bloquer\\s+et\\s+signaler',
    // DE
    'kann\\s+nicht\\s+r[üu]ckg[äa]ngig\\s+gemacht\\s+werden',
    'nicht\\s+r[üu]ckg[äa]ngig',
    'endg[üu]ltig',
    'dauerhaft',
    'f[üu]r\\s+immer',
    'unwiderruflich',
    'unterhaltungen',
    'konversationen',
    'alle\\s+(?:nachrichten|chats|unterhaltungen)',
    'mehrere',
    'ausgew[äa]hlte[ns]?',
    'f[üu]r\\s+alle',
    'blockieren\\s+und\\s+melden',
    // IT
    'non\\s+pu[òo]\\s+essere\\s+annullat[ao]',
    'in\\s+modo\\s+permanente',
    'definitivamente',
    'per\\s+sempre',
    'irreversibile',
    'conversazioni',
    'tutti\\s+i\\s+messaggi',
    'tutte\\s+le\\s+(?:chat|conversazioni)',
    'pi[ùu]\\s+(?:chat|conversazioni)',
    'selezionat[ei]',
    'per\\s+tutti',
    'blocca\\s+e\\s+segnala',
    // NL
    'kan\\s+niet\\s+ongedaan\\s+worden\\s+gemaakt',
    'permanent',
    'voor\\s+altijd',
    'definitief',
    'onomkeerbaar',
    'gesprekken',
    'conversaties',
    'alle\\s+(?:berichten|gesprekken|chats)',
    'meerdere',
    'geselecteerde',
    'voor\\s+iedereen',
    'blokkeren\\s+en\\s+melden',
    // PL
    'nie\\s+mo[żz]na\\s+(?:tego\\s+)?cofn[ąa][ćc]',
    'nieodwracaln(?:ie|e|a)',
    'trwale',
    'na\\s+zawsze',
    'rozmowy',
    'rozm[óo]w',
    'czaty',
    'czat[óo]w',
    'wszystkie\\s+(?:wiadomo[śs]ci|czaty|rozmowy)',
    'kilka',
    'wiele',
    'zaznaczon(?:e|ych)',
    'wybran(?:e|ych)',
    'dla\\s+wszystkich',
    'zablokuj\\s+i\\s+zg[łl]o[śs]',
    // RU
    'нельзя\\s+отменить',
    'невозможно\\s+отменить',
    'безвозвратно',
    'навсегда',
    'окончательно',
    'чаты',
    'чатов',
    'беседы',
    'бесед',
    'все\\s+(?:сообщения|чаты|беседы)',
    'несколько',
    'выбранн(?:ые|ых)',
    'для\\s+всех',
    'заблокировать\\s+и\\s+пожаловаться',
    // UK
    'не\\s+можна\\s+скасувати',
    'неможливо\\s+скасувати',
    'назавжди',
    'безповоротно',
    'остаточно',
    'чати',
    'чатів',
    'розмови',
    'розмов',
    '(?:усі|всі)\\s+(?:повідомлення|чати|розмови)',
    'кілька',
    'декілька',
    'вибран(?:і|их)',
    'обран(?:і|их)',
    'для\\s+(?:всіх|усіх)',
    'заблокувати\\s+(?:й|та|і)\\s+поскаржитися',
    // SV
    'kan\\s+inte\\s+[åa]ngras',
    'g[åa]r\\s+inte\\s+att\\s+[åa]ngra',
    'f[öo]r\\s+alltid',
    'o[åa]terkallelig(?:t)?',
    'konversationer(?:na)?',
    'chattar(?:na)?',
    'alla\\s+(?:meddelanden|chattar|konversationer)',
    'flera',
    'valda',
    'markerade',
    'f[öo]r\\s+alla',
    'blockera\\s+och\\s+rapportera',
    // TR
    'ger[iİ]\\s+al[ıiI]namaz',
    'kal[ıiI]c[ıiI](?:\\s+olarak)?',
    'sonsuza\\s+dek',
    'sohbetler(?:[iİ])?',
    'g[öo]r[üu][şs]meler(?:[iİ])?',
    't[üu]m\\s+(?:mesajlar|sohbetler)',
    'b[iİ]rden\\s+fazla',
    'se[çc][iİ]l(?:[iİ]|en)',
    'herkes\\s+[iİ][çc][iİ]n',
    'engelle\\s+ve\\s+b[iİ]ld[iİ]r',
    // ID
    'tidak\\s+(?:dapat|bisa)\\s+(?:diurungkan|dibatalkan)',
    'secara\\s+permanen',
    'permanen',
    'selamanya',
    'semua\\s+(?:pesan|chat|percakapan)',
    'beberapa',
    '(?:yang\\s+)?dipilih',
    'terpilih',
    'untuk\\s+semua',
    'blokir\\s*(?:&|dan)\\s*laporkan',
    // VI
    'kh[ôo]ng\\s+th[ểe]\\s+ho[àa]n\\s+t[áa]c',
    'v[ĩi]nh\\s+vi[ễe]n',
    '(?:c[áa]c|nh[ữ]ng)\\s+(?:cu[ộo]c\\s+tr[òo]\\s+chuy[ệe]n|đo[ạa]n\\s+chat)',
    't[ấa]t\\s+c[ảa]\\s+(?:tin\\s+nh[ắa]n|cu[ộo]c\\s+tr[òo]\\s+chuy[ệe]n)',
    'nhi[ềe]u',
    '[đd][ãa]\\s+ch[ọo]n',
    'cho\\s+m[ọo]i\\s+ng[ưu][ờo]i',
    'ch[ặa]n\\s+v[àa]\\s+b[áa]o\\s+c[áa]o',
    // AR
    'بشكل\\s+نهائي',
    'نهائي(?:اً|ا)',
    '[إا]لى\\s+الأبد',
    'لل[أا]بد',
    'لا\\s+يمكن\\s+التراجع',
    'غير\\s+قابل\\s+للتراجع',
    '(?:ال)?محادثات',
    '(?:ال)?دردشات',
    '(?:جميع|كل)\\s+(?:الرسائل|المحادثات|الدردشات)',
    '(?:ال)?محدد(?:ة|ين)?',
    'متعدد(?:ة)?',
    'للجميع',
    'حظر\\s+و(?:ال)?[إا]بلاغ',
    // HI
    'स्थायी\\s+रूप\\s+से',
    'हमेशा\\s+के\\s+लिए',
    'वापस\\s+नहीं',
    'पूर्ववत\\s+नहीं',
    'अपरिवर्तनीय',
    'सभी\\s+(?:संदेश|चैट|बातचीत)',
    'कई\\s+(?:चैट|बातचीत)',
    'चुने\\s+गए',
    'चयनित',
    'ब्लॉक\\s+(?:और|करें\\s+और)\\s+रिपोर्ट',
    'सभी\\s+के\\s+लिए',
  ],
  [
    // TH
    'ไม่สามารถเลิกทำได้',
    'เลิกทำไม่ได้',
    'อย่างถาวร',
    'ถาวร',
    'ตลอดไป',
    'ข้อความทั้งหมด',
    'แชททั้งหมด',
    'แชตทั้งหมด',
    'การสนทนาทั้งหมด',
    'หลาย',
    'ที่เลือก',
    'สำหรับทุกคน',
    'บล็อกและรายงาน',
    // JA
    '元に戻せません',
    '取り消せません',
    '完全に削除',
    '永久に',
    'すべてのメッセージ',
    'すべての(?:チャット|会話)',
    '複数の',
    '選択した',
    '全員',
    'ブロックして報告',
    // KO
    '취소할\\s*수\\s*없',
    '되돌릴\\s*수\\s*없',
    '영구적으로',
    '영구\\s*삭제',
    '모든\\s*(?:메시지|대화|채팅)',
    '여러\\s*(?:대화|채팅)',
    '선택한',
    '모두에게서',
    '차단\\s*및\\s*신고',
    // ZH (CN & TW)
    '无法撤[销消回]',
    '無法復原',
    '无法恢复',
    '永久',
    '彻底删除',
    '徹底刪除',
    '(?:所有|全部)(?:消息|訊息|对话|對話|会话|會話|聊天)',
    '多个',
    '多個',
    '已选',
    '已選',
    '所选',
    '所選',
    '所有人',
    '屏蔽并举报',
    '封鎖並檢舉',
    '拉黑并举报',
  ],
);

const MOVE_CHAT_WITH_SENDER_RES: readonly RegExp[] = [
  // EN
  /move\s+chat\s+with\s+([^?.!؟。\n]{1,80}?)\s+to\s+(?:trash|bin)/iu,
  // ES
  /(?:mover|enviar)\s+(?:el\s+chat|la\s+conversaci[óo]n)\s+con\s+([^?.!؟。\n]{1,80}?)\s+a\s+la\s+papelera/iu,
  // PT (BR & PT)
  /mover\s+(?:a\s+conversa|o\s+chat)\s+com\s+([^?.!؟。\n]{1,80}?)\s+para\s+(?:a\s+(?:lixeira|reciclagem)|o\s+lixo)/iu,
  // FR
  /(?:mettre|d[ée]placer)\s+(?:la\s+(?:conversation|discussion)|le\s+chat)\s+avec\s+([^?.!؟。\n]{1,80}?)\s+(?:[àa]|dans)\s+la\s+corbeille/iu,
  // DE
  /(?:chat|unterhaltung|konversation)\s+mit\s+([^?.!؟。\n]{1,80}?)\s+in\s+(?:den\s+)?papierkorb/iu,
  // IT
  /sposta(?:re)?\s+(?:la\s+(?:chat|conversazione))\s+con\s+([^?.!؟。\n]{1,80}?)\s+nel\s+cestino/iu,
  // NL
  /(?:gesprek|chat)\s+met\s+([^?.!؟。\n]{1,80}?)\s+(?:verplaats(?:en)?\s+)?naar\s+(?:de\s+)?prullenbak/iu,
  // PL
  /przenie[śs][ćc]?\s+(?:czat|rozmow[ęe])\s+z\s+([^?.!؟。\n]{1,80}?)\s+do\s+kosza/iu,
  // RU
  /переместить\s+(?:чат|беседу)\s+с\s+([^?.!؟。\n]{1,80}?)\s+в\s+корзину/iu,
  // UK
  /перемістити\s+(?:чат|розмову)\s+(?:із|зі|з)\s+([^?.!؟。\n]{1,80}?)\s+(?:в|у|до)\s+(?:кошик[а]?|смітник[а]?)/iu,
  // SV
  /flytta\s+(?:chatten|konversationen)\s+med\s+([^?.!؟。\n]{1,80}?)\s+till\s+papperskorgen/iu,
  // TR
  /(?:^|[.!?؟。]\s*)([^\s.!?؟。\n][^?.!؟。\n]{0,79}?)\s+[iİ]le\s+(?:olan\s+)?(?:sohbet[iİ]|g[öo]r[üu][şs]mey[iİ])\s+[çc][öo]p\s+kutusuna/iu,
  // ID
  /pindahkan\s+(?:chat|percakapan)\s+dengan\s+([^?.!؟。\n]{1,80}?)\s+ke\s+sampah/iu,
  // VI
  /chuy[ểe]n\s+(?:cu[ộo]c\s+tr[òo]\s+chuy[ệe]n|đo[ạa]n\s+chat)\s+v[ớo]i\s+([^?.!؟。\n]{1,80}?)\s+v[àa]o\s+th[ùu]ng\s+r[áa]c/iu,
  // AR
  /نقل\s+(?:الدردشة|المحادثة)\s+مع\s+([^?.!؟。\n]{1,80}?)\s+[إا]لى\s+(?:سلة\s+)?(?:المهملات|المحذوفات)/iu,
  // HI
  /(?:^|[.!?।؟。]\s*)([^\s.!?।؟。\n][^?.!।؟。\n]{0,79}?)\s+के\s+साथ\s+(?:चैट|बातचीत)\s+को\s+(?:ट्रैश|बिन)\s+में/iu,
  // TH
  /ย้าย(?:แชท|แชต|การสนทนา)กับ\s*([^?.!؟。\n]{1,80}?)\s*ไป(?:ที่|ยัง)ถังขยะ/iu,
  // JA
  /(?:^|[.!?。]\s*)([^\s.!?。\n][^?.!。\n]{0,79}?)との(?:チャット|会話)を(?:ゴミ箱|ごみ箱)に移動/u,
  // KO
  /(?:^|[.!?。]\s*)([^\s.!?。\n][^?.!。\n]{0,79}?)님?(?:과|와)의\s*(?:대화|채팅)[을를]\s*휴지통으로/u,
  // ZH (CN & TW)
  /(?:将与|將與)\s*([^?.!。？\n]{1,80}?)\s*的(?:对话|對話|会话|會話|聊天)移(?:至|到)(?:回收站|垃圾桶|垃圾筒)/u,
];

function extractTrashDialogSender(dialog: string): string | null {
  for (const re of MOVE_CHAT_WITH_SENDER_RES) {
    const match = re.exec(dialog);
    if (match?.[1]) {
      const cleaned = match[1]
        .replace(/^["'«»「」『』“”‘’]+|["'«»「」『』“”‘’]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length > 0) return cleaned;
    }
  }
  return null;
}

export function confirmsRecoverableChatTrash(
  dialogText: string,
  buttonText: string,
  expectedSender?: string,
): boolean {
  const button = buttonText.replace(/\s+/g, ' ').trim();
  if (!CONFIRM_TRASH_BUTTON_RE.test(button)) return false;
  const dialog = dialogText.replace(/\s+/g, ' ').trim();
  if (dialog.length === 0) return false;
  if (
    PERMANENT_OR_BULK_TRASH_REJECT_RE.test(dialog) ||
    MULTI_CHAT_COUNT_RE.test(dialog)
  ) {
    return false;
  }
  if (!TRASH_DIALOG_RE.test(dialog) || !SINGULAR_CHAT_RE.test(dialog)) {
    return false;
  }
  const normalizedExpected = (expectedSender ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (normalizedExpected.length > 0 && normalizedExpected !== 'messages') {
    const dialogSender = extractTrashDialogSender(dialog)?.toLowerCase();
    if (dialogSender && dialogSender !== normalizedExpected) return false;
  }
  return true;
}
