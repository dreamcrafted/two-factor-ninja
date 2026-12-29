import { isElementDisabled, isVisible } from './dom-utils';
import { isLocalOrIpHost } from './domain-match';
import { hasOtpField } from './fill-otp';
import {
  decodeHtmlEntities,
  hasAsciiControlChar,
  stripHtmlNoise,
} from './html-utils';

const NOISE_DOMAINS = [
  'twitter.com',
  'x.com',
  'facebook.com',
  'linkedin.com',
  'instagram.com',
  'youtube.com',
  'fastmailusercontent.com',
  'googleusercontent.com',
] as const;

const NOISE_HOST_PREFIXES = [
  'status.',
  'help.',
  'docs.',
  'blog.',
  'support.',
  'community.',
  'learn.',
  'kb.',
] as const;

const NOISE_PATH =
  /\/(?:unsubscribe(?:[a-z0-9_-]*)|notifications|beacon|mute|actions\/runs|commits?|pulls?|issues|discussions|comments|releases|privacy|terms|support|help|preferences|settings|articles?|blog|docs|faq|guide|changelog|learn|imageproxy|proxy)\b|\.(?:png|jpe?g|gif|svg|css|js|ico|woff2?)$/i;

const NON_TOKEN_QUERY_PARAMS = new Set([
  'ref',
  'return',
  'return_to',
  'redirect',
  'redirect_uri',
  'next',
  'continue',
  'from',
  'source',
  'email_source',
  'ref_campaign',
  'ref_source',
  'lang',
  'locale',
  'hl',
  'tab',
  'view',
  'page',
  'section',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
]);

const DESTRUCTIVE_URL_PATH =
  /\/(?:revoke|deny|reject|block|lock|freeze|suspend|disable|logout|log[-_]?out|sign[-_]?out|signout|cancel|opt[-_]?out|optout|reset(?:[-_]?password)?|password[-_]?reset|forgot[-_]?password|change[-_]?password|delete[-_]?account|deactivate|close[-_]?account|report|flag|abuse|dispute|security[-_]?alert|activity)\b|[?&](?:action|op|intent|mode|type)=(?:revoke|deny|reject|block|lock|logout|signout|cancel|optout|reset|delete|report)\b/i;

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

const DESTRUCTIVE_TEXT = buildWordPattern(
  [
    // EN
    'revoke',
    'deny',
    'reject',
    'block',
    'lock(?:\\s+(?:my|your|the)?\\s*account)?',
    'freeze',
    'suspend',
    'log\\s*out',
    'sign\\s*out',
    'cancel',
    'opt\\s*out',
    'unsubscribe',
    'reset(?:\\s+(?:my|your)?\\s*password)?',
    'not\\s+(?:me|you)',
    "wasn['\u2019]?t\\s+(?:me|you)",
    "didn['\u2019]?t\\s+(?:request|sign\\s*in|authorize)",
    'was\\s+not\\s+(?:me|you)',
    'review\\s+(?:activity|security|devices?|sessions?)',
    'secure\\s+(?:my|your)\\s+account',
    'report\\s+(?:this|suspicious|fraud|phishing)',
    'manage\\s+(?:devices?|sessions?|preferences)',
    'track\\s+(?:your\\s+)?(?:order|shipment|package)',
    'view\\s+(?:order|receipt|invoice)',
    // PT (BR & PT)
    'revogar',
    'negar',
    'recusar',
    'rejeitar',
    'bloquear(?:\\s+(?:minha|sua|a)?\\s*conta)?',
    'congelar',
    'suspender',
    'sair',
    'terminar\\s+sess[ãa]o',
    'encerrar\\s+sess[ãa]o',
    'cancelar(?:\\s+(?:assinatura|subscri[çc][ãa]o|inscri[çc][ãa]o))?',
    'descadastrar(?:-se)?',
    'redefinir\\s+(?:minha\\s+|sua\\s+)?(?:senha|palavra-passe)',
    'repor\\s+(?:a\\s+)?palavra-passe',
    'n[ãa]o\\s+fui\\s+eu',
    'n[ãa]o\\s+solicitei',
    'denunciar\\s+(?:atividade|fraude|suspeita|phishing)',
    'proteger\\s+(?:minha|sua|a)\\s+conta',
    'rastrear\\s+(?:seu\\s+)?(?:pedido|encomenda|pacote)',
    'acompanhar\\s+(?:seu\\s+)?(?:pedido|encomenda)',
    'ver\\s+(?:pedido|encomenda|recibo|fatura)',
    // ES
    'revocar',
    'denegar',
    'rechazar',
    'bloquear(?:\\s+(?:mi|tu|la)?\\s*cuenta)?',
    'cerrar\\s+sesi[óo]n',
    'darse\\s+de\\s+baja',
    'anular\\s+(?:la\\s+)?suscripci[óo]n',
    'cancelar\\s+(?:la\\s+)?suscripci[óo]n',
    'restablecer\\s+(?:mi\\s+|tu\\s+)?contrase[ñn]a',
    'no\\s+fui\\s+yo',
    'no\\s+(?:lo\\s+)?solicit[ée]',
    'informar\\s+(?:de\\s+)?(?:actividad|fraude|sospechos[oa])',
    'reportar\\s+(?:actividad|fraude|sospechos[oa]|phishing)',
    'proteger\\s+(?:mi|tu)\\s+cuenta',
    'rastrear\\s+(?:tu\\s+)?(?:pedido|env[íi]o|paquete)',
    'seguir\\s+(?:tu\\s+)?(?:pedido|env[íi]o)',
    'ver\\s+(?:pedido|recibo|factura)',
    // FR
    'r[ée]voquer',
    'refuser',
    'rejeter',
    'bloquer(?:\\s+(?:mon|votre|le)?\\s*compte)?',
    'verrouiller\\s+(?:mon|votre|le)\\s+compte',
    'se\\s+d[ée]connecter',
    'd[ée]connexion',
    'annuler',
    'se\\s+d[ée]sabonner',
    'se\\s+d[ée]sinscrire',
    'd[ée]sabonnement',
    'r[ée]initialiser\\s+(?:mon\\s+|votre\\s+|le\\s+)?mot\\s+de\\s+passe',
    "ce\\s+n['\u2019]?[ée]tait\\s+pas\\s+moi",
    'pas\\s+moi',
    'signaler\\s+(?:une\\s+fraude|un\\s+abus|cette\\s+activit[ée]|comme\\s+suspect)',
    's[ée]curiser\\s+(?:mon|votre)\\s+compte',
    'suivre\\s+(?:ma|votre)\\s+(?:commande|colis|livraison)',
    'voir\\s+(?:la\\s+|ma\\s+|votre\\s+)?(?:commande|facture|re[çc]u)',
    // DE
    'widerrufen',
    'ablehnen',
    'verweigern',
    'sperren',
    'konto\\s+sperren',
    'abmelden',
    'ausloggen',
    'abbrechen',
    'abbestellen',
    'passwort\\s+zur[üu]cksetzen',
    'das\\s+war\\s+ich\\s+nicht',
    'nicht\\s+von\\s+mir',
    'verd[äa]chtige\\s+aktivit[äa]t\\s+melden',
    'betrug\\s+melden',
    'konto\\s+(?:sch[üu]tzen|sichern)',
    '(?:bestellung|sendung|paket)\\s+verfolgen',
    '(?:bestellung|rechnung|beleg|quittung)\\s+ansehen',
    // IT
    'revocare',
    'rifiutare',
    'rifiuta',
    'blocca(?:re)?(?:\\s+(?:il\\s+)?(?:mio|tuo)?\\s*account)?',
    'disconnetti',
    'esci',
    'annulla(?:\\s+iscrizione)?',
    'disiscriviti',
    'reimposta(?:re)?\\s+(?:la\\s+)?password',
    'non\\s+ero\\s+io',
    'non\\s+sono\\s+stato\\s+io',
    'segnala(?:re)?\\s+(?:attivit[àa]|frode|sospett[ao])',
    'proteggi\\s+(?:il\\s+tuo\\s+)?account',
    'traccia(?:re)?\\s+(?:il\\s+tuo\\s+)?(?:ordine|pacco|spedizione)',
    'visualizza(?:re)?\\s+(?:ordine|ricevuta|fattura)',
    // NL
    'intrekken',
    'weigeren',
    'afwijzen',
    'blokkeren',
    'account\\s+vergrendelen',
    'uitloggen',
    'annuleren',
    'uitschrijven',
    'afmelden',
    'wachtwoord\\s+(?:opnieuw\\s+instellen|resetten)',
    'dit\\s+was\\s+ik\\s+niet',
    'niet\\s+mij',
    '(?:fraude|verdachte\\s+activiteit)\\s+melden',
    'account\\s+beveiligen',
    '(?:bestelling|pakket|zending)\\s+volgen',
    '(?:bestelling|factuur|bon)\\s+bekijken',
    // PL
    'cofnij\\s+dost[ęe]p',
    'uniewa[żz]nij',
    'odm[óo]w',
    'odrzu[ćc]',
    'zablokuj(?:\\s+konto)?',
    'wyloguj(?:\\s+si[ęe])?',
    'anuluj(?:\\s+subskrypcj[ęe])?',
    'wypisz\\s+si[ęe]',
    'zrezygnuj\\s+z\\s+subskrypcji',
    'zresetuj\\s+has[łl]o',
    'resetuj\\s+has[łl]o',
    'to\\s+nie\\s+(?:by[łl]em\\s+)?ja',
    'zg[łl]o[śs]\\s+(?:nadu[żz]ycie|oszustwo|podejrzan[ąa])',
    'zabezpiecz\\s+konto',
    '[śs]led[źz]\\s+(?:zam[óo]wienie|przesy[łl]k[ęe]|paczk[ęe])',
    'zobacz\\s+(?:zam[óo]wienie|faktur[ęe]|paragon)',
    // RU
    'отозвать',
    'отклонить',
    'запретить',
    'заблокировать(?:\\s+аккаунт)?',
    'выйти',
    'отменить(?:\\s+подписку)?',
    'отписаться',
    'сбросить\\s+пароль',
    'это\\s+(?:был\\s+)?не\\s+я',
    'сообщить\\s+о\\s+(?:мошенничестве|подозрительной)',
    'защитить\\s+аккаунт',
    'отследить\\s+(?:заказ|посылку|доставку)',
    'посмотреть\\s+(?:заказ|чек|сч[её]т|квитанцию)',
    // UK
    'відкликати',
    'відхилити',
    'заборонити',
    'заблокувати(?:\\s+(?:акаунт|обліковий\\s+запис))?',
    'вийти',
    'скасувати(?:\\s+підписку)?',
    'відписатися',
    'скинути\\s+пароль',
    'це\\s+(?:був\\s+)?не\\s+я',
    'повідомити\\s+про\\s+(?:шахрайство|підозрілу)',
    'захистити\\s+(?:акаунт|обліковий\\s+запис)',
    'відстежити\\s+(?:замовлення|посилку|доставку)',
    'переглянути\\s+(?:замовлення|чек|рахунок|квитанцію)',
    // SV
    '[åa]terkalla',
    'neka',
    'avvisa',
    'blockera',
    'l[åa]s\\s+konto',
    'logga\\s+ut',
    'avbryt',
    'avsluta\\s+prenumeration(?:en)?',
    'avregistrera',
    '[åa]terst[äa]ll\\s+l[öo]senord(?:et)?',
    'det\\s+var\\s+inte\\s+jag',
    'rapportera\\s+(?:bedr[äa]geri|misst[äa]nkt)',
    'skydda\\s+(?:ditt\\s+)?konto',
    'sp[åa]ra\\s+(?:din\\s+)?(?:best[äa]llning|leverans|paket)',
    'visa\\s+(?:best[äa]llning|kvitto|faktura)',
    // TR
    '[iİ]ptal\\s+et',
    'reddet',
    'engelle',
    'hesab[ıiI]\\s+k[iİ]l[iİ]tle',
    '[çc][ıiI]k[ıiI][şs]\\s+yap',
    'oturumu\\s+kapat',
    'abonel[iİ]kten\\s+[çc][ıiI]k',
    '[şs][iİ]frey[iİ]\\s+s[ıiI]f[ıiI]rla',
    '[şs][iİ]fre\\s+s[ıiI]f[ıiI]rla',
    'bu\\s+ben\\s+de[ğg][iİ]ld[iİ]m',
    'ben\\s+de[ğg][iİ]lim',
    '[şs][üu]phel[iİ]\\s+(?:etk[iİ]nl[iİ][ğg][iİ]|[iİ][şs]lem[iİ])\\s+b[iİ]ld[iİ]r',
    'hesab[ıiI](?:n[ıiI])?\\s+g[üu]vene\\s+al',
    's[iİ]par[iİ][şs]\\s+tak[iİ]p',
    'kargo\\s+tak[iİ]p',
    '(?:s[iİ]par[iİ][şs]|fatura|makbuz)\\s+g[öo]r[üu]nt[üu]le',
    // ID
    'cabut',
    'tolak',
    'blokir',
    'kunci\\s+akun',
    'bekukan',
    'keluar',
    'batalkan',
    'berhenti\\s+berlangganan',
    'atur\\s+ulang\\s+kata\\s+sandi',
    'reset\\s+kata\\s+sandi',
    'bukan\\s+saya',
    'laporkan\\s+(?:penipuan|aktivitas\\s+mencurigakan)',
    'amankan\\s+akun',
    'lacak\\s+(?:pesanan|pengiriman|paket)',
    'lihat\\s+(?:pesanan|faktur|tagihan|struk|kwitansi)',
    // VI
    'thu\\s+h[ồo]i',
    't[ừu]\\s+ch[ốo]i',
    'ch[ặa]n',
    'kh[óo]a\\s+t[àa]i\\s+kho[ảa]n',
    'đ[ăa]ng\\s+xu[ấa]t',
    'h[ủu]y(?:\\s+đ[ăa]ng\\s+k[ýy])?',
    'đ[ặa]t\\s+l[ạa]i\\s+m[ậa]t\\s+kh[ẩa]u',
    'kh[ôo]ng\\s+ph[ảa]i\\s+t[ôo]i',
    'b[áa]o\\s+c[áa]o\\s+(?:l[ừu]a\\s+đ[ảa]o|đ[áa]ng\\s+ng[ờo]|gian\\s+l[ậa]n)',
    'b[ảa]o\\s+v[ệe]\\s+t[àa]i\\s+kho[ảa]n',
    'theo\\s+d[õo]i\\s+(?:đ[ơo]n\\s+h[àa]ng|v[ậa]n\\s+đ[ơo]n|g[óo]i\\s+h[àa]ng)',
    'xem\\s+(?:đ[ơo]n\\s+h[àa]ng|h[óo]a\\s+đ[ơo]n|bi[êe]n\\s+lai)',
    // AR
    '[إا]لغاء(?:\\s+(?:الاشتراك|الوصول|الطلب))?',
    'رفض',
    'حظر',
    'قفل\\s+الحساب',
    'تجميد',
    'تسجيل\\s+الخروج',
    '[إا]عادة\\s+تعيين\\s+كلمة\\s+(?:المرور|السر)',
    'لم\\s+[أا]كن\\s+[أا]نا',
    'ليس\\s+[أا]نا',
    'ال[إا]بلاغ\\s+عن\\s+(?:نشاط|احتيال)',
    'ت[أا]مين\\s+الحساب',
    'تتبع\\s+(?:الطلب|الشحنة)',
    'عرض\\s+(?:الطلب|الفاتورة|ال[إا]يصال)',
    // HI
    'रद्द\\s+करें',
    'अस्वीकार\\s+करें',
    'ब्लॉक\\s+करें',
    'खाता\\s+लॉक\\s+करें',
    'लॉग\\s*आउट',
    'साइन\\s*आउट',
    'सदस्यता\\s+रद्द\\s+करें',
    'अनसब्स्क्राइब',
    'पासवर्ड\\s+रीसेट\\s+करें',
    'यह\\s+मैं\\s+नहीं\\s+(?:था|थी)',
    'संदिग्ध\\s+(?:गतिविधि|धोखाधड़ी)\\s+की\\s+रिपोर्ट',
    'खाता\\s+सुरक्षित\\s+करें',
    '(?:ऑर्डर|शिपमेंट|पैकेज)\\s+ट्रैक\\s+करें',
    '(?:ऑर्डर|बिल|रसीद|चालान)\\s+देखें',
  ],
  [
    // TH
    'เพิกถอน',
    'ปฏิเสธ',
    'บล็อก',
    'ล็อกบัญชี',
    'ออกจากระบบ',
    'ยกเลิก(?:การสมัคร|การรับข่าวสาร)?',
    'รีเซ็ตรหัสผ่าน',
    'ไม่ใช่ฉัน',
    'รายงาน(?:การฉ้อโกง|กิจกรรมที่น่าสงสัย)',
    'ปกป้องบัญชี',
    'ติดตาม(?:คำสั่งซื้อ|พัสดุ)',
    'ดู(?:คำสั่งซื้อ|ใบเสร็จ|ใบแจ้งหนี้)',
    // JA
    '取り消す',
    '拒否',
    'ブロック',
    'アカウントをロック',
    'ログアウト',
    'サインアウト',
    'キャンセル',
    '配信停止',
    '購読解除',
    'パスワードをリセット',
    '身に覚えがない',
    '心当たりがない',
    '不正を報告',
    'アカウントを保護',
    '(?:注文|配送|荷物)を追跡',
    '(?:注文|領収書|請求書)を表示',
    // KO
    '취소',
    '거부',
    '차단',
    '계정\\s*잠금',
    '로그아웃',
    '구독\\s*취소',
    '수신\\s*거부',
    '비밀번호\\s*재설정',
    '본인이\\s*아닙니다',
    '내가\\s*아님',
    '사기\\s*신고',
    '의심스러운\\s*활동\\s*신고',
    '계정\\s*보호',
    '(?:주문|배송)\\s*추적',
    '(?:주문|영수증|청구서)\\s*보기',
    // ZH (CN & TW)
    '撤销',
    '撤銷',
    '拒绝',
    '拒絕',
    '屏蔽',
    '封鎖',
    '锁定账户',
    '鎖定帳戶',
    '冻结账户',
    '凍結帳戶',
    '退出登录',
    '登出',
    '注销',
    '註銷',
    '取消(?:订阅|訂閱)?',
    '退订',
    '退訂',
    '重置密码',
    '重設密碼',
    '不是本人',
    '不是我',
    '举报',
    '檢舉',
    '保护账户',
    '保護帳戶',
    '追踪订单',
    '追蹤訂單',
    '查看(?:订单|訂單|发票|發票|收据|收據)',
  ],
);

const BARE_URL_SECURITY_ALERT_RE = buildWordPattern(
  [
    // EN
    "if\\s+this\\s+(?:wasn['\u2019]?t|was\\s+not)\\s+(?:you|me)",
    "(?:wasn['\u2019]?t|was\\s+not)\\s+(?:you|me),?\\s*(?:let\\s+us\\s+know|report|tap|click|secure|lock)",
    'we\\s+noticed\\s+a\\s+(?:new\\s+)?(?:login|sign[-\\s]?in)',
    'unrecognized\\s+(?:device|login|sign[-\\s]?in)',
    // PT (BR & PT)
    'se\\s+n[ãa]o\\s+foi\\s+voc[êe]',
    'se\\s+n[ãa]o\\s+foste\\s+tu',
    'notamos\\s+um\\s+novo\\s+(?:login|acesso)',
    'detet[áa]mos\\s+um\\s+novo\\s+in[íi]cio\\s+de\\s+sess[ãa]o',
    'dispositivo\\s+(?:n[ãa]o\\s+reconhecido|desconhecido)',
    // ES
    'si\\s+no\\s+fuiste\\s+t[úu]',
    'si\\s+no\\s+fue\\s+usted',
    'detectamos\\s+un\\s+nuevo\\s+inicio\\s+de\\s+sesi[óo]n',
    'hemos\\s+detectado\\s+un\\s+nuevo\\s+inicio\\s+de\\s+sesi[óo]n',
    'dispositivo\\s+(?:no\\s+reconocido|desconocido)',
    // FR
    "si\\s+ce\\s+n['\u2019]?[ée]tait\\s+pas\\s+vous",
    'nous\\s+avons\\s+(?:remarqu[ée]|d[ée]tect[ée])\\s+une\\s+nouvelle\\s+connexion',
    'appareil\\s+(?:non\\s+reconnu|inconnu)',
    // DE
    'falls\\s+sie\\s+das\\s+nicht\\s+waren',
    'wenn\\s+du\\s+das\\s+nicht\\s+warst',
    'wir\\s+haben\\s+eine\\s+neue\\s+anmeldung\\s+(?:bemerkt|festgestellt)',
    'unbekanntes\\s+ger[äa]t',
    // IT
    'se\\s+non\\s+sei\\s+stato\\s+tu',
    'abbiamo\\s+(?:notato|rilevato)\\s+un\\s+nuovo\\s+accesso',
    'dispositivo\\s+(?:non\\s+riconosciuto|sconosciuto)',
    // NL
    'als\\s+jij\\s+dit\\s+niet\\s+was',
    'we\\s+hebben\\s+een\\s+nieuwe\\s+aanmelding\\s+opgemerkt',
    'onbekend\\s+apparaat',
    // PL
    'je[śs]li\\s+to\\s+nie\\s+ty',
    'zauwa[żz]yli[śs]my\\s+nowe\\s+logowanie',
    'nieznane\\s+urz[ąa]dzenie',
    // RU
    'если\\s+это\\s+были\\s+не\\s+вы',
    'мы\\s+заметили\\s+новый\\s+вход',
    'обнаружен\\s+новый\\s+вход',
    'незнакомое\\s+устройство',
    'нераспознанное\\s+устройство',
    // UK
    'якщо\\s+це\\s+були\\s+не\\s+ви',
    'ми\\s+помітили\\s+новий\\s+вхід',
    'виявлено\\s+новий\\s+вхід',
    'невідомий\\s+пристрій',
    // SV
    'om\\s+det\\s+inte\\s+var\\s+du',
    'vi\\s+uppt[äa]ckte\\s+en\\s+ny\\s+inloggning',
    'ok[äa]nd\\s+enhet',
    // TR
    'bu\\s+s[iİ]z\\s+de[ğg][iİ]lsen[iİ]z',
    'yen[iİ]\\s+b[iİ]r\\s+g[iİ]r[iİ][şs]\\s+fark\\s+ett[iİ]k',
    'tan[ıiI]nmayan\\s+c[iİ]haz',
    // ID
    'jika\\s+(?:ini|itu)\\s+bukan\\s+anda',
    'kami\\s+mendeteksi\\s+(?:login|masuk)\\s+baru',
    'perangkat\\s+tidak\\s+dikenal',
    // VI
    'n[ếe]u\\s+đ[âa]y\\s+kh[ôo]ng\\s+ph[ảa]i\\s+(?:l[àa]\\s+)?b[ạa]n',
    'ch[úu]ng\\s+t[ôo]i\\s+ph[áa]t\\s+hi[ệe]n\\s+(?:l[ầa]n\\s+)?đ[ăa]ng\\s+nh[ậa]p\\s+m[ớo]i',
    'thi[ếe]t\\s+b[ịi]\\s+(?:l[ạa]|kh[ôo]ng\\s+x[áa]c\\s+đ[ịi]nh)',
    // AR
    '[إا]ذا\\s+لم\\s+تكن\\s+[أا]نت',
    'لاحظنا\\s+تسجيل\\s+دخول\\s+جديد',
    'جهاز\\s+غير\\s+معروف',
    // HI
    'यदि\\s+यह\\s+आप\\s+नहीं\\s+थे',
    'अगर\\s+यह\\s+आप\\s+नहीं\\s+थे',
    'हमने\\s+एक\\s+नया\\s+(?:लॉगिन|साइन\\s+इन)\\s+देखा',
    'अज्ञात\\s+डिवाइस',
  ],
  [
    // TH
    'หากไม่ใช่คุณ',
    'เราพบการเข้าสู่ระบบใหม่',
    'อุปกรณ์ที่ไม่รู้จัก',
    // JA
    '身に覚えがない場合',
    '心当たりがない場合',
    '新しいログインを検出',
    '不明なデバイス',
    // KO
    '본인이\\s*아닌\\s*경우',
    '새로운\\s*로그인(?:이|을)\\s*감지',
    '알\\s*수\\s*없는\\s*기기',
    // ZH (CN & TW)
    '如果不是您本人',
    '若非您本人',
    '检测到新登录',
    '偵測到新登入',
    '未知设备',
    '未知裝置',
  ],
);

const NON_AUTH_CTA_TEXT = buildWordPattern(
  [
    // EN
    '(?:view|see|check|download|read|review)\\s+(?:my\\s+|your\\s+|the\\s+|latest\\s+|account\\s+)?(?:balance|statements?|bills?|invoices?|receipts?|orders?|payments?|messages?|documents?|details|summary|reports?|billing)',
    '(?:pay|make)\\s+(?:my\\s+|your\\s+|a\\s+)?(?:bill|balance|invoice|payment|now)',
    '(?:update|edit|change)\\s+(?:my\\s+|your\\s+)?(?:payment|billing|card|settings|preferences|profile|contact\\s+info(?:rmation)?|notifications?)',
    'manage\\s+(?:my\\s+|your\\s+)?(?:account|billing|subscriptions?|payments?|notifications?|settings)',
    // PT (BR & PT)
    '(?:ver|visualizar|consultar|baixar|transferir|ler)\\s+(?:o\\s+|a\\s+|meu\\s+|seu\\s+)?(?:saldo|extrato|fatura|boleto|conta|recibo|pedido|encomenda|pagamento|mensagens|documentos|resumo)',
    'pagar\\s+(?:a\\s+|sua\\s+|o\\s+)?(?:fatura|conta|boleto|saldo)',
    '(?:atualizar|editar|alterar)\\s+(?:pagamento|faturamento|cart[ãa]o|configura[çc][õo]es|defini[çc][õo]es|prefer[êe]ncias|perfil)',
    '(?:gerenciar|gerir)\\s+(?:conta|assinaturas?|subscri[çc][õo]es|pagamentos?|notifica[çc][õo]es|configura[çc][õo]es)',
    // ES
    '(?:ver|consultar|descargar|leer|revisar)\\s+(?:mi\\s+|tu\\s+|el\\s+|la\\s+)?(?:saldo|estado\\s+de\\s+cuenta|extracto|factura|recibo|pedido|pago|mensajes|documentos|resumen)',
    'pagar\\s+(?:mi\\s+|tu\\s+|la\\s+)?(?:factura|cuenta|saldo)',
    '(?:actualizar|editar|cambiar)\\s+(?:pago|facturaci[óo]n|tarjeta|configuraci[óo]n|preferencias|perfil|notificaciones)',
    'administrar\\s+(?:mi\\s+|tu\\s+)?(?:cuenta|facturaci[óo]n|suscripciones|pagos|notificaciones|configuraci[óo]n)',
    // FR
    '(?:voir|consulter|t[ée]l[ée]charger|lire)\\s+(?:mon\\s+|votre\\s+|le\\s+|la\\s+|les\\s+)?(?:solde|relev[ée]|facture|re[çc]u|commande|paiement|messages|documents|r[ée]capitulatif)',
    'payer\\s+(?:ma\\s+|votre\\s+|la\\s+)?(?:facture|solde)',
    '(?:mettre\\s+[àa]\\s+jour|modifier)\\s+(?:le\\s+|la\\s+|les\\s+|mon\\s+|votre\\s+)?(?:paiement|facturation|carte|param[èe]tres|pr[ée]f[ée]rences|profil|notifications)',
    'g[ée]rer\\s+(?:mon\\s+|votre\\s+|les\\s+)?(?:compte|facturation|abonnements?|paiements?|notifications|param[èe]tres)',
    // DE
    '(?:kontostand|kontoauszug|rechnung|beleg|quittung|bestellung|zahlung|nachrichten|dokumente|details|[üu]bersicht)\\s+(?:ansehen|anzeigen|pr[üu]fen|herunterladen|lesen)',
    '(?:rechnung|betrag|saldo)\\s+bezahlen',
    '(?:zahlung|zahlungsmethode|karte|einstellungen|profil|benachrichtigungen)\\s+(?:aktualisieren|[äa]ndern|bearbeiten)',
    '(?:konto|abonnements?|zahlungen|benachrichtigungen|einstellungen)\\s+verwalten',
    // IT
    '(?:visualizza|vedi|controlla|scarica|leggi)\\s+(?:il\\s+|la\\s+|i\\s+|le\\s+)?(?:saldo|estratto\\s+conto|fattura|bolletta|ricevuta|ordine|pagamento|messaggi|documenti)',
    'paga(?:re)?\\s+(?:la\\s+)?(?:fattura|bolletta|saldo)',
    '(?:aggiorna|modifica)\\s+(?:pagamento|fatturazione|carta|impostazioni|preferenze|profilo|notifiche)',
    'gestisci\\s+(?:account|fatturazione|abbonamenti|pagamenti|notifiche|impostazioni)',
    // NL
    '(?:saldo|afschrift|factuur|rekening|bon|bestelling|betaling|berichten|documenten|overzicht)\\s+(?:bekijken|inzien|downloaden|lezen)',
    '(?:factuur|rekening)\\s+betalen',
    '(?:betaling|betaalmethode|kaart|instellingen|voorkeuren|profiel|meldingen)\\s+(?:bijwerken|wijzigen|bewerken)',
    '(?:account|facturering|abonnementen|betalingen|meldingen|instellingen)\\s+beheren',
    // PL
    '(?:zobacz(?:y[ćc])?|sprawd(?:[źz]|zi[ćc])|pob(?:ierz|ra[ćc])|przeczyta(?:j|[ćc]))\\s+(?:saldo|wyci[ąa]g|faktur[ęe]|rachunek|paragon|zam[óo]wienie|p[łl]atno[śs][ćc]|wiadomo[śs]ci|dokumenty)',
    'op[łl]a[ćc]\\s+(?:faktur[ęe]|rachunek)',
    'zap[łl]a[ćc]\\s+(?:faktur[ęe]|rachunek|teraz)',
    '(?:zaktualizuj|edytuj|zmie[ńn])\\s+(?:p[łl]atno[śs][ćc]|kart[ęe]|ustawienia|preferencje|profil|powiadomienia)',
    'zarz[ąa]dzaj\\s+(?:kontem|subskrypcjami|p[łl]atno[śs]ciami|powiadomieniami|ustawieniami)',
    // RU
    '(?:посмотреть|проверить|скачать|прочитать)\\s+(?:баланс|выписку|сч[её]т|квитанцию|чек|заказ|плат[её]ж|сообщения|документы)',
    'оплатить\\s+(?:сч[её]т|заказ|сейчас)',
    '(?:обновить|изменить)\\s+(?:способ\\s+оплаты|карту|настройки|профиль|уведомления)',
    'управлять\\s+(?:аккаунтом|подписками|платежами|уведомлениями|настройками)',
    // UK
    '(?:переглянути|перевірити|завантажити|прочитати)\\s+(?:баланс|виписку|рахунок|квитанцію|чек|замовлення|платіж|повідомлення|документи)',
    'оплатити\\s+(?:рахунок|замовлення|зараз)',
    '(?:оновити|змінити)\\s+(?:спосіб\\s+оплати|картку|налаштування|профіль|сповіщення)',
    'керувати\\s+(?:акаунтом|підписками|платежами|сповіщеннями|налаштуваннями)',
    // SV
    '(?:visa|se|kontrollera|ladda\\s+ner|l[äa]s)\\s+(?:saldo|kontoutdrag|faktura|r[äa]kning|kvitto|best[äa]llning|betalning|meddelanden|dokument)',
    'betala\\s+(?:faktura|r[äa]kning|nu)',
    '(?:uppdatera|redigera|[äa]ndra)\\s+(?:betalning|kort|inst[äa]llningar|profil|aviseringar)',
    'hantera\\s+(?:konto|prenumerationer|betalningar|aviseringar|inst[äa]llningar)',
    // TR
    '(?:bak[iİ]ye|ekstre|hesap\\s+[öo]zet[iİ]|fatura|makbuz|s[iİ]par[iİ][şs]|[öo]deme|mesajlar|belgeler)\\s+(?:g[öo]r[üu]nt[üu]le|[iİ]nd[iİ]r|oku|[iİ]ncele)',
    'fatura\\s+[öo]de',
    '(?:[öo]deme|kart|ayarlar|prof[iİ]l|b[iİ]ld[iİ]r[iİ]mler)(?:[ıiI])?\\s+(?:g[üu]ncelle|d[üu]zenle|de[ğg][iİ][şs]t[iİ]r)',
    '(?:hesap|abonel[iİ]k|[öo]deme|b[iİ]ld[iİ]r[iİ]m|ayar)(?:lar[ıiI])?\\s+y[öo]net',
    // ID
    '(?:lihat|cek|unduh|baca)\\s+(?:saldo|mutasi|tagihan|faktur|kwitansi|struk|pesanan|pembayaran|pesan|dokumen)',
    'bayar\\s+(?:tagihan|faktur|sekarang)',
    '(?:perbarui|ubah|edit)\\s+(?:pembayaran|kartu|pengaturan|preferensi|profil|notifikasi)',
    'kelola\\s+(?:akun|tagihan|langganan|pembayaran|notifikasi|pengaturan)',
    // VI
    '(?:xem|ki[ểe]m\\s+tra|t[ảa]i\\s+xu[ốo]ng|đ[ọo]c)\\s+(?:s[ốo]\\s+d[ưu]|sao\\s+k[êe]|h[óo]a\\s+đ[ơo]n|bi[êe]n\\s+lai|đ[ơo]n\\s+h[àa]ng|thanh\\s+to[áa]n|tin\\s+nh[ắa]n|t[àa]i\\s+li[ệe]u)',
    'thanh\\s+to[áa]n\\s+(?:h[óo]a\\s+đ[ơo]n|ngay)',
    '(?:c[ậa]p\\s+nh[ậa]t|ch[ỉi]nh\\s+s[ửu]a|thay\\s+đ[ổo]i)\\s+(?:thanh\\s+to[áa]n|th[ẻe]|c[àa]i\\s+đ[ặa]t|h[ồo]\\s+s[ơo]|th[ôo]ng\\s+b[áa]o)',
    'qu[ảa]n\\s+l[ýy]\\s+(?:t[àa]i\\s+kho[ảa]n|g[óo]i\\s+đ[ăa]ng\\s+k[ýy]|thanh\\s+to[áa]n|th[ôo]ng\\s+b[áa]o|c[àa]i\\s+đ[ặa]t)',
    // AR
    '(?:عرض|تنزيل|تحميل|قراءة|مراجعة)\\s+(?:الرصيد|كشف\\s+الحساب|الفاتورة|ال[إا]يصال|الطلب|الرسائل|المستندات)',
    'دفع\\s+(?:الفاتورة|الرصيد|ال[آا]ن)',
    '(?:تحديث|تعديل|تغيير)\\s+(?:الدفع|البطاقة|ال[إا]عدادات|التفضيلات|الملف\\s+الشخصي|ال[إا]شعارات)',
    '[إا]دارة\\s+(?:الحساب|الفواتير|الاشتراكات|المدفوعات|ال[إا]شعارات|ال[إا]عدادات)',
    // HI
    '(?:बैलेंस|स्टेटमेंट|बिल|चालान|रसीद|ऑर्डर|भुगतान|संदेश|दस्तावेज़)\\s+(?:देखें|जांचें|डाउनलोड\\s+करें|पढ़ें)',
    'बिल\\s+का\\s+भुगतान\\s+करें',
    '(?:भुगतान|कार्ड|सेटिंग्स|प्रोफ़ाइल|सूचनाएं)\\s+(?:अपडेट|संपादित|बदलें)',
    '(?:खाता|बिलिंग|सदस्यता|भुगतान|सेटिंग्स)\\s+प्रबंधित\\s+करें',
  ],
  [
    // TH
    '(?:ดู|ตรวจสอบ|ดาวน์โหลด|อ่าน)(?:ยอดคงเหลือ|รายการเดินบัญชี|ใบแจ้งหนี้|บิล|ใบเสร็จ|คำสั่งซื้อ|การชำระเงิน|ข้อความ|เอกสาร)',
    'ชำระ(?:บิล|ใบแจ้งหนี้|เงิน)',
    '(?:อัปเดต|แก้ไข|เปลี่ยน)(?:การชำระเงิน|บัตร|การตั้งค่า|โปรไฟล์|การแจ้งเตือน)',
    'จัดการ(?:บัญชี|การสมัครสมาชิก|การชำระเงิน|การแจ้งเตือน|การตั้งค่า)',
    // JA
    '(?:残高|明細|請求書|領収書|注文|支払い|メッセージ|書類)を(?:表示|確認|ダウンロード)',
    '(?:請求書|料金)を支払う',
    '(?:支払い方法|カード|設定|プロフィール|通知)を(?:更新|変更)',
    '(?:アカウント|請求|サブスクリプション|通知|設定)を管理',
    // KO
    '(?:잔액|명세서|청구서|영수증|주문|결제|메시지|문서)\\s*(?:보기|확인|다운로드)',
    '(?:청구서|요금)\\s*결제',
    '(?:결제\\s*수단|카드|설정|프로필|알림)\\s*(?:업데이트|변경|수정)',
    '(?:계정|결제|구독|알림|설정)\\s*관리',
    // ZH (CN & TW)
    '(?:查看|下载|下載|阅读|閱讀)(?:余额|餘額|账单|帳單|賬單|对账单|對帳單|发票|發票|收据|收據|订单|訂單|消息|訊息|文档|文件)',
    '(?:支付|缴纳|繳納)(?:账单|帳單|发票|發票|费用|費用)',
    '(?:更新|修改|编辑|編輯)(?:付款方式|银行卡|信用卡|设置|設定|偏好|个人资料|個人資料|通知)',
    '管理(?:账户|帳戶|账单|帳單|订阅|訂閱|付款|通知|设置|設定)',
  ],
);

const OPEN_REDIRECT_PATH_RE =
  /^\/(?:url|redirect|redir|out|goto|away|exit|leave|external)\b/i;
const OPEN_REDIRECT_PARAMS = [
  'q',
  'url',
  'u',
  'to',
  'dest',
  'target',
  'redirect',
  'redirect_uri',
  'next',
  'continue',
  'return',
  'return_to',
  'r',
] as const;

const AUTH_PATH_TOKEN =
  /^(?:login|signin|sign-in|sign_in|auth|magic|verify|confirm|callback|sso|session|token|one-time|one_time|onetime|email-link|email_link|passwordless)$/i;
const AUTH_PATH_PHRASE =
  /(?:^|[-_.])(?:sign[-_]?in|one[-_]?time|email[-_]?link)(?:$|[-_.])/i;
const AUTH_QUERY_KEY =
  /(?:^|[-_])(?:login|signin|auth|magic|verify|confirm|callback|sso|session|token|code|oobcode|otp|ticket|nonce|sig|signature|one[-_]?time|passwordless)(?:$|[-_])|(?:token|code)$/i;

const NON_TOKEN_QUERY_VALUES =
  /^(?:true|false|yes|no|required|expired|timeout|standard|default|email|password|web|mobile|desktop)$/i;

const AUTH_TEXT = buildWordPattern(
  [
    // EN
    'sign\\s+in',
    'log\\s+in',
    'magic\\s+link',
    'verify\\s+(?:your\\s+)?email',
    'confirm\\s+(?:your\\s+)?(?:email|sign[-\\s]?in|log[-\\s]?in)',
    'one-click\\s+(?:sign[-\\s]?in|log[-\\s]?in|login)',
    'complete\\s+(?:sign[-\\s]?in|log[-\\s]?in)',
    'authenticate',
    'enter\\s+workspace',
    // ES
    'iniciar\\s+sesi[óo]n',
    'enlace\\s+m[áa]gico',
    'enlace\\s+de\\s+(?:inicio\\s+de\\s+sesi[óo]n|acceso|verificaci[óo]n)',
    'verifica(?:r)?\\s+tu\\s+correo',
    'confirma(?:r)?\\s+tu\\s+(?:correo|inicio\\s+de\\s+sesi[óo]n)',
    // PT (BR & PT)
    'entrar',
    'fazer\\s+login',
    'iniciar\\s+sess[ãa]o',
    '(?:link|ligac[ãa]o|liga[çc][ãa]o|hiperliga[çc][ãa]o)\\s+m[áa]gic[oa]',
    '(?:link|liga[çc][ãa]o)\\s+de\\s+(?:acesso|login|in[íi]cio\\s+de\\s+sess[ãa]o|verifica[çc][ãa]o)',
    'verifi(?:car|que)\\s+(?:o\\s+)?seu\\s+e-?mail',
    'confirm(?:ar|e)\\s+(?:o\\s+)?seu\\s+(?:e-?mail|acesso|login|in[íi]cio\\s+de\\s+sess[ãa]o)',
    // FR
    'se\\s+connecter',
    'connexion',
    'lien\\s+magique',
    'lien\\s+de\\s+(?:connexion|v[ée]rification)',
    'v[ée]rifi(?:er|ez)\\s+votre\\s+(?:adresse\\s+)?(?:e-?mail|courriel)',
    'confirm(?:er|ez)\\s+votre\\s+(?:(?:adresse\\s+)?(?:e-?mail|courriel)|connexion)',
    // DE
    'anmelden',
    'einloggen',
    'anmeldelink',
    'best[äa]tigungslink',
    'magischer\\s+link',
    'e-?mail(?:-adresse)?\\s+best[äa]tigen',
    'anmeldung\\s+best[äa]tigen',
    // IT
    'accedi',
    'accedere',
    'link\\s+magico',
    'link\\s+di\\s+(?:accesso|verifica)',
    'verifica(?:re)?\\s+la\\s+tua\\s+e-?mail',
    "conferma(?:re)?\\s+(?:la\\s+tua\\s+e-?mail|l['\u2019]accesso)",
    // NL
    'inloggen',
    'aanmelden',
    'magische\\s+link',
    'inloglink',
    'verificatielink',
    'bevestig\\s+je\\s+e-?mail',
    'verifieer\\s+je\\s+e-?mail',
    // PL
    'zaloguj(?:\\s+si[ęe])?',
    'zalogowa[ćc]\\s+si[ęe]',
    'magiczny\\s+link',
    'link\\s+(?:do\\s+logowania|logowania|weryfikacyjny|potwierdzaj[ąa]cy)',
    '(?:zweryfikuj|potwierd[źz])\\s+(?:sw[óo]j\\s+)?(?:adres\\s+)?e-?mail',
    'potwierd[źz]\\s+logowanie',
    // RU
    'войти',
    '(?:волшебная|магическая)\\s+ссылка',
    'ссылка\\s+(?:для\\s+входа|подтверждения)',
    'подтверд(?:ить|ите)\\s+(?:ваш\\s+|свой\\s+)?(?:e-?mail|почту|электронную\\s+почту|вход)',
    // UK
    '[ув]війти',
    '(?:чарівне|магічне)\\s+посилання',
    'посилання\\s+(?:для\\s+входу|підтвердження)',
    'підтверд(?:ити|іть|ьте)\\s+(?:вашу\\s+|свою\\s+)?(?:e-?mail|пошту|електронну\\s+пошту|вхід)',
    // SV
    'logga\\s+in',
    'magisk\\s+l[äa]nk',
    'inloggningsl[äa]nk',
    'verifieringsl[äa]nk',
    'bekr[äa]ftelsel[äa]nk',
    '(?:verifiera|bekr[äa]fta)\\s+(?:din\\s+)?(?:e-?post(?:adress)?|inloggning)',
    // TR
    'g[iİ]r[iİ][şs]\\s+yap(?:[ıiI]n)?',
    'oturum\\s+a[çc](?:[ıiI]n)?',
    's[iİ]h[iİ]rl[iİ]\\s+ba[ğg]lant[ıiI]',
    '(?:g[iİ]r[iİ][şs]|oturum\\s+a[çc]ma|do[ğg]rulama)\\s+ba[ğg]lant[ıiI](?:s[ıiI])?',
    'e-?posta(?:n[ıiI]|\\s+adres[iİ]n[iİ])?\\s+(?:do[ğg]rula|onayla)',
    'g[iİ]r[iİ][şs][iİ]\\s+(?:onayla|do[ğg]rula)',
    // ID
    'masuk',
    'tautan\\s+(?:ajaib|masuk|login|verifikasi|konfirmasi)',
    '(?:verifikasi|konfirmasi)\\s+(?:email|masuk|login)',
    // VI
    'đ[ăa]ng\\s+nh[ậa]p',
    'li[êe]n\\s+k[ếe]t\\s+(?:ma\\s+thu[ậa]t|đ[ăa]ng\\s+nh[ậa]p|x[áa]c\\s+(?:minh|nh[ậa]n))',
    'x[áa]c\\s+(?:minh|nh[ậa]n)\\s+(?:email|đ[ăa]ng\\s+nh[ậa]p)',
    // AR
    '(?:ل)?تسجيل\\s+الدخول',
    'رابط\\s+(?:سحري|تسجيل\\s+الدخول|الدخول|التحقق|الت[أا]كيد)',
    '(?:ت[أا]كيد|التحقق\\s+من)\\s+(?:بريدك|البريد\\s+ال[إا]لكتروني|تسجيل\\s+الدخول)',
    // HI
    'लॉग\\s*इन(?:\\s+करें)?',
    'लॉगिन(?:\\s+करें)?',
    'साइन\\s*इन(?:\\s+करें)?',
    '(?:मैजिक|लॉग\\s*इन|लॉगिन|साइन\\s*इन|सत्यापन|पुष्टि)\\s+लिंक',
    'ईमेल\\s+(?:सत्यापित\\s+करें|की\\s+पुष्टि\\s+करें)',
  ],
  [
    // TH
    'เข้าสู่ระบบ',
    'ลงชื่อเข้าใช้',
    'ลิงก์(?:วิเศษ|เข้าสู่ระบบ|ลงชื่อเข้าใช้|ยืนยัน)',
    'ยืนยัน(?:อีเมล|การเข้าสู่ระบบ)',
    // JA
    'ログイン',
    'サインイン',
    'マジックリンク',
    '(?:ログイン|認証|確認)リンク',
    'メールアドレスを(?:確認|認証)',
    // KO
    '로그인',
    '매직\\s*링크',
    '(?:로그인|인증|확인)\\s*링크',
    '이메일\\s*(?:인증|확인)',
    // ZH (CN & TW)
    '登录',
    '登入',
    '魔法链接',
    '魔法連結',
    '(?:登录|验证|确认)链接',
    '(?:登入|驗證|確認)連結',
    '验证(?:您的)?邮箱',
    '驗證(?:您的)?(?:電子郵件|信箱)',
  ],
);

const STRONG_MAGIC_LINK_INTENT_SPACED: readonly string[] = [
  // EN
  'magic\\s+link',
  'one[-\\s]?time\\s+(?:link|sign[-\\s]?in|log[-\\s]?in|login|access)',
  'one[-\\s]?click\\s+(?:sign[-\\s]?in|log[-\\s]?in|login)',
  'passwordless',
  'verify\\s+(?:your\\s+)?(?:email|account|identity|sign[-\\s]?in|log[-\\s]?in)',
  'confirm\\s+(?:your\\s+)?(?:email|account|sign[-\\s]?in|log[-\\s]?in)',
  'click\\s+(?:the\\s+)?(?:button|link)(?:\\s+below)?\\s+to\\s+(?:sign\\s*in|log\\s*in|verify)',
  'sign\\s*in\\s+(?:with|using)\\s+this\\s+(?:link|button)',
  'enter\\s+workspace',
  'complete\\s+(?:your\\s+)?(?:sign[-\\s]?in|log[-\\s]?in)',
  // ES
  'enlace\\s+m[áa]gico',
  'enlace\\s+de\\s+(?:inicio\\s+de\\s+sesi[óo]n|acceso|verificaci[óo]n|un\\s+solo\\s+uso)',
  'verifica(?:r)?\\s+tu\\s+(?:correo|cuenta)',
  'confirma(?:r)?\\s+tu\\s+(?:correo|inicio\\s+de\\s+sesi[óo]n)',
  'completa(?:r)?\\s+(?:el\\s+|tu\\s+)?inicio\\s+de\\s+sesi[óo]n',
  // PT (BR & PT)
  '(?:link|liga[çc][ãa]o|hiperliga[çc][ãa]o)\\s+m[áa]gic[oa]',
  '(?:link|liga[çc][ãa]o)\\s+de\\s+(?:acesso|login|in[íi]cio\\s+de\\s+sess[ãa]o|verifica[çc][ãa]o|uso\\s+[úu]nico)',
  'verifi(?:car|que)\\s+(?:o\\s+)?seu\\s+(?:e-?mail|correio)',
  'confirm(?:ar|e)\\s+(?:o\\s+)?seu\\s+(?:e-?mail|acesso|login|in[íi]cio\\s+de\\s+sess[ãa]o)',
  'conclu(?:ir|a)\\s+(?:o\\s+)?(?:seu\\s+)?(?:login|acesso|in[íi]cio\\s+de\\s+sess[ãa]o)',
  // FR
  'lien\\s+magique',
  'lien\\s+de\\s+(?:connexion|v[ée]rification)',
  'lien\\s+[àa]\\s+usage\\s+unique',
  'v[ée]rifi(?:er|ez)\\s+votre\\s+(?:adresse\\s+)?(?:e-?mail|courriel)',
  'confirm(?:er|ez)\\s+votre\\s+(?:(?:adresse\\s+)?(?:e-?mail|courriel)|connexion)',
  // DE
  'anmeldelink',
  'best[äa]tigungslink',
  'magischer\\s+link',
  'einmal-?link',
  'e-?mail(?:-adresse)?\\s+best[äa]tigen',
  'anmeldung\\s+best[äa]tigen',
  // IT
  'link\\s+magico',
  'link\\s+di\\s+(?:accesso|verifica)',
  'link\\s+monouso',
  'verifica(?:re)?\\s+la\\s+tua\\s+e-?mail',
  "conferma(?:re)?\\s+(?:la\\s+tua\\s+e-?mail|l['\u2019]accesso)",
  // NL
  'magische\\s+link',
  'inloglink',
  'verificatielink',
  'eenmalige\\s+link',
  'bevestig\\s+je\\s+e-?mail',
  'verifieer\\s+je\\s+e-?mail',
  // PL
  'magiczny\\s+link',
  'link\\s+(?:do\\s+logowania|logowania|weryfikacyjny|potwierdzaj[ąa]cy|jednorazowy)',
  '(?:zweryfikuj|potwierd[źz])\\s+(?:sw[óo]j\\s+)?(?:adres\\s+)?e-?mail',
  'potwierd[źz]\\s+logowanie',
  // RU
  '(?:волшебная|магическая|одноразовая)\\s+ссылка',
  'ссылка\\s+(?:для\\s+входа|подтверждения)',
  'подтверд(?:ить|ите)\\s+(?:ваш\\s+|свой\\s+)?(?:e-?mail|почту|электронную\\s+почту|вход)',
  'заверш(?:ить|ите)\\s+вход',
  // UK
  '(?:чарівне|магічне|одноразове)\\s+посилання',
  'посилання\\s+(?:для\\s+входу|підтвердження)',
  'підтверд(?:ити|іть|ьте)\\s+(?:вашу\\s+|свою\\s+)?(?:e-?mail|пошту|електронну\\s+пошту|вхід)',
  'заверш(?:ити|іть)\\s+вхід',
  // SV
  'magisk\\s+l[äa]nk',
  'inloggningsl[äa]nk',
  'verifieringsl[äa]nk',
  'bekr[äa]ftelsel[äa]nk',
  'eng[åa]ngsl[äa]nk',
  '(?:verifiera|bekr[äa]fta)\\s+(?:din\\s+)?(?:e-?post(?:adress)?|inloggning)',
  // TR
  's[iİ]h[iİ]rl[iİ]\\s+ba[ğg]lant[ıiI]',
  '(?:g[iİ]r[iİ][şs]|oturum\\s+a[çc]ma|do[ğg]rulama|tek\\s+kullan[ıiI]ml[ıiI]k)\\s+ba[ğg]lant[ıiI](?:s[ıiI])?',
  'e-?posta(?:n[ıiI]|\\s+adres[iİ]n[iİ])?\\s+(?:do[ğg]rula|onayla)',
  'g[iİ]r[iİ][şs][iİ]\\s+(?:onayla|do[ğg]rula|tamamla)',
  // ID
  'tautan\\s+(?:ajaib|masuk|login|verifikasi|konfirmasi|sekali\\s+pakai)',
  '(?:verifikasi|konfirmasi)\\s+(?:email|masuk|login)',
  // VI
  'li[êe]n\\s+k[ếe]t\\s+(?:ma\\s+thu[ậa]t|đ[ăa]ng\\s+nh[ậa]p|x[áa]c\\s+(?:minh|nh[ậa]n)|d[ùu]ng\\s+m[ộo]t\\s+l[ầa]n)',
  'x[áa]c\\s+(?:minh|nh[ậa]n)\\s+(?:email|đ[ăa]ng\\s+nh[ậa]p)',
  // AR
  'رابط\\s+(?:سحري|تسجيل\\s+الدخول|الدخول|التحقق|الت[أا]كيد|لمرة\\s+واحدة)',
  '(?:ت[أا]كيد|التحقق\\s+من)\\s+(?:بريدك|البريد\\s+ال[إا]لكتروني|تسجيل\\s+الدخول)',
  // HI
  '(?:मैजिक|लॉग\\s*इन|लॉगिन|साइन\\s*इन|सत्यापन|पुष्टि|एक-बार)\\s+लिंक',
  'ईमेल\\s+(?:सत्यापित\\s+करें|की\\s+पुष्टि\\s+करें)',
];

const STRONG_MAGIC_LINK_INTENT_UNSPACED: readonly string[] = [
  // TH
  'ลิงก์(?:วิเศษ|เข้าสู่ระบบ|ลงชื่อเข้าใช้|ยืนยัน|แบบใช้ครั้งเดียว)',
  'ยืนยัน(?:อีเมล|การเข้าสู่ระบบ)',
  // JA
  'マジックリンク',
  '(?:ログイン|認証|確認|ワンタイム)リンク',
  'メールアドレスを(?:確認|認証)',
  // KO
  '매직\\s*링크',
  '(?:로그인|인증|확인|일회용)\\s*링크',
  '이메일\\s*(?:인증|확인)',
  // ZH (CN & TW)
  '魔法链接',
  '魔法連結',
  '(?:登录|验证|确认|一次性)链接',
  '(?:登入|驗證|確認|一次性)連結',
  '验证(?:您的)?邮箱',
  '驗證(?:您的)?(?:電子郵件|信箱)',
];

const STRONG_MAGIC_LINK_INTENT_RE = buildWordPattern(
  STRONG_MAGIC_LINK_INTENT_SPACED,
  STRONG_MAGIC_LINK_INTENT_UNSPACED,
);

const MESSAGE_AUTH_INTENT_RE = buildWordPattern(
  [
    ...STRONG_MAGIC_LINK_INTENT_SPACED,
    // EN
    'sign\\s*[- ]?in',
    'log\\s*[- ]?in',
    'login',
    'one[-\\s]?click',
    'authenticate',
    'access\\s+your\\s+account',
    // ES
    'iniciar\\s+sesi[óo]n',
    // PT
    'entrar',
    'fazer\\s+login',
    'iniciar\\s+sess[ãa]o',
    // FR
    'se\\s+connecter',
    'connexion',
    // DE
    'anmelden',
    'einloggen',
    // IT
    'accedi',
    'accedere',
    // NL
    'inloggen',
    'aanmelden',
    // PL
    'zaloguj(?:\\s+si[ęe])?',
    'zalogowa[ćc]\\s+si[ęe]',
    // RU
    'войти',
    // UK
    '[ув]війти',
    // SV
    'logga\\s+in',
    // TR
    'g[iİ]r[iİ][şs]\\s+yap(?:[ıiI]n)?',
    'oturum\\s+a[çc](?:[ıiI]n)?',
    // ID
    'masuk',
    // VI
    'đ[ăa]ng\\s+nh[ậa]p',
    // AR
    '(?:ل)?تسجيل\\s+الدخول',
    // HI
    'लॉग\\s*इन',
    'लॉगिन',
    'साइन\\s*इन',
  ],
  [
    ...STRONG_MAGIC_LINK_INTENT_UNSPACED,
    // TH
    'เข้าสู่ระบบ',
    'ลงชื่อเข้าใช้',
    // JA
    'ログイン',
    'サインイン',
    // KO
    '로그인',
    // ZH
    '登录',
    '登入',
  ],
);

const NEGATIVE_TRANSACTIONAL_INTENT_RE = buildWordPattern(
  [
    // EN
    'secure\\s+message',
    'account\\s+inquiry',
    'replied\\s+to\\s+your\\s+(?:comment|post|thread)',
    'workflow\\s+run',
    'run\\s+failed',
    'statement(?:\\s+is)?\\s+ready',
    '(?:discharge\\s+)?documents?\\s+(?:are\\s+)?ready',
    'results?\\s+(?:are\\s+)?ready',
    'monthly\\s+(?:statement|bill|billing)',
    'invoice',
    'order\\s+confirmation',
    'has\\s+shipped',
    'shipping\\s+update',
    'delivery\\s+update',
    'track\\s+your\\s+(?:order|package|shipment)',
    'weekly\\s+digest',
    'daily\\s+digest',
    'newsletter',
    'you\\s+have\\s+a\\s+new\\s+(?:message|reply|comment|notification)',
    // PT (BR & PT)
    'extrato\\s+(?:mensal|est[áa]\\s+dispon[íi]vel|pronto)',
    'fatura\\s+(?:mensal|fechada|dispon[íi]vel|pronta)',
    'fatura',
    'confirma[çc][ãa]o\\s+(?:de|do)\\s+(?:pedido|encomenda)',
    '(?:pedido|encomenda)\\s+(?:foi\\s+)?enviad[oa]',
    'atualiza[çc][ãa]o\\s+de\\s+(?:envio|entrega)',
    'resumo\\s+(?:semanal|di[áa]rio)',
    'boletim\\s+informativo',
    'nova\\s+(?:mensagem|resposta|coment[áa]rio)',
    'respondeu\\s+ao\\s+seu\\s+coment[áa]rio',
    // ES
    'estado\\s+de\\s+cuenta\\s+(?:listo|disponible)',
    'extracto\\s+mensual',
    'factura',
    'confirmaci[óo]n\\s+de\\s+pedido',
    'tu\\s+pedido\\s+(?:ha\\s+sido\\s+)?enviado',
    'actualizaci[óo]n\\s+de\\s+(?:env[íi]o|entrega)',
    'resumen\\s+(?:semanal|diario)',
    'bolet[íi]n',
    'tienes\\s+un\\s+nuevo\\s+(?:mensaje|comentario)',
    'respondi[óo]\\s+a\\s+tu\\s+comentario',
    // FR
    'relev[ée]\\s+(?:mensuel|disponible|pr[êe]t)',
    'facture',
    'confirmation\\s+de\\s+commande',
    'commande\\s+(?:a\\s+[ée]t[ée]\\s+)?exp[ée]di[ée]e',
    'suivi\\s+de\\s+(?:livraison|colis)',
    'r[ée]sum[ée]\\s+(?:hebdomadaire|quotidien)',
    "lettre\\s+d['\u2019]information",
    'nouveau\\s+(?:message|commentaire)',
    'a\\s+r[ée]pondu\\s+[àa]\\s+votre\\s+commentaire',
    // DE
    'kontoauszug\\s+(?:ist\\s+)?(?:bereit|verf[üu]gbar)',
    'rechnung',
    'bestellbest[äa]tigung',
    'wurde\\s+versandt',
    'versandbest[äa]tigung',
    'lieferstatus',
    'sendungsverfolgung',
    '(?:w[öo]chentliche|t[äa]gliche)\\s+zusammenfassung',
    'neue\\s+(?:nachricht|antwort)',
    'hat\\s+auf\\s+deinen\\s+kommentar\\s+geantwortet',
    // IT
    'estratto\\s+conto\\s+(?:pronto|disponibile)',
    'fattura',
    "conferma\\s+(?:d['\u2019]|dell['\u2019])?ordine",
    '[èe]\\s+stato\\s+spedito',
    'aggiornamento\\s+spedizione',
    'riepilogo\\s+(?:settimanale|giornaliero)',
    'nuovo\\s+(?:messaggio|commento)',
    'ha\\s+risposto\\s+al\\s+tuo\\s+commento',
    // NL
    'afschrift\\s+(?:staat\\s+klaar|is\\s+beschikbaar)',
    'factuur',
    'orderbevestiging',
    'bestelbevestiging',
    'is\\s+verzonden',
    'bezorgupdate',
    'nieuwsbrief',
    '(?:wekelijks|dagelijks)\\s+overzicht',
    'nieuw\\s+(?:bericht|reactie)',
    'heeft\\s+gereageerd\\s+op\\s+je',
    // PL
    'wyci[ąa]g\\s+(?:jest\\s+)?gotowy',
    'faktura',
    'potwierdzenie\\s+zam[óo]wienia',
    'zosta[łl]o\\s+wys[łl]ane',
    'aktualizacja\\s+(?:wysy[łl]ki|dostawy)',
    '(?:tygodniowe|dzienne)\\s+podsumowanie',
    'biuletyn',
    'nowa\\s+(?:wiadomo[śs][ćc]|odpowied[źz])',
    'nowy\\s+komentarz',
    'odpowiedzia[łl]a?\\s+na\\s+tw[óo]j\\s+komentarz',
    // RU
    'выписка\\s+готова',
    'сч[её]т\\s+(?:готов|на\\s+оплату)',
    'подтверждение\\s+заказа',
    'заказ\\s+отправлен',
    'обновление\\s+доставки',
    '(?:еженедельный|ежедневный)\\s+дайджест',
    'рассылка',
    'новое\\s+сообщение',
    'новый\\s+(?:ответ|комментарий)',
    'ответил(?:а)?\\s+на\\s+ваш\\s+комментарий',
    // UK
    'виписка\\s+готова',
    'рахунок\\s+(?:готовий|на\\s+оплату)',
    'підтвердження\\s+замовлення',
    'замовлення\\s+відправлено',
    'оновлення\\s+доставки',
    '(?:щотижневий|щоденний)\\s+дайджест',
    'розсилка',
    'нове\\s+повідомлення',
    'новий\\s+коментар',
    'відпові(?:в|ла)\\s+на\\s+ваш\\s+коментар',
    // SV
    'kontoutdrag(?:et)?\\s+[äa]r\\s+klart',
    'faktura',
    'orderbekr[äa]ftelse',
    'har\\s+skickats',
    'leveransuppdatering',
    'nyhetsbrev',
    '(?:vecko|dags)sammanfattning',
    'nytt\\s+meddelande',
    'svarade\\s+p[åa]\\s+din\\s+kommentar',
    // TR
    '(?:ekstre|hesap\\s+[öo]zet[iİ])\\s+haz[ıiI]r',
    'fatura',
    's[iİ]par[iİ][şs]\\s+onay[ıiI]',
    'kargoya\\s+ver[iİ]ld[iİ]',
    'tesl[iİ]mat\\s+g[üu]ncellemes[iİ]',
    'b[üu]lten',
    '(?:haftal[ıiI]k|g[üu]nl[üu]k)\\s+[öo]zet',
    'yen[iİ]\\s+(?:mesaj|yan[ıiI]t|yorum)',
    'yorumunuza\\s+yan[ıiI]t\\s+verd[iİ]',
    // ID
    '(?:laporan|mutasi|tagihan)\\s+siap',
    'faktur',
    'konfirmasi\\s+pesanan',
    'pesanan\\s+(?:telah\\s+)?dikirim',
    'pembaruan\\s+pengiriman',
    'buletin',
    'ringkasan\\s+(?:mingguan|harian)',
    '(?:pesan|balasan|komentar)\\s+baru',
    'membalas\\s+komentar\\s+anda',
    // VI
    'sao\\s+k[êe]\\s+đ[ãa]\\s+s[ẵa]n\\s+s[àa]ng',
    'h[óo]a\\s+đ[ơo]n',
    'x[áa]c\\s+nh[ậa]n\\s+đ[ơo]n\\s+h[àa]ng',
    'đ[ơo]n\\s+h[àa]ng\\s+đ[ãa]\\s+đ[ưu][ợo]c\\s+g[ửu]i',
    'c[ậa]p\\s+nh[ậa]t\\s+giao\\s+h[àa]ng',
    'b[ảa]n\\s+tin',
    't[óo]m\\s+t[ắa]t\\s+(?:h[àa]ng\\s+tu[ầa]n|h[àa]ng\\s+ng[àa]y)',
    '(?:tin\\s+nh[ắa]n|ph[ảa]n\\s+h[ồo]i|b[ìi]nh\\s+lu[ậa]n)\\s+m[ớo]i',
    'đ[ãa]\\s+tr[ảa]\\s+l[ờo]i\\s+b[ìi]nh\\s+lu[ậa]n',
    // AR
    'كشف\\s+الحساب\\s+جاهز',
    'فاتورة',
    'ت[أا]كيد\\s+الطلب',
    'تم\\s+شحن\\s+(?:طلبك|الطلب)',
    'تحديث\\s+(?:الشحن|التوصيل)',
    'نشرة\\s+[إا]خبارية',
    'ملخص\\s+(?:[أا]سبوعي|يومي)',
    '(?:رسالة|تعليق|رد)\\s+جديد(?:ة)?',
    'رد\\s+على\\s+تعليقك',
    // HI
    'स्टेटमेंट\\s+तैयार\\s+है',
    'चालान',
    'बिल\\s+तैयार\\s+है',
    'ऑर्डर\\s+(?:पुष्टि|की\\s+पुष्टि|शिप\\s+हो\\s+गया)',
    'डिलीवरी\\s+अपडेट',
    'न्यूज़लेटर',
    '(?:साप्ताहिक|दैनिक)\\s+सारांश',
    'नया\\s+(?:संदेश|जवाब|टिप्पणी)',
  ],
  [
    // TH
    'ใบแจ้งยอดพร้อมแล้ว',
    'ใบแจ้งหนี้',
    'ยืนยันคำสั่งซื้อ',
    'จัดส่งแล้ว',
    'อัปเดตการจัดส่ง',
    'จดหมายข่าว',
    'สรุป(?:รายสัปดาห์|รายวัน)',
    '(?:ข้อความ|ความคิดเห็น|การตอบกลับ)ใหม่',
    // JA
    '(?:明細|請求書)が確定',
    '請求書',
    '注文確認',
    '発送(?:されました|通知)',
    '配送状況',
    'ニュースレター',
    '(?:週間|日次)ダイジェスト',
    '新しい(?:メッセージ|返信|コメント)',
    // KO
    '명세서가\\s*준비',
    '청구서',
    '주문\\s*확인',
    '배송(?:이\\s*시작|됨|업데이트)',
    '뉴스레터',
    '(?:주간|일간)\\s*요약',
    '새\\s*(?:메시지|댓글|답글)',
    // ZH (CN & TW)
    '(?:账单|帳單|对账单|對帳單)已(?:生成|就绪|就緒)',
    '发票',
    '發票',
    '订单确认',
    '訂單確認',
    '已发货',
    '已出貨',
    '物流更新',
    '配送更新',
    '每周精选',
    '每週精選',
    '每日摘要',
    '电子报',
    '電子報',
    '新(?:消息|訊息|回复|回覆|评论|評論)',
  ],
);

const BARE_URL_RE = /https:\/\/[^\s<>"')\]}]+/gi;

function stripBareUrls(value: string): string {
  return value.replace(BARE_URL_RE, ' ').replace(/\s+/g, ' ').trim();
}

function hasMessageAuthIntent(context: string): boolean {
  if (context.length === 0) return true;
  const prose = stripBareUrls(context);
  if (prose.length === 0) return true;
  if (STRONG_MAGIC_LINK_INTENT_RE.test(prose)) return true;
  if (NEGATIVE_TRANSACTIONAL_INTENT_RE.test(prose)) return false;
  return MESSAGE_AUTH_INTENT_RE.test(prose);
}

// Require explicit auth confirmation text (never bare "Continue").
const CONFIRM_LABEL_RE = new RegExp(
  `^(?:${[
    // EN
    'sign\\s*in',
    'log\\s*in',
    'continue\\s+(?:to\\s+(?:sign\\s*in|log\\s*in)|sign\\s*in|log\\s*in)',
    'verify(?:\\s+(?:email|account|sign[- ]?in|log[- ]?in))?',
    'confirm(?:\\s+(?:sign[- ]?in|log[- ]?in|email|login))?',
    'complete\\s+(?:sign[- ]?in|log[- ]?in)',
    "yes,?\\s*(?:sign\\s*in|it['\u2019]?s\\s+me)",
    // ES
    'iniciar\\s+sesi[óo]n',
    'confirmar(?:\\s+(?:inicio\\s+de\\s+sesi[óo]n|acceso|correo))?',
    'verificar(?:\\s+(?:correo|cuenta))?',
    's[íi],?\\s*(?:iniciar\\s+sesi[óo]n|soy\\s+yo)',
    // PT (BR & PT)
    'entrar',
    'fazer\\s+login',
    'iniciar\\s+sess[ãa]o',
    'confirmar(?:\\s+(?:login|acesso|in[íi]cio\\s+de\\s+sess[ãa]o|e-?mail))?',
    'verificar(?:\\s+e-?mail)?',
    'sim,?\\s*(?:entrar|sou\\s+eu)',
    // FR
    'se\\s+connecter',
    'connexion',
    'confirmer(?:\\s+(?:la\\s+connexion|mon\\s+e-?mail))?',
    'v[ée]rifier(?:\\s+(?:mon\\s+)?e-?mail)?',
    "oui,?\\s*(?:se\\s+connecter|c['\u2019]est\\s+moi)",
    // DE
    'anmelden',
    'einloggen',
    'anmeldung\\s+best[äa]tigen',
    'best[äa]tigen',
    'e-?mail\\s+best[äa]tigen',
    'ja,?\\s*(?:anmelden|das\\s+bin\\s+ich)',
    // IT
    'accedi',
    'accedere',
    'conferma\\s+(?:accesso|email)',
    'verifica\\s+email',
    's[ìi],?\\s*(?:accedi|sono\\s+io)',
    // NL
    'inloggen',
    'aanmelden',
    'bevestigen',
    'inloggen\\s+bevestigen',
    'ja,?\\s*(?:inloggen|dat\\s+ben\\s+ik)',
    // PL
    'zaloguj(?:\\s+si[ęe])?',
    'potwierd[źz]\\s+(?:logowanie|e-?mail)',
    'zweryfikuj\\s+e-?mail',
    'tak,?\\s*(?:zaloguj|to\\s+ja)',
    // RU
    'войти',
    'подтвердить\\s+(?:вход|почту|e-?mail)',
    'да,?\\s*(?:войти|это\\s+я)',
    // UK
    '[ув]війти',
    'підтвердити\\s+(?:вхід|пошту|e-?mail)',
    'так,?\\s*(?:увійти|це\\s+я)',
    // SV
    'logga\\s+in',
    'bekr[äa]fta\\s+(?:inloggning|e-?post)',
    'verifiera\\s+e-?post',
    'ja,?\\s*(?:logga\\s+in|det\\s+[äa]r\\s+jag)',
    // TR
    'g[iİ]r[iİ][şs]\\s+yap',
    'oturum\\s+a[çc]',
    'g[iİ]r[iİ][şs][iİ]\\s+(?:onayla|do[ğg]rula)',
    'e-?postay[ıiI]\\s+do[ğg]rula',
    'evet,?\\s*(?:g[iİ]r[iİ][şs]\\s+yap|ben[iİ]m)',
    // ID
    'masuk',
    'konfirmasi\\s+(?:masuk|login|email)',
    'verifikasi\\s+email',
    'ya,?\\s*(?:masuk|ini\\s+saya)',
    // VI
    'đ[ăa]ng\\s+nh[ậa]p',
    'x[áa]c\\s+(?:nh[ậa]n|minh)\\s+(?:đ[ăa]ng\\s+nh[ậa]p|email)',
    'đ[úu]ng,?\\s*(?:đ[ăa]ng\\s+nh[ậa]p|l[àa]\\s+t[ôo]i)',
    // AR
    'تسجيل\\s+الدخول',
    'ت[أا]كيد\\s+(?:تسجيل\\s+الدخول|الدخول|البريد\\s+ال[إا]لكتروني)',
    'التحقق\\s+من\\s+البريد\\s+ال[إا]لكتروني',
    'نعم،?\\s*هذا\\s+[أا]نا',
    // HI
    'लॉग\\s*इन(?:\\s+करें)?',
    'लॉगिन(?:\\s+करें)?',
    'साइन\\s*इन(?:\\s+करें)?',
    'लॉग\\s*इन\\s+की\\s+पुष्टि\\s+करें',
    'ईमेल\\s+सत्यापित\\s+करें',
    // TH
    'เข้าสู่ระบบ',
    'ลงชื่อเข้าใช้',
    'ยืนยัน(?:การเข้าสู่ระบบ|อีเมล)',
    // JA
    'ログイン',
    'サインイン',
    'ログインを確認',
    'メールアドレスを確認',
    // KO
    '로그인',
    '로그인\\s*확인',
    '이메일\\s*인증',
    // ZH (CN & TW)
    '登录',
    '登入',
    '确认登录',
    '確認登入',
    '验证邮箱',
    '驗證電子郵件',
  ].join('|')})$`,
  'iu',
);

// Generic labels that make confirmation pages ambiguous (never collide with CONFIRM_LABEL_RE).
const AMBIGUOUS_CONFIRM_LABEL_RE = new RegExp(
  `^(?:${[
    // EN
    'continue',
    'next',
    'proceed',
    'submit',
    'accept',
    'agree',
    'allow',
    'approve',
    'confirm',
    // PT (BR & PT)
    'continuar',
    'pr[óo]ximo',
    'seguinte',
    'avan[çc]ar',
    'prosseguir',
    'enviar',
    'submeter',
    'aceitar',
    'concordar',
    'permitir',
    'aprovar',
    // ES
    'siguiente',
    'proseguir',
    'aceptar',
    'de\\s+acuerdo',
    'aprobar',
    // FR
    'continuer',
    'suivant',
    'poursuivre',
    'envoyer',
    'soumettre',
    'valider',
    'accepter',
    'autoriser',
    'approuver',
    // DE
    'weiter',
    'fortfahren',
    'n[äa]chste[rs]?',
    'absenden',
    'senden',
    'akzeptieren',
    'zustimmen',
    'zulassen',
    'erlauben',
    'genehmigen',
    // IT
    'continua',
    'avanti',
    'prosegui',
    'invia',
    'accetta',
    'accetto',
    'consenti',
    'approva',
    // NL
    'doorgaan',
    'verder',
    'volgende',
    'verzenden',
    'indienen',
    'accepteren',
    'akkoord',
    'toestaan',
    'goedkeuren',
    // PL
    'kontynuuj',
    'dalej',
    'nast[ęe]pny',
    'wy[śs]lij',
    'prze[śs]lij',
    'akceptuj',
    'zaakceptuj',
    'zgadzam\\s+si[ęe]',
    'zezw[óo]l',
    'zatwierd[źz]',
    // RU
    'продолжить',
    'далее',
    'дальше',
    'отправить',
    'принять',
    'согласиться',
    'разрешить',
    'одобрить',
    // UK
    'продовжити',
    'далі',
    'надіслати',
    'відправити',
    'прийняти',
    'погодитися',
    'дозволити',
    'схвалити',
    // SV
    'forts[äa]tt',
    'n[äa]sta',
    'skicka',
    'acceptera',
    'godk[äa]nn',
    'till[åa]t',
    // TR
    'devam(?:\\s+et)?',
    '[iİ]ler[iİ]',
    'g[öo]nder',
    'kabul\\s+et',
    'onayla',
    '[iİ]z[iİ]n\\s+ver',
    // ID
    'lanjut(?:kan)?',
    'berikutnya',
    'kirim',
    'terima',
    'setuju',
    'izinkan',
    'setujui',
    // VI
    'ti[ếe]p\\s+t[ụu]c',
    'ti[ếe]p(?:\\s+theo)?',
    'g[ửu]i',
    'ch[ấa]p\\s+nh[ậa]n',
    'đ[ồo]ng\\s+[ýy]',
    'cho\\s+ph[ée]p',
    'ph[êe]\\s+duy[ệe]t',
    // AR
    'متابعة',
    'استمرار',
    'التالي',
    '[إا]رسال',
    'قبول',
    'موافق',
    '[أا]وافق',
    'سماح',
    'السماح',
    'الموافقة',
    // HI
    'जारी\\s+रखें',
    'आगे(?:\\s+बढ़ें)?',
    'अगला',
    'सबमिट(?:\\s+करें)?',
    'भेजें',
    'स्वीकार\\s+करें',
    'सहमत',
    'अनुमति\\s+दें',
    'मं(?:ज़|ज)ूर\\s+करें',
    // TH
    'ดำเนินการต่อ',
    'ถัดไป',
    'ส่ง',
    'ยอมรับ',
    'ตกลง',
    'อนุญาต',
    'อนุมัติ',
    // JA
    '続行',
    '次へ',
    '進む',
    '送信',
    '同意する',
    '承諾',
    '許可',
    '承認',
    // KO
    '계속',
    '다음',
    '진행',
    '제출',
    '동의',
    '수락',
    '허용',
    '승인',
    // ZH (CN & TW)
    '继续',
    '繼續',
    '下一步',
    '提交',
    '接受',
    '同意',
    '允许',
    '允許',
    '批准',
  ].join('|')})$`,
  'iu',
);

const NON_BLOCKING_INPUT_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'image',
  'reset',
]);

const MAX_RAW_HTML_CHARS = 262_144;
const MAX_HTML_SCAN_CHARS = 65_536;
const MAX_MAGIC_LINK_LEN = 4096;

export interface MagicAnchorCandidate {
  href: string;
  text: string;
  around?: string;
}

export function isSafeMagicLink(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_MAGIC_LINK_LEN
  ) {
    return false;
  }
  // Reject control chars before WHATWG URL silently strips them.
  if (hasAsciiControlChar(value)) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (
    url.protocol !== 'https:' ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.hostname.length === 0
  ) {
    return false;
  }
  // Never accept loopback, localhost, RFC1918, ULA, or link-local hosts.
  if (isLocalOrIpHost(url.hostname) || url.hostname === '0.0.0.0') {
    return false;
  }
  return true;
}

export function magicLinkHost(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return '';
  }
}

function stripTagsWithAlt(value: string): string {
  // Preserve <img alt> labels before stripping tags.
  const withImgAlt = value.replace(
    /<img\b[^>]*\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))[^>]*>/gi,
    (
      _m,
      dq: string | undefined,
      sq: string | undefined,
      uq: string | undefined,
    ) => ` ${dq ?? sq ?? uq ?? ''} `,
  );
  return decodeHtmlEntities(
    withImgAlt
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    'basic',
  );
}

function cleanTrailingPunctuation(url: string): string {
  return url.replace(/[.,;!?)\]}>]+$/, '');
}

function isOpenRedirect(parsed: URL): boolean {
  if (!OPEN_REDIRECT_PATH_RE.test(parsed.pathname)) return false;
  for (const param of OPEN_REDIRECT_PARAMS) {
    const val = parsed.searchParams.get(param);
    if (!val || !/^https?:\/\//i.test(val.trim())) continue;
    try {
      const target = new URL(val.trim());
      if (target.hostname.toLowerCase() !== parsed.hostname.toLowerCase()) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isNoiseUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (NOISE_HOST_PREFIXES.some((prefix) => host.startsWith(prefix))) {
    return true;
  }
  if (
    NOISE_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    )
  ) {
    return true;
  }
  if (NOISE_PATH.test(parsed.pathname)) return true;
  if (DESTRUCTIVE_URL_PATH.test(`${parsed.pathname}${parsed.search}`)) {
    return true;
  }
  if (/%2f/i.test(parsed.pathname)) {
    try {
      const decodedPath = decodeURIComponent(parsed.pathname);
      if (
        NOISE_PATH.test(decodedPath) ||
        DESTRUCTIVE_URL_PATH.test(decodedPath)
      ) {
        return true;
      }
    } catch {
      // Malformed percent-encoding; skip decoded path checks.
    }
  }
  if (isOpenRedirect(parsed)) return true;
  return false;
}

const PASCAL_OR_CAMEL_WORD_RE = /^[a-z]*(?:[A-Z][a-z]{2,})*$/;
const STATIC_DOC_EXT_RE = /\.(?:html?|aspx?|php|jsp|cfm)$/i;
const ENCODED_URL_CHARS_RE = /%(?:2f|3f|3d)/i;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRIVIAL_REPEAT_RE = /^(.{1,3})\1{3,}$/;
const UNIFORM_ALPHA_TOKEN_RE = /^(?:[a-z]{18,}|[A-Z]{18,})$/;
const VOWEL_RE = /[aeiou]/gi;

export function shannonEntropy(value: string): number {
  if (value.length === 0) return 0;
  const counts = new Map<string, number>();
  let total = 0;
  for (const ch of value) {
    total += 1;
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / total;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function vowelRatio(value: string): number {
  if (value.length === 0) return 0;
  const matches = value.match(VOWEL_RE);
  return (matches ? matches.length : 0) / value.length;
}

function countCaseTransitions(value: string): number {
  let transitions = 0;
  let prevCase: 'lower' | 'upper' | null = null;
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    const isLower = code >= 97 && code <= 122;
    const isUpper = code >= 65 && code <= 90;
    if (!isLower && !isUpper) {
      prevCase = null;
      continue;
    }
    const currCase = isLower ? 'lower' : 'upper';
    if (prevCase !== null && prevCase !== currCase) {
      transitions += 1;
    }
    prevCase = currCase;
  }
  return transitions;
}

function looksLikeOpaqueToken(raw: string, minLen: number): boolean {
  const value = raw.trim();
  if (value.length < minLen) return false;
  if (STATIC_DOC_EXT_RE.test(value) && !ENCODED_URL_CHARS_RE.test(value)) {
    return false;
  }
  if (TRIVIAL_REPEAT_RE.test(value)) return false;
  const entropy = shannonEntropy(value);
  if (entropy < 1.8) return false;
  if (value.length >= 12 && ENCODED_URL_CHARS_RE.test(value)) return true;
  if (UUID_RE.test(value)) return true;
  const minSinglePart = Math.min(minLen, 8);
  let mixedMultiParts = 0;
  for (const part of value.split('-')) {
    if (part.length === 0) continue;
    if (/[a-z]/i.test(part) && /\d/.test(part)) {
      if (part.length >= minSinglePart) return true;
      if (part.length >= 4) mixedMultiParts += 1;
    }
  }
  if (mixedMultiParts >= 2) return true;
  if (/^\d{16,}$/.test(value)) return entropy >= 2.2;
  if (
    value.length >= 16 &&
    !PASCAL_OR_CAMEL_WORD_RE.test(value) &&
    countCaseTransitions(value) >= 4
  ) {
    return entropy >= 2.6;
  }
  if (value.length >= 12 && /(?:~~|==)$/.test(value)) return entropy >= 2.2;
  if (
    UNIFORM_ALPHA_TOKEN_RE.test(value) &&
    entropy >= 3.5 &&
    vowelRatio(value) < 0.22
  ) {
    return true;
  }
  return false;
}

function hasOpaqueUrlPayload(parsed: URL): boolean {
  for (const [key, value] of parsed.searchParams) {
    const lower = key.toLowerCase();
    if (
      !lower.startsWith('utm_') &&
      !NON_TOKEN_QUERY_PARAMS.has(lower) &&
      looksLikeOpaqueToken(value, 6)
    ) {
      return true;
    }
  }
  for (const segment of parsed.pathname.split('/')) {
    if (segment.length > 0 && looksLikeOpaqueToken(segment, 10)) {
      return true;
    }
  }
  if (parsed.hash.length > 1) {
    const fragment = parsed.hash.slice(1);
    if (looksLikeOpaqueToken(fragment, 12)) return true;
    if (fragment.includes('=')) {
      const qIndex = fragment.indexOf('?');
      const params = new URLSearchParams(
        qIndex >= 0 ? fragment.slice(qIndex + 1) : fragment,
      );
      for (const [key, value] of params) {
        const lower = key.toLowerCase();
        if (
          !lower.startsWith('utm_') &&
          !NON_TOKEN_QUERY_PARAMS.has(lower) &&
          looksLikeOpaqueToken(value, 6)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasAuthTokenQueryParam(parsed: URL): boolean {
  for (const [key, value] of parsed.searchParams) {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || NON_TOKEN_QUERY_PARAMS.has(lower)) {
      continue;
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) continue;
    if (looksLikeOpaqueToken(trimmed, 6)) return true;
    if (
      AUTH_QUERY_KEY.test(key) &&
      trimmed.length >= 6 &&
      !NON_TOKEN_QUERY_VALUES.test(trimmed) &&
      !/^https?:\/\//i.test(trimmed)
    ) {
      return true;
    }
  }
  return false;
}

function hasAuthUrlPathOrQuery(parsed: URL): boolean {
  for (const segment of parsed.pathname.split('/')) {
    if (segment.length === 0) continue;
    if (
      segment.includes(':') ||
      segment.includes('=') ||
      /%2f/i.test(segment)
    ) {
      continue;
    }
    if (AUTH_PATH_TOKEN.test(segment) || AUTH_PATH_PHRASE.test(segment)) {
      return true;
    }
    for (const token of segment.split(/[-_.]/)) {
      if (token.length > 0 && AUTH_PATH_TOKEN.test(token)) return true;
    }
  }
  if (hasAuthTokenQueryParam(parsed)) {
    for (const [key] of parsed.searchParams) {
      if (AUTH_QUERY_KEY.test(key)) return true;
    }
  }
  return false;
}

function scoreAuthCandidate(
  rawUrl: string,
  anchorText: string,
  aroundText: string,
  allowUrlOnly = true,
): number {
  if (!isSafeMagicLink(rawUrl)) return 0;
  const parsed = new URL(rawUrl);
  if (isNoiseUrl(parsed)) return 0;

  if (
    anchorText.length > 0 &&
    (DESTRUCTIVE_TEXT.test(anchorText) || NON_AUTH_CTA_TEXT.test(anchorText))
  ) {
    return 0;
  }
  if (
    anchorText.length === 0 &&
    BARE_URL_SECURITY_ALERT_RE.test(aroundText) &&
    !STRONG_MAGIC_LINK_INTENT_RE.test(aroundText)
  ) {
    return 0;
  }

  let hasAuthUrl = false;
  if (hasAuthUrlPathOrQuery(parsed)) {
    if (hasOpaqueUrlPayload(parsed) || hasAuthTokenQueryParam(parsed)) {
      hasAuthUrl = true;
    }
  }
  const hasAnchorText = AUTH_TEXT.test(anchorText);
  const hasAroundIntent =
    AUTH_TEXT.test(aroundText) &&
    (STRONG_MAGIC_LINK_INTENT_RE.test(aroundText) ||
      !NEGATIVE_TRANSACTIONAL_INTENT_RE.test(aroundText));
  if (hasAuthUrl && hasAnchorText) return 4;
  if (hasAuthUrl && (allowUrlOnly || hasAroundIntent)) return 3;
  if (hasAnchorText && hasOpaqueUrlPayload(parsed)) return 2;
  if (AUTH_TEXT.test(aroundText)) return 1;
  return 0;
}

interface ParsedHtmlAnchor {
  href: string;
  text: string;
  around: string;
}

function findTagCloseQuoteAware(html: string, start: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

// Linear-time O(N) anchor scanner avoids ReDoS on unclosed <a> tags.
function scanHtmlAnchors(rawHtml: string): ParsedHtmlAnchor[] {
  const cleaned = stripHtmlNoise(rawHtml, MAX_RAW_HTML_CHARS);
  const html = cleaned.slice(0, MAX_HTML_SCAN_CHARS);
  const lower = html.toLowerCase();
  const results: ParsedHtmlAnchor[] = [];
  let cursor = 0;

  while (cursor < html.length) {
    const open = lower.indexOf('<a', cursor);
    if (open === -1) break;
    const afterTag = lower[open + 2] ?? '';
    if (
      afterTag !== ' ' &&
      afterTag !== '\t' &&
      afterTag !== '\n' &&
      afterTag !== '\r' &&
      afterTag !== '>'
    ) {
      cursor = open + 2;
      continue;
    }
    const tagEnd = findTagCloseQuoteAware(html, open + 2);
    if (tagEnd === -1) break;
    const close = lower.indexOf('</a>', tagEnd + 1);
    const bodyEnd = close === -1 ? Math.min(html.length, tagEnd + 512) : close;
    const nextCursor = close === -1 ? tagEnd + 1 : close + 4;

    const attrs = html.slice(open + 2, tagEnd);
    const hrefMatch =
      /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+))/i.exec(attrs);
    const rawHref = (
      hrefMatch?.[1] ??
      hrefMatch?.[2] ??
      hrefMatch?.[3] ??
      ''
    ).trim();
    if (/^https:\/\//i.test(rawHref)) {
      const href = decodeHtmlEntities(rawHref, 'basic');
      const text = stripTagsWithAlt(html.slice(tagEnd + 1, bodyEnd));
      const around = stripTagsWithAlt(
        html.slice(
          Math.max(0, open - 100),
          Math.min(html.length, nextCursor + 100),
        ),
      );
      results.push({ href, text, around });
    }
    cursor = nextCursor;
  }

  return results;
}

export function extractMagicLink(text: string, html = ''): string | null {
  let bestHref: string | null = null;
  let bestScore = 0;

  const visibleHtml =
    html.length > 0
      ? stripTagsWithAlt(stripHtmlNoise(html, MAX_RAW_HTML_CHARS))
      : '';
  const messageContext = `${text}\n${visibleHtml}`.trim();
  const hasMessageIntent = hasMessageAuthIntent(messageContext);

  if (html.length > 0) {
    for (const anchor of scanHtmlAnchors(html)) {
      const score = scoreAuthCandidate(
        anchor.href,
        anchor.text,
        anchor.around,
        hasMessageIntent,
      );
      if (score >= 2 && score > bestScore) {
        bestScore = score;
        bestHref = anchor.href;
        if (bestScore === 4) return bestHref;
      }
    }
  }

  const boundedText = text.slice(0, MAX_HTML_SCAN_CHARS);
  for (const match of boundedText.matchAll(BARE_URL_RE)) {
    const candidate = cleanTrailingPunctuation(match[0]);
    const idx = match.index;
    const beforeUrl = boundedText.slice(Math.max(0, idx - 100), idx);
    const afterUrl = boundedText.slice(
      idx + match[0].length,
      idx + match[0].length + 100,
    );
    const around = `${beforeUrl} ${afterUrl}`.replace(/\s+/g, ' ').trim();
    const score = scoreAuthCandidate(candidate, '', around, hasMessageIntent);
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestHref = candidate;
      if (bestScore >= 3) return bestHref;
    }
  }

  return bestHref;
}

export function extractMagicLinkFromAnchors(
  anchors: readonly MagicAnchorCandidate[],
  fallbackText = '',
  options: { fromDom?: boolean } = {},
): string | null {
  let bestHref: string | null = null;
  let bestScore = 0;
  const trimmedFallback = fallbackText.trim();
  const hasMessageIntent = hasMessageAuthIntent(trimmedFallback);
  for (const anchor of anchors) {
    const trimmed = anchor.href.trim();
    const href = options.fromDom
      ? trimmed
      : decodeHtmlEntities(trimmed, 'basic');
    const score = scoreAuthCandidate(
      href,
      anchor.text,
      anchor.around ?? '',
      hasMessageIntent,
    );
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestHref = href;
      if (bestScore === 4) return bestHref;
    }
  }
  if (bestHref && bestScore >= 3) return bestHref;
  if (fallbackText.length > 0) {
    const fromText = extractMagicLink(fallbackText);
    if (fromText) {
      // Only prefer fallbackText when it beats our best anchor score.
      const textScore = scoreAuthCandidate(fromText, '', '', hasMessageIntent);
      if (textScore > bestScore) return fromText;
    }
  }
  return bestHref;
}

function anchorTextFromDom(anchor: Element): string {
  const direct = (anchor.textContent || '').replace(/\s+/g, ' ').trim();
  if (direct.length > 0) return direct;
  const imgAlts: string[] = [];
  for (const img of anchor.querySelectorAll('img[alt]')) {
    const alt = (img.getAttribute('alt') ?? '').replace(/\s+/g, ' ').trim();
    if (alt.length > 0) imgAlts.push(alt);
  }
  if (imgAlts.length > 0) return imgAlts.join(' ');
  return (
    anchor.getAttribute('aria-label') ??
    anchor.getAttribute('title') ??
    ''
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function collectAnchorsAndTextFromNode(
  root: ParentNode,
  out: MagicAnchorCandidate[],
  textChunks: string[],
  depth = 0,
): void {
  if (depth > 2) return;
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = (anchor.getAttribute('href') ?? '').trim();
    if (!/^https:\/\//i.test(href)) continue;
    const text = anchorTextFromDom(anchor);
    const around = (anchor.parentElement?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
    out.push({ href, text, around });
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      const shadowText = (el.shadowRoot.textContent || '').trim();
      if (shadowText.length > 0) textChunks.push(shadowText);
      collectAnchorsAndTextFromNode(el.shadowRoot, out, textChunks, depth + 1);
    }
    if (el.tagName === 'IFRAME') {
      try {
        const frameDoc = (el as HTMLIFrameElement).contentDocument;
        if (frameDoc) {
          const docNode = frameDoc as {
            body?: { textContent?: string | null } | null;
            documentElement?: { textContent?: string | null } | null;
          };
          const frameText = (
            docNode.body?.textContent ??
            docNode.documentElement?.textContent ??
            ''
          ).trim();
          if (frameText.length > 0) textChunks.push(frameText);
          collectAnchorsAndTextFromNode(frameDoc, out, textChunks, depth + 1);
        }
      } catch {
        // Cross-origin iframes throw SecurityError on contentDocument access.
      }
    }
  }
}

export function extractMagicLinkFromRoot(
  root: ParentNode,
  fallbackText = '',
): string | null {
  const anchors: MagicAnchorCandidate[] = [];
  const nestedText: string[] = [];
  collectAnchorsAndTextFromNode(root, anchors, nestedText);
  const rootText =
    fallbackText.length > 0
      ? fallbackText
      : ((root as { textContent?: string | null }).textContent ?? '');
  const combinedFallback = [rootText, ...nestedText]
    .filter((chunk) => chunk.length > 0)
    .join('\n');
  return extractMagicLinkFromAnchors(anchors, combinedFallback, {
    fromDom: true,
  });
}

function controlLabel(element: HTMLElement): string {
  const value = (element as { value?: unknown }).value;
  const raw =
    (typeof element.innerText === 'string' && element.innerText.trim()) ||
    element.textContent ||
    (typeof value === 'string' ? value : '') ||
    (element.getAttribute('aria-label') ?? '');
  return raw.replace(/\s+/g, ' ').trim();
}

function isBlockingInput(element: HTMLElement): boolean {
  if (isElementDisabled(element) || !isVisible(element)) return false;
  const rawTag = (element as { tagName?: unknown }).tagName;
  const tag = typeof rawTag === 'string' ? rawTag.toUpperCase() : '';
  if (tag === 'SELECT' || tag === 'TEXTAREA') return true;
  const ce = (element.getAttribute('contenteditable') ?? '').toLowerCase();
  if (
    ce === 'true' ||
    ce === 'plaintext-only' ||
    (typeof element.hasAttribute === 'function' &&
      element.hasAttribute('contenteditable') &&
      ce !== 'false')
  ) {
    return true;
  }
  if (tag !== '' && tag !== 'INPUT') return false;
  const typeProp = (element as { type?: unknown }).type;
  const rawType = (
    typeof typeProp === 'string'
      ? typeProp
      : (element.getAttribute('type') ?? '')
  ).toLowerCase();
  return !NON_BLOCKING_INPUT_TYPES.has(rawType);
}

function inspectConfirmTree(
  root: ParentNode,
  out: HTMLElement[],
  state: { ambiguousCount: number },
): { blocked: boolean } {
  for (const input of root.querySelectorAll(
    'input, textarea, select, [contenteditable]',
  )) {
    if (
      typeof HTMLElement !== 'undefined' &&
      input instanceof HTMLElement &&
      isBlockingInput(input)
    ) {
      return { blocked: true };
    }
  }
  const selector = 'button, input[type="submit"], a[role="button"]';
  for (const candidate of root.querySelectorAll(selector)) {
    if (
      typeof HTMLElement !== 'undefined' &&
      candidate instanceof HTMLElement
    ) {
      if (!isVisible(candidate) || isElementDisabled(candidate)) {
        continue;
      }
      const label = controlLabel(candidate);
      if (label.length === 0) continue;
      if (CONFIRM_LABEL_RE.test(label)) {
        out.push(candidate);
      } else if (AMBIGUOUS_CONFIRM_LABEL_RE.test(label)) {
        state.ambiguousCount += 1;
      }
    }
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      if (inspectConfirmTree(el.shadowRoot, out, state).blocked) {
        return { blocked: true };
      }
    }
  }
  return { blocked: false };
}

export function findMagicConfirmButton(doc: Document): HTMLElement | null {
  if (typeof HTMLInputElement !== 'undefined' && hasOtpField(doc)) {
    return null;
  }
  const matches: HTMLElement[] = [];
  const state = { ambiguousCount: 0 };
  if (inspectConfirmTree(doc, matches, state).blocked) {
    return null;
  }
  if (matches.length !== 1 || state.ambiguousCount > 0) {
    return null;
  }
  return matches[0] ?? null;
}

export function submitMagicLinkPage(doc: Document): {
  clicked: boolean;
  label: string;
} {
  const button = findMagicConfirmButton(doc);
  if (!button) return { clicked: false, label: '' };
  const label = controlLabel(button);
  button.click();
  return { clicked: true, label };
}

const MAGIC_WAIT_SENT_RE = buildWordPattern(
  [
    // EN
    "(?:we(?:'ve|\\s+have)?|just)\\s+(?:sent|emailed)\\s+(?:you\\s+)?(?:an?\\s+email\\s+with\\s+)?(?:a|the)\\s+(?:[^\\s.!?\n]+\\s+){0,3}link",
    '(?:sign[-\\s]?in|log[-\\s]?in|login|magic|verification|confirmation|temporary|one[-\\s]?time)\\s+link\\s+(?:was\\s+|has\\s+been\\s+)?sent',
    'sent\\s+(?:you\\s+)?a\\s+(?:[^\\s.!?\n]+\\s+){0,3}link\\s+to',
    // PT (BR & PT)
    'envi[áa]mos\\s+(?:um\\s+|uma\\s+|o\\s+)?(?:[^\\s.!?\n]+\\s+){0,3}(?:link|liga[çc][ãa]o)',
    '(?:link|liga[çc][ãa]o)\\s+(?:m[áa]gic[oa]|de\\s+(?:acesso|login|in[íi]cio\\s+de\\s+sess[ãa]o|verifica[çc][ãa]o))\\s+(?:foi\\s+)?enviad[oa]',
    // ES
    '(?:hemos\\s+enviado|te\\s+enviamos|enviamos)\\s+(?:un\\s+|el\\s+)?(?:[^\\s.!?\n]+\\s+){0,3}(?:enlace|v[íi]nculo|link)',
    '(?:enlace|v[íi]nculo)\\s+(?:m[áa]gico|de\\s+(?:inicio\\s+de\\s+sesi[óo]n|acceso|verificaci[óo]n))\\s+(?:ha\\s+sido\\s+|fue\\s+)?enviado',
    // FR
    '(?:nous\\s+avons\\s+|on\\s+a\\s+)?envoy[ée]\\s+(?:un\\s+|le\\s+)?(?:[^\\s.!?\n]+\\s+){0,3}lien',
    'lien\\s+(?:magique|de\\s+(?:connexion|v[ée]rification))\\s+(?:a\\s+[ée]t[ée]\\s+)?envoy[ée]',
    // DE
    `(?:wir\\s+haben\\s+(?:ihnen\\s+|dir\\s+)?)?(?:einen\\s+)?(?:anmeldelink|best[äa]tigungslink|magischen\\s+link|link\\s+zur\\s+anmeldung)${WB_END}[^.!?\n]{0,40}(?:gesendet|geschickt)`,
    '(?:anmeldelink|best[äa]tigungslink|magischer\\s+link)\\s+(?:wurde\\s+)?(?:gesendet|verschickt)',
    // IT
    'abbiamo\\s+inviato\\s+(?:un\\s+|il\\s+)?(?:[^\\s.!?\n]+\\s+){0,3}link',
    'link\\s+(?:magico|di\\s+(?:accesso|verifica))\\s+(?:[èe]\\s+stato\\s+)?inviato',
    // NL
    `(?:we\\s+hebben\\s+(?:je\\s+|u\\s+)?)?(?:een\\s+)?(?:inloglink|magische\\s+link|verificatielink|link)${WB_END}[^.!?\n]{0,40}(?:gestuurd|verzonden)`,
    '(?:inloglink|magische\\s+link|verificatielink)\\s+(?:is\\s+)?(?:verstuurd|verzonden)',
    // PL
    '(?:wys[łl]ali[śs]my|przes[łl]ali[śs]my)\\s+(?:[^\\s.!?\n]+\\s+){0,3}link',
    'link\\s+(?:do\\s+logowania|logowania|magiczny|weryfikacyjny)\\s+(?:zosta[łl]\\s+)?wys[łl]any',
    // RU
    '(?:мы\\s+)?отправили\\s+(?:вам\\s+)?(?:[^\\s.!?\n]+\\s+){0,3}ссылку',
    'ссылка\\s+(?:для\\s+входа|подтверждения)\\s+(?:была\\s+)?отправлена',
    '(?:волшебная|магическая)\\s+ссылка\\s+(?:была\\s+)?отправлена',
    // UK
    '(?:ми\\s+)?надіслали\\s+(?:вам\\s+)?(?:[^\\s.!?\n]+\\s+){0,3}посилання',
    'посилання\\s+(?:для\\s+входу|підтвердження)\\s+(?:було\\s+)?надіслано',
    '(?:чарівне|магічне)\\s+посилання\\s+(?:було\\s+)?надіслано',
    // SV
    'vi\\s+har\\s+skickat\\s+(?:en\\s+)?(?:[^\\s.!?\n]+\\s+){0,3}(?:inloggningsl[äa]nk|verifieringsl[äa]nk|l[äa]nk)',
    '(?:inloggningsl[äa]nk|magisk\\s+l[äa]nk|verifieringsl[äa]nk)\\s+(?:har\\s+)?skickat[s]?',
    // TR
    '(?:g[iİ]r[iİ][şs]|do[ğg]rulama|s[iİ]h[iİ]rl[iİ])\\s+ba[ğg]lant[ıiI](?:s[ıiI])?\\s+(?:g[öo]nderd[iİ]k|g[öo]nder[iİ]ld[iİ])',
    'ba[ğg]lant[ıiI](?:s[ıiI])?\\s+g[öo]nder(?:d[iİ]k|[iİ]ld[iİ])',
    // ID
    'kami\\s+(?:telah\\s+|sudah\\s+)?mengirim(?:kan)?\\s+(?:[^\\s.!?\n]+\\s+){0,3}(?:tautan|link)',
    '(?:tautan|link)\\s+(?:masuk|login|ajaib|verifikasi)\\s+(?:telah\\s+|sudah\\s+)?dikirim',
    // VI
    'ch[úu]ng\\s+t[ôo]i\\s+đ[ãa]\\s+g[ửu]i\\s+(?:[^\\s.!?\n]+\\s+){0,3}li[êe]n\\s+k[ếe]t',
    'li[êe]n\\s+k[ếe]t\\s+(?:đ[ăa]ng\\s+nh[ậa]p|ma\\s+thu[ậa]t|x[áa]c\\s+(?:minh|nh[ậa]n))\\s+đ[ãa]\\s+(?:đ[ưu][ợo]c\\s+)?g[ửu]i',
    // AR
    '(?:لقد\\s+)?[أا]رسلنا\\s+(?:(?:[إا]ليك|لك)\\s+)?رابط(?:\\s+(?:تسجيل\\s+الدخول|سحري|التحقق))?',
    'تم\\s+[إا]رسال\\s+رابط(?:\\s+(?:تسجيل\\s+الدخول|سحري|التحقق))?',
    // HI
    '(?:हमने\\s+)?[^.!?\n।]{0,40}(?:लॉग\\s*इन|लॉगिन|साइन\\s*इन|मैजिक|सत्यापन)\\s+लिंक\\s+(?:भेजा\\s+है|भेज\\s+दिया)',
    '(?:लॉग\\s*इन|लॉगिन|मैजिक|सत्यापन)\\s+लिंक\\s+भेजा\\s+गया',
  ],
  [
    // TH
    '(?:เราได้)?ส่งลิงก์(?:เข้าสู่ระบบ|ลงชื่อเข้าใช้|วิเศษ|ยืนยัน)?[^.!?\n]{0,40}(?:แล้ว|ไปยัง)',
    'ส่งลิงก์(?:เข้าสู่ระบบ|ยืนยัน)แล้ว',
    // JA
    '(?:ログイン|サインイン|マジック|認証|確認)リンクを[^.!?\n。]{0,30}送信しました',
    '(?:ログイン|マジック|認証)リンク(?:を|が)送信',
    // KO
    '(?:로그인|매직|인증|확인)\\s*링크를\\s*보냈습니다',
    '(?:로그인|매직|인증|확인)\\s*링크가\\s*전송',
    // ZH (CN & TW)
    '(?:我们)?已[^.!?\n。]{0,20}发送(?:了)?(?:登录|魔法|验证|确认)链接',
    '(?:我們)?已[^.!?\n。]{0,20}(?:傳送|發送)(?:了)?(?:登入|魔法|驗證|確認)連結',
    '(?:登录|魔法|验证|确认)链接[^.!?\n。]{0,12}(?:已)?(?:发送|传送)',
    '(?:登入|魔法|驗證|確認)連結[^.!?\n。]{0,12}(?:已)?(?:傳送|發送)',
  ],
);

const MAGIC_WAIT_SENT_CONTEXT_RE = buildWordPattern(
  [
    // EN
    'email',
    'inbox',
    'sign[-\\s]?in',
    'log[-\\s]?in',
    'login',
    'magic',
    'verify',
    'verification',
    'click',
    'open',
    'continue',
    // PT
    'e-?mail',
    'caixa\\s+de\\s+entrada',
    'entrar',
    'acesso',
    'sess[ãa]o',
    'm[áa]gic[oa]',
    'verific(?:ar|a[çc][ãa]o)',
    'clique',
    'abrir',
    // ES
    'correo',
    'bandeja\\s+de\\s+entrada',
    'iniciar\\s+sesi[óo]n',
    'm[áa]gico',
    'haz\\s+clic',
    // FR
    'courriel',
    'bo[îi]te\\s+de\\s+r[ée]ception',
    'connexion',
    'connecter',
    'magique',
    'v[ée]rifi(?:er|cation)',
    'cliquez',
    // DE
    'posteingang',
    'anmeld(?:en|ung|elink)',
    'best[äa]tig(?:en|ung|ungslink)',
    'magisch(?:er|en)?',
    'klicken',
    // IT
    'posta\\s+in\\s+arrivo',
    'acced(?:i|ere)',
    'accesso',
    'magico',
    'verifica',
    'clicca',
    // NL
    'postvak',
    'inlog(?:gen|link)',
    'magische',
    'verificatie',
    'klik',
    // PL
    'skrzynk[ęai]',
    'poczt[ęay]',
    'logowani[ae]',
    'zaloguj',
    'magiczny',
    'weryfikacj[ai]',
    'kliknij',
    // RU
    'почт[аеуы]',
    'входящи[ех]',
    'вход(?:а)?',
    'войти',
    'волшебн(?:ая|ую)',
    'магическ(?:ая|ую)',
    'подтвержд(?:ение|ения)',
    'нажмите',
    // UK
    'пошт[аеуи]',
    'вхідн[іи]х?',
    'вхід',
    'входу',
    '[ув]війти',
    'чарівн(?:е|ого)',
    'магічн(?:е|ого)',
    'підтвердж(?:ення)',
    'натисніть',
    // SV
    'e-?post(?:adress)?',
    'inkorg(?:en)?',
    'inloggning(?:sl[äa]nk)?',
    'logga\\s+in',
    'magisk',
    'verifier(?:a|ing)',
    'klicka',
    // TR
    'gelen\\s+kutusu',
    'g[iİ]r[iİ][şs]',
    'oturum',
    's[iİ]h[iİ]rl[iİ]',
    'do[ğg]rulama',
    't[ıiI]klay[ıiI]n',
    // ID
    'kotak\\s+masuk',
    'masuk',
    'ajaib',
    'verifikasi',
    'klik',
    // VI
    'h[ộo]p\\s+th[ưu]',
    'đ[ăa]ng\\s+nh[ậa]p',
    'ma\\s+thu[ậa]t',
    'x[áa]c\\s+(?:minh|nh[ậa]n)',
    'nh[ấa]p',
    // AR
    'بريدك',
    'البريد',
    'الوارد',
    'تسجيل\\s+الدخول',
    'سحري',
    'التحقق',
    'انقر',
    // HI
    'ईमेल',
    'इनबॉक्स',
    'लॉग\\s*इन',
    'लॉगिन',
    'साइन\\s*इन',
    'मैजिक',
    'सत्यापन',
    'क्लिक',
  ],
  [
    // TH
    'อีเมล',
    'กล่องจดหมาย',
    'เข้าสู่ระบบ',
    'ลงชื่อเข้าใช้',
    'วิเศษ',
    'ยืนยัน',
    'คลิก',
    // JA
    'メール',
    '受信トレイ',
    'ログイン',
    'サインイン',
    'マジック',
    '認証',
    'クリック',
    // KO
    '이메일',
    '메일함',
    '로그인',
    '매직',
    '인증',
    '클릭',
    // ZH
    '邮箱',
    '電子郵件',
    '信箱',
    '收件箱',
    '收件匣',
    '登录',
    '登入',
    '魔法',
    '验证',
    '驗證',
    '点击',
    '點擊',
  ],
);

const MAGIC_WAIT_CLICK_RE = buildWordPattern(
  [
    // EN
    `(?:click|open|follow|tap)\\s+(?:the|that|it)${WB_END}[^.!?\n]{0,80}${WB_START}(?:email|inbox|sign\\s*in|log\\s*in|login|continue|verify)`,
    // PT
    `(?:clique|abra|toque)\\s+(?:no|na)${WB_END}[^.!?\n]{0,80}${WB_START}(?:e-?mail|entrar|login|acesso|sess[ãa]o|continuar|verificar)`,
    // ES
    `(?:haz\\s+clic|abre|pulsa|toca)\\s+(?:en\\s+)?(?:el|ese)${WB_END}[^.!?\n]{0,80}${WB_START}(?:correo|iniciar\\s+sesi[óo]n|continuar|verificar)`,
    // FR
    `(?:cliquez|ouvrez)\\s+(?:sur\\s+)?(?:le|ce)${WB_END}[^.!?\n]{0,80}${WB_START}(?:e-?mail|courriel|connecter|connexion|continuer|v[ée]rifier)`,
    // DE
    `(?:klicken\\s+sie|[öo]ffnen\\s+sie|klicke)\\s+(?:auf\\s+)?(?:den|diesen)${WB_END}[^.!?\n]{0,80}${WB_START}(?:e-?mail|anmeld(?:en|ung)|anzumelden|best[äa]tig(?:en|ung)|weiter)`,
    // IT
    `(?:clicca|fai\\s+clic|apri)\\s+(?:sul|su\\s+quel)${WB_END}[^.!?\n]{0,80}${WB_START}(?:e-?mail|acced(?:i|ere)|accesso|continua(?:re)?|verifica(?:re)?)`,
    // NL
    `(?:klik|open)\\s+(?:op\\s+)?(?:de|die)${WB_END}[^.!?\n]{0,80}${WB_START}(?:e-?mail|inlog(?:gen|link)|doorgaan|verifi(?:eer|[ëe]ren))`,
    // PL
    `(?:kliknij|otw[óo]rz)${WB_END}[^.!?\n]{0,80}${WB_START}(?:e-?mail|zalog(?:uj|owa[ćc])|logowani[aeu]|kontynu(?:uj|owa[ćc])|zweryfik(?:uj|owa[ćc]))`,
    // RU
    `(?:нажмите|перейдите|откройте)${WB_END}[^.!?\n]{0,80}${WB_START}(?:почт[аеуы]|войти|вход(?:а)?|продолж(?:ить|ите)|подтверд(?:ить|ите))`,
    // UK
    `(?:натисніть|перейдіть|відкрийте)${WB_END}[^.!?\n]{0,80}${WB_START}(?:пошт[аеуи]|[ув]війти|вхід|входу|продовж(?:ити|іть)|підтверд(?:ити|іть|ьте))`,
    // SV
    `(?:klicka|[öo]ppna)\\s+(?:p[åa]\\s+)?(?:l[äa]nken|den)${WB_END}[^.!?\n]{0,80}${WB_START}(?:e-?post|logga\\s+in|forts[äa]tt(?:a)?|verifier(?:a|ing))`,
    // TR
    `(?:t[ıiI]klay[ıiI]n|a[çc][ıiI]n)${WB_END}[^.!?\n]{0,80}${WB_START}(?:e-?posta(?:n[ıiI])?|g[iİ]r[iİ][şs](?:\\s+yap(?:mak|m[ıiI]n)?)?|oturum|devam|do[ğg]rula(?:mak|y[ıiI]n)?)`,
    // ID
    `(?:klik|buka)\\s+(?:tautan|link)${WB_END}[^.!?\n]{0,80}${WB_START}(?:email|masuk|login|lanjut(?:kan)?|verifikasi)`,
    // VI
    `(?:nh[ấa]p|b[ấa]m\\s+v[àa]o|bấm|mở|m[ởo]\\s+(?:li[êe]n\\s+k[ếe]t|link))${WB_END}[^.!?\n]{0,80}${WB_START}(?:email|đ[ăa]ng\\s+nh[ậa]p|ti[ếe]p\\s+t[ụu]c|x[áa]c\\s+(?:minh|nh[ậa]n))`,
    // AR
    `(?:انقر|اضغط|افتح)${WB_END}[^.!?\n]{0,80}${WB_START}(?:البريد|(?:ل)?تسجيل\\s+الدخول|(?:ال|لل)متابعة|(?:ال|لل)تحقق)`,
    // HI
    `(?:लिंक\\s+पर\\s+क्लिक|लिंक\\s+खोलें)${WB_END}[^.!?\n।]{0,80}${WB_START}(?:ईमेल|लॉग\\s*इन|लॉगिन|साइन\\s*इन|सत्यापित)`,
  ],
  [
    // TH
    '(?:คลิก|เปิด|แตะ)ลิงก์[^.!?\n]{0,60}(?:อีเมล|เข้าสู่ระบบ|ลงชื่อเข้าใช้|ยืนยัน)',
    // JA
    'リンクを(?:クリック|開いて)[^.!?\n。]{0,40}(?:ログイン|サインイン|続行|認証)',
    // KO
    '링크를\\s*(?:클릭|열어)[^.!?\n。]{0,40}(?:로그인|계속|인증)',
    // ZH
    '(?:点击|點擊|打开|開啟)[^.!?\n。]{0,20}(?:链接|連結)[^.!?\n。]{0,30}(?:登录|登入|继续|繼續|验证|驗證)',
  ],
);

const MAGIC_WAIT_LINK_WORD_RE = buildWordPattern(
  [
    'link',
    'enlace',
    'v[íi]nculo',
    'liga[çc][ãa]o',
    'hiperliga[çc][ãa]o',
    'lien',
    'anmeldelink',
    'best[äa]tigungslink',
    'inloglink',
    'verificatielink',
    'ссылк[аеуи]',
    'посилан(?:ня|ні)',
    'l[äa]nk(?:en)?',
    'inloggningsl[äa]nk(?:en)?',
    'ba[ğg]lant[ıiI](?:s[ıiI]|y[ıiI])?',
    'tautan',
    'li[êe]n\\s+k[ếe]t',
    '(?:ال)?رابط',
    'लिंक',
  ],
  ['ลิงก์', 'リンク', '링크', '链接', '連結'],
);

const MAGIC_WAIT_INBOX_RE = buildWordPattern(
  [
    // EN
    'check\\s+your\\s+(?:email|inbox)',
    // PT
    '(?:verifique|confira)\\s+(?:o\\s+)?seu\\s+(?:e-?mail|correio)',
    '(?:verifique|confira)\\s+(?:a\\s+)?sua\\s+caixa\\s+de\\s+entrada',
    // ES
    '(?:revisa|comprueba)\\s+tu\\s+(?:correo|bandeja\\s+de\\s+entrada)',
    // FR
    'v[ée]rifiez\\s+votre\\s+(?:e-?mail|courriel|bo[îi]te\\s+de\\s+r[ée]ception)',
    'consultez\\s+votre\\s+(?:bo[îi]te\\s+de\\s+r[ée]ception|messagerie)',
    // DE
    '[üu]berpr[üu]fen\\s+sie\\s+(?:ihre\\s+e-?mails|ihren\\s+posteingang)',
    'pr[üu]fe\\s+(?:deine\\s+e-?mails|deinen\\s+posteingang)',
    // IT
    'controlla\\s+la\\s+tua\\s+(?:e-?mail|posta(?:\\s+in\\s+arrivo)?)',
    // NL
    'controleer\\s+je\\s+(?:e-?mail|postvak(?:\\s+in)?|inbox)',
    // PL
    'sprawd[źz]\\s+(?:sw[óo]j\\s+e-?mail|swoja\\s+skrzynk[ęe]|swoj[ąa]\\s+skrzynk[ęe]|poczt[ęe])',
    // RU
    'проверьте\\s+(?:вашу\\s+|свою\\s+)?(?:почту|электронную\\s+почту|входящие)',
    // UK
    'перевірте\\s+(?:вашу\\s+|свою\\s+)?(?:пошту|електронну\\s+пошту|вхідні)',
    // SV
    'kontrollera\\s+din\\s+(?:e-?post|inkorg)',
    'kolla\\s+din\\s+(?:e-?post|inkorg)',
    // TR
    'e-?posta(?:n[ıiI]z[ıiI]|\\s+kutunuzu)\\s+kontrol\\s+ed[iİ]n',
    'gelen\\s+kutunuzu\\s+kontrol\\s+ed[iİ]n',
    // ID
    '(?:periksa|cek)\\s+(?:email|kotak\\s+masuk)\\s+anda',
    // VI
    'ki[ểe]m\\s+tra\\s+(?:email|h[ộo]p\\s+th[ưu])\\s+c[ủu]a\\s+b[ạa]n',
    // AR
    'تحقق\\s+من\\s+(?:بريدك(?:\\s+ال[إا]لكتروني)?|صندوق\\s+الوارد)',
    // HI
    'अपना\\s+(?:ईमेल|इनबॉक्स)\\s+(?:जांचें|चेक\\s+करें)',
  ],
  [
    // TH
    'ตรวจสอบ(?:อีเมล|กล่องจดหมาย)ของคุณ',
    // JA
    '(?:メール|受信トレイ)を確認',
    // KO
    '(?:이메일|메일함)을\\s*확인',
    // ZH
    '请?检查(?:您的)?(?:邮箱|收件箱)',
    '請?檢查(?:您的)?(?:電子郵件|信箱|收件匣)',
  ],
);

const MAGIC_WAIT_LINK_CUE_RE = buildWordPattern(
  [
    ...STRONG_MAGIC_LINK_INTENT_SPACED,
    'link\\s+(?:we\\s+sent|sent\\s+to|in\\s+your\\s+(?:email|inbox)|to\\s+(?:sign\\s*in|log\\s*in|login|continue|verify))',
  ],
  STRONG_MAGIC_LINK_INTENT_UNSPACED,
);

const COMPACT_SCRIPT_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

export function isMagicLinkWaitText(text: string): boolean {
  const normalized = text
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  const minLen = COMPACT_SCRIPT_RE.test(normalized) ? 5 : 12;
  if (normalized.length < minLen || normalized.length > 2_400) return false;
  if (MAGIC_WAIT_SENT_RE.test(normalized)) {
    return MAGIC_WAIT_SENT_CONTEXT_RE.test(normalized);
  }
  if (
    MAGIC_WAIT_CLICK_RE.test(normalized) &&
    MAGIC_WAIT_LINK_WORD_RE.test(normalized)
  ) {
    return true;
  }
  if (
    MAGIC_WAIT_INBOX_RE.test(normalized) &&
    MAGIC_WAIT_LINK_CUE_RE.test(normalized)
  ) {
    return true;
  }
  return false;
}

const MAGIC_WAIT_PRIMARY_SELECTOR =
  'h1, h2, h3, h4, [role="heading"], [role="status"], [role="alert"], [role="dialog"], dialog, p';
const MAGIC_WAIT_FALLBACK_SELECTOR = 'div, span';

function hasVisiblePasswordInTree(root: ParentNode, depth = 0): boolean {
  if (depth > 3) return false;
  for (const input of root.querySelectorAll('input[type="password"]')) {
    if (
      typeof HTMLElement !== 'undefined' &&
      input instanceof HTMLElement &&
      isVisible(input) &&
      !isElementDisabled(input)
    ) {
      return true;
    }
  }
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot && hasVisiblePasswordInTree(el.shadowRoot, depth + 1)) {
      return true;
    }
  }
  return false;
}

function findWaitPromptAnchorInRoot(
  root: ParentNode,
  depth = 0,
): HTMLElement | null {
  if (depth > 3) return null;

  const inspectNodes = (
    nodes: Iterable<Element>,
    leafOnly: boolean,
  ): HTMLElement | null => {
    const entries: { text: string; node: Element }[] = [];
    let inspected = 0;
    for (const node of nodes) {
      if (inspected >= 200) break;
      if (leafOnly) {
        const childCount = (node as { children?: { length?: number } }).children
          ?.length;
        if (typeof childCount === 'number' && childCount > 0) continue;
      }
      inspected += 1;
      if (
        typeof HTMLElement !== 'undefined' &&
        node instanceof HTMLElement &&
        !isVisible(node)
      ) {
        continue;
      }
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length === 0 || text.length > 500) continue;
      if (isMagicLinkWaitText(text)) {
        return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement
          ? node
          : null;
      }
      entries.push({ text, node });
      // Sliding window matches wait prompts rendered in late portals.
      if (entries.length >= 2) {
        const recentEntries = entries.slice(-4);
        const recent = recentEntries.map((e) => e.text).join(' ');
        if (recent.length <= 2_000 && isMagicLinkWaitText(recent)) {
          const anchor = recentEntries[recentEntries.length - 1]?.node;
          return typeof HTMLElement !== 'undefined' &&
            anchor instanceof HTMLElement
            ? anchor
            : null;
        }
      }
    }
    if (entries.length > 0) {
      const joined = entries
        .map((e) => e.text)
        .join(' ')
        .slice(0, 2_000);
      if (isMagicLinkWaitText(joined)) {
        const anchor = entries[entries.length - 1]?.node;
        return typeof HTMLElement !== 'undefined' &&
          anchor instanceof HTMLElement
          ? anchor
          : null;
      }
    }
    return null;
  };

  const primary = inspectNodes(
    root.querySelectorAll(MAGIC_WAIT_PRIMARY_SELECTOR),
    false,
  );
  if (primary) return primary;

  const fallback = inspectNodes(
    root.querySelectorAll(MAGIC_WAIT_FALLBACK_SELECTOR),
    true,
  );
  if (fallback) return fallback;

  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      const nested = findWaitPromptAnchorInRoot(el.shadowRoot, depth + 1);
      if (nested) return nested;
    }
  }
  return null;
}

export function findMagicLinkWaitAnchor(doc: Document): HTMLElement | null {
  if (hasVisiblePasswordInTree(doc)) return null;
  return findWaitPromptAnchorInRoot(doc);
}

export function hasMagicLinkWaitPrompt(doc: Document): boolean {
  return findMagicLinkWaitAnchor(doc) !== null;
}
