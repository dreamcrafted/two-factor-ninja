interface Span {
  start: number;
  end: number;
}

interface Candidate {
  code: string;
  start: number;
  end: number;
  kind: 'numeric' | 'alnum' | 'spaced';
}

const MAX_KEYWORD_DISTANCE = 48;
const LONE_KEYWORD_DISTANCE = 240;

const WB_L = '(?<![\\p{L}\\p{N}\\p{M}])';
const WB_R = '(?![\\p{L}\\p{N}\\p{M}])';

function unicodeWordRegex(
  boundedTerms: readonly string[],
  unboundedTerms: readonly string[] = [],
  flags = 'giu',
): RegExp {
  const parts: string[] = [];
  if (boundedTerms.length > 0) {
    parts.push(`${WB_L}(?:${boundedTerms.join('|')})${WB_R}`);
  }
  if (unboundedTerms.length > 0) {
    parts.push(`(?:${unboundedTerms.join('|')})`);
  }
  return new RegExp(parts.join('|'), flags);
}

const ASCII_KEYWORD =
  /\b(?:otp|one[-\s]?time(?:\s+password)?|passcode|verification(?:\s+code)?|security\s+code|login\s+code|sign[-\s]?in\s+code|access\s+code|auth(?:entication)?(?:\s+code)?|confirmation\s+code|pin|2fa|mfa|(?<!area\s)(?<!zip\s)(?<!postal\s)(?<!country\s)(?<!bar\s)(?<!qr\s)(?<!promo\s)(?<!coupon\s)(?<!discount\s)(?<!referral\s)(?<!voucher\s)(?<!gift\s)(?<!invite\s)(?<!error\s)(?<!status\s)(?<!http\s)(?<!exit\s)(?<!return\s)(?<!source\s)(?<!color\s)(?<!hex\s)(?<!sort\s)(?<!swift\s)(?<!product\s)(?<!item\s)(?<!order\s)(?<!tracking\s)(?<!dress\s)(?<!building\s)(?<!door\s)(?<!gate\s)(?<!entry\s)(?<!keypad\s)(?<!lockbox\s)(?<!garage\s)(?<!lobby\s)(?<!alarm\s)(?<!wi-?fi\s)code(?!\s+(?:postal|promo(?:tionnel)?|coupon|cadeau|parrainage|d['’]erreur|erreur|de\s+r[ée]duction|r[ée]duction|de\s+suivi|de\s+porte|porte|d['’]entr[ée]e|digicode|wi-?fi|barres?|qr|client|produit|article|commande|swift|bic|iban|banque|guichet|pays|r[ée]gional)\b))\b/gi;

const NON_OTP_CODIGO_AFTER =
  '(?!\\s+(?:postal|cep|promocional|promo|cupom|cup[ãa]o|cup[óo]n|desconto|descuento|presente|regalo|indica[çc][ãa]o|referido|convite|invitaci[óo]n|barras?|qr|wi-?fi|de\\s+(?:erro|error|rastreio|rastreamento|seguimiento|rastreo|env[íi]o|pedido|compra|fatura|factura|desconto|descuento|promo[çc][ãa]o|promoci[óo]n|cupom|cup[ãa]o|cup[óo]n|porta|port[ãa]o|puerta|entrada|produto|producto|item|art[íi]culo|banco|ag[êe]ncia|[áa]rea|pa[íi]s|barras?|wi-?fi)|do\\s+(?:pedido|produto|item|banco|pa[íi]s|cupom|erro)|del\\s+(?:pedido|producto|env[íi]o|pa[íi]s|error)))';

const NON_OTP_CODICE_AFTER =
  '(?!\\s+(?:postale|fiscale|sconto|promo(?:zionale)?|coupon|regalo|invito|errore|ordine|prodotto|articolo|barre|a\\s+barre|qr|wi-?fi|porta|cancello|iban|bic|swift|di\\s+(?:errore|tracciamento|spedizione|ordine|sconto|porta|prodotto|area|paese)))';

const NON_OTP_SLAVIC_KOD_AFTER =
  "(?!\\s+(?:ошибки|заказа|товара|продукта|отслеживания|доставки|скидки|купона|промокода|промо|почтов(?:ый|ого)|домофона|двери|ворот|подъезда|страны|города|банка|региона|подразделения|штрих|помилки|замовлення|знижки|поштов(?:ий|ого)|дверей|воріт|під['’]їзду|країни|міста|банку|регіону|wi-?fi|qr))";

const NON_OTP_PL_KOD_AFTER =
  '(?!\\s+(?:pocztowy|rabatowy|promocyjny|kuponu|zni[żz]kowy|b[łl][ęe]du|kreskowy|qr|produktu|zam[óo]wienia|wi-?fi|do\\s+(?:drzwi|bramy|klatki)|kraju|kierunkowy|bankowy|swift|bic))';

const NON_OTP_ID_KODE_AFTER =
  '(?!\\s+(?:pos|promo(?:si)?|kupon|diskon|voucher|referral|undangan|error|kesalahan|pesanan|order|resi|pelacakan|produk|barang|pintu|gerbang|wi-?fi|area|negara|bank|swift|qr|batang))';

const OTHER_KEYWORD = unicodeWordRegex(
  [
    // Portuguese & Spanish
    `c[óo]digo(?:\\s+(?:de\\s+)?(?:verifica[çc][ãa]o|verificaci[óo]n|seguran[çc]a|seguridad|acesso|acceso|confirma[çc][ãa]o|confirmaci[óo]n|autentica[çc][ãa]o|autenticaci[óo]n|login|entrada|inicio\\s+de\\s+sesi[óo]n|valida[çc][ãa]o|validaci[óo]n|recupera[çc][ãa]o|recuperaci[óo]n|uso\\s+[úu]nico|[úu]nico|tempor[áa]rio|temporal|sms|2fa))?${NON_OTP_CODIGO_AFTER}`,
    'senha\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|tempor[áa]ria|de\\s+acesso|de\\s+verifica[çc][ãa]o|descart[áa]vel)',
    'palavra-?passe\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|tempor[áa]ria|descart[áa]vel)',
    'chave\\s+de\\s+(?:acesso|verifica[çc][ãa]o|seguran[çc]a)',
    'clave\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|temporal|de\\s+acceso|de\\s+verificaci[óo]n|de\\s+seguridad|din[áa]mica)',
    'contrase[ñn]a\\s+(?:[úu]nica|de\\s+un\\s+solo\\s+uso|de\\s+uso\\s+[úu]nico|temporal)',
    // French
    "code\\s+(?:de\\s+(?:v[ée]rification|s[ée]curit[ée]|confirmation|connexion|validation|r[ée]cup[ée]ration|d[ée]blocage)|d['’](?:acc[èe]s|authentification|identification)|[àa]\\s+usage\\s+unique|unique|temporaire|sms|confidentiel)",
    'mot\\s+de\\s+passe\\s+(?:[àa]\\s+usage\\s+unique|unique|temporaire)',
    'cl[ée]\\s+de\\s+(?:s[ée]curit[ée]|v[ée]rification)',
    // German
    '(?:best(?:[äa]|ae)tigungs|sicherheits|verifizierungs|verifikations|anmelde|zugangs|einmal|pr(?:[üu]|ue)f|freischalt|freigabe|aktivierungs|authentifizierungs|login|sms)[-\\s]?(?:code|nummer|kennzahl|kennwort|passwort|pin|tan)',
    'einmal(?:passwort|kennwort|code|pin)',
    '(?:m|sms|photo|push)tan',
    'tan[-\\s]?nummer',
    // Italian
    `codice(?:\\s+(?:di\\s+(?:verifica|sicurezza|accesso|conferma|autenticazione|sblocco|recupero|login)|monouso|temporaneo|univoco|otp|sms))?${NON_OTP_CODICE_AFTER}`,
    'password\\s+(?:monouso|usa\\s+e\\s+getta|temporanea)',
    // Dutch
    '(?:verificatie|bevestigings|beveiligings|inlog|toegangs|eenmalige|activatie|authenticatie|controle|sms)[-\\s]?(?:code|wachtwoord|pin)',
    'eenmalig(?:e)?\\s+(?:code|wachtwoord|toegangscode|inlogcode)',
    // Polish
    `kod(?:u|em)?(?:\\s+(?:weryfikacyjny|bezpiecze[ńn]stwa|dost[ęe]pu|logowania|potwierdzaj[ąa]cy|potwierdzenia|uwierzytelniaj[ąa]cy|uwierzytelniania|jednorazowy|autoryzacyjny|aktywacyjny|sms|zabezpieczaj[ąa]cy))?${NON_OTP_PL_KOD_AFTER}`,
    '(?:jednorazowy|weryfikacyjny)\\s+kod',
    'has[łl]o\\s+(?:jednorazowe|tymczasowe|sms)',
    'jednorazowe\\s+has[łl]o',
    // Russian & Ukrainian
    `код(?:[ау]|ом)?(?:\\s+(?:подтверждения|безопасности|доступа|проверки|входа|авторизации|активации|восстановления|аутентификации|верификации|из\\s+смс|підтвердження|безпеки|доступу|перевірки|входу|авторизації|активації|відновлення|аутентифікації|автентифікації|верифікації|з\\s+смс|смс|sms))?${NON_OTP_SLAVIC_KOD_AFTER}`,
    '(?:одноразовый|проверочный|защитный|временный|одноразовий|перевірочний|захисний|тимчасовий)\\s+(?:код|пароль)',
    'пароль\\s+(?:для\\s+входа|для\\s+входу|подтверждения|підтвердження|одноразовый|одноразовий|из\\s+смс|з\\s+смс)',
    'смс[-\\s]?код',
    // Swedish
    '(?:verifierings|bekr[äa]ftelse|s[äa]kerhets|inloggnings|[åa]tkomst|eng[åa]ngs|aktiverings|autentiserings|sms)[-\\s]?(?:kod(?:en)?|l[öo]senord(?:et)?|pin)',
    'eng[åa]ngs(?:kod|l[öo]senord)',
    'din\\s+kod',
    // Turkish
    '(?:do[ğg]rulama|g[üu]venl[iİ]k|g[iİ]r[iİ][şs]|onay|er[iİ][şs][iİ]m|oturum(?:\\s+a[çc]ma)?|k[iİ]ml[iİ]k\\s+do[ğg]rulama|akt[iİ]vasyon|etk[iİ]nle[şs]t[iİ]rme|tek\\s+kullan[ıiI]ml[ıiI]k|ge[çc][iİ]c[iİ]|sms)\\s*(?:kod(?:u(?:n(?:uz)?u?)?)?|[şs][iİ]fre(?:s[iİ](?:n[iİ](?:z[iİ]?)?)?|n[iİ]z[iİ]?|y[iİ])?)',
    'tek\\s+kullan[ıiI]ml[ıiI]k\\s+(?:[şs][iİ]fre|parola|kod)',
    'ge[çc][iİ]c[iİ]\\s+(?:[şs][iİ]fre|parola|kod)',
    // Indonesian
    `kode(?:\\s+(?:verifikasi|keamanan|akses|masuk|login|konfirmasi|otentikasi|autentikasi|otp|sekali\\s+pakai|sementara|rahasia|aktivasi|sms))?${NON_OTP_ID_KODE_AFTER}`,
    '(?:kata\\s+sandi|sandi)\\s+(?:sekali\\s+pakai|sementara)',
    // Vietnamese
    'm[ãa]\\s+(?:x[áa]c\\s+minh|x[áa]c\\s+th[ựưủu]c|x[áa]c\\s+nh[ậâa]n|b[ảa]o\\s+m[ậâa]t|[đd][ăa]ng\\s+nh[ậâa]p|truy\\s+c[ậâa]p|k[íi]ch\\s+ho[ạa]t|kh[ôo]i\\s+ph[ụu]c|otp|m[ộo]t\\s+l[ầâa]n|t[ạa]m\\s+th[ờơo]i|b[íi]\\s+m[ậâa]t|sms|pin|c[ủu]a\\s+b[ạa]n)',
    'm[ậâa]t\\s+kh[ẩâa]u\\s+(?:m[ộo]t\\s+l[ầâa]n|d[ùu]ng\\s+m[ộo]t\\s+l[ầâa]n|t[ạa]m\\s+th[ờơo]i)',
    // Arabic
    '(?:ال)?رمز\\s+(?:ال)?(?:تحقق|أمان|امان|تأكيد|تاكيد|دخول|وصول|مرور|مصادقة|سري|تفعيل|استرداد|حماية|تعريف|مؤقت)',
    '(?:ال)?رمز\\s+ل?مرة\\s+واحدة',
    '(?:ال)?كود\\s+(?:ال)?(?:تحقق|أمان|امان|تأكيد|تاكيد|دخول|وصول|تفعيل|مصادقة|سري|مؤقت)',
    'كلمة\\s+(?:ال)?(?:مرور|سر)\\s+(?:ل?مرة\\s+واحدة|مؤقتة|المؤقتة)',
    '(?:رمزك|كودك)',
    // Hindi
    'सत्यापन\\s*कोड',
    'सुरक्षा\\s*कोड',
    'लॉग[-\\s]?इन\\s*कोड',
    'पुष्टि\\s*कोड',
    'प्रवेश\\s*कोड',
    'एक्सेस\\s*कोड',
    'प्रमाणीकरण\\s*कोड',
    'वन[-\\s]?टाइम\\s*(?:पासवर्ड|कोड|पिन)',
    'ओ\\.?टी\\.?पी\\.?',
    'पासकोड',
    'गुप्त\\s*कोड',
    'अस्थायी\\s*(?:कोड|पासवर्ड)',
  ],
  [
    // Chinese Simplified & Traditional
    '验证码',
    '驗證碼',
    '校验码',
    '校驗碼',
    '安全码',
    '安全碼',
    '动态密码',
    '動態密碼',
    '动态码',
    '動態碼',
    '动态口令',
    '動態口令',
    '一次性密码',
    '一次性密碼',
    '登录码',
    '登陆码',
    '登入碼',
    '确认码',
    '確認碼',
    '认证码',
    '認證碼',
    '口令码',
    '通行码',
    '通行碼',
    '访问码',
    '存取碼',
    // Japanese
    '認証番号',
    '認証コード',
    '確認コード',
    '確認番号',
    'セキュリティコード',
    'ワンタイムパスワード',
    'ワンタイムコード',
    'パスコード',
    'ログインコード',
    'サインインコード',
    '検証コード',
    '暗証番号',
    'アクセスコード',
    // Korean
    '인증\\s*번호',
    '인증\\s*코드',
    '보안\\s*코드',
    '확인\\s*코드',
    '로그인\\s*코드',
    '액세스\\s*코드',
    '일회용\\s*(?:비밀번호|암호|코드)',
    '패스코드',
    // Thai
    'รหัสยืนยัน(?:ตัวตน)?',
    'รหัสผ่าน(?:ใช้)?ครั้งเดียว',
    'รหัสความปลอดภัย',
    'รหัสเข้าสู่ระบบ',
    'รหัสการเข้าถึง',
    'รหัสตรวจสอบ(?:สิทธิ์)?',
    'รหัสผ่านชั่วคราว',
    'รหัสชั่วคราว',
    'รหัส\\s*(?:otp|2fa)',
  ],
);

const URL_SPAN = /https?:\/\/[^\s<>"')\]}]+/gi;

const PHONE =
  /(?<![A-Za-z0-9])(?:\+\d{1,3}[ .-]?(?:\(\d{2,4}\)|\d{2,4})(?:[ .-]?\d{2,4}){2,3}|\(\d{3}\)[ .-]?\d{3}[ .-]?\d{4}|\d{3}[-. ]\d{3}[-. ]\d{4}|0\d{3}[-. ]\d{3}[-. ]\d{4}|\d{10,})(?!\d)/g;

const LOCAL_PHONE_CONTEXT = new RegExp(
  `(?:${WB_L}(?:call|tel(?:ephone)?|phone|dial|fax|hotline|helpline|text|reach|contact|ligue|chame|telefone|celular|tel[ée]fono|llame|llamar|m[óo]vil|appelez|appeler|t[ée]l[ée]phone|t[ée]l|anrufen|rufen|telefon|rufnummer|handy|chiama|chiamare|telefono|cellulare|bel|bellen|telefoon|mobiel|zadzwo[ńn]|kom[óo]rka|позвоните|звоните|телефон|тел|зателефонуйте|дзвоніть|ring|mobil|aray[ıiI]n|cep|hubungi|telepon|ponsel|g[ọo]i|[đd]i[ệe]n\\s+tho[ạa]i|اتصل|هاتف|جوال|موبايل|कॉल|फ़ोन|फोन|संपर्क)${WB_R}|(?:致电|拨打|电话|電話|お電話|전화|โทร))[^.\\n]{0,16}?(\\d{3}[- ]\\d{4})(?!\\d)`,
  'giu',
);

const CANDIDATE =
  /(?<![A-Za-z0-9])(?<!\d-)(\d{3})[- ](\d{3})(?!-\d)(?![A-Za-z0-9])|(?<![A-Za-z0-9])(?<!\d-)(\d{4})[- ](\d{4})(?!-\d)(?![A-Za-z0-9])|(?<![A-Za-z0-9])(?<!\d-)(\d{2})([- ])(\d{2})\6(\d{2})(?!-\d)(?![A-Za-z0-9])|(?<![A-Za-z0-9])(?<!\d-)(\d{2,4})-(\d{2,4})(?!-\d)(?![A-Za-z0-9])|(?<![A-Za-z0-9])(?<!\d-)(\d{4,8})(?!-\d)(?![A-Za-z0-9])/g;

const SPACED_SINGLE_DIGITS =
  /(?<![A-Za-z0-9])(?<!\d-)(\d(?: \d){3,7})(?!-\d)(?![A-Za-z0-9])/g;

const ALNUM_HYPHEN =
  /(?<![-A-Za-z0-9])([A-Z0-9]{2,4})-([A-Z0-9]{2,4})(?![-A-Za-z0-9])/g;
const ALNUM_SPACE =
  /(?<![-A-Za-z0-9])([A-Z0-9]{3,4}) ([A-Z0-9]{3,4})(?![-A-Za-z0-9])/g;
const ALNUM_PLAIN =
  /(?<![A-Za-z0-9]-)(?<![A-Za-z0-9])([A-Z0-9]{4,8})(?!-[A-Za-z0-9])(?![A-Za-z0-9])/g;

const NON_OTP_ALNUM =
  /^(?:\d+(?:AM|PM|MIN|MINS|SEC|SECS|HR|HRS|H|M|S|ST|ND|RD|TH|KB|MB|GB|TB|PX|EM|K|X)|(?:V|VER|Q|FY)\d+)$/;
const TECH_ALNUM =
  /^(?:SHA1|SHA256|SHA512|MD5|AES256|UTF8|UTF16|BASE64|OAUTH2|HTTP2|HTTP3|HTML5|CSS3|MP3|MP4|H264|ISO8601|TLS12|TLS13|IPV4|IPV6|WEB3|3DS|2FA|K8S|I18N|L10N|A11Y|401K|B2B|B2C|P2P)$/;

const CURRENCY_PREFIX_RE = /(?:R\$|Rp\.?|[$€£¥₹₩₽₴₺฿₫])\s*$/i;
const CURRENCY_OR_UNIT_SUFFIX_RE = new RegExp(
  `^\\s*(?:%|(?:USD|EUR|GBP|CAD|AUD|JPY|CHF|INR|BRL|MXN|CNY|RMB|HKD|TWD|KRW|RUB|UAH|PLN|TRY|IDR|VND|THB|SEK|SAR|AED|EGP|SGD|MYR|PHP|z[łl]|kr|руб\\.?|грн\\.?)${WB_R}|(?:元|円|원|บาท|₫|₺|₽|₴|₩))`,
  'iu',
);
const DECIMAL_PRICE_BEFORE_RE = new RegExp(
  `${WB_L}(?:total|subtotal|price|amount|balance|fee|cost|paid|charge|valor|pre[çc]o|precio|saldo|montant|prix|betrag|preis|totale|importo|prezzo|bedrag|prijs|kwota|cena|сумма|сума|цена|ціна|tutar|fiyat|jumlah|harga|المبلغ|السعر|राशि|कीमत)${WB_R}`,
  'iu',
);
const SHORT_HYPHEN_OTP_PREFIX_RE =
  /(?:otp|pin|code|passcode|c[óo]digo|codice|код|kod|kode|kodu|m[ãa]|رمز|كود|कोड|รหัส|验证码|驗證碼|認証|인증)\s*[:=\-：]?\s*$/iu;
const RANGE_UNIT_SUFFIX_RE = new RegExp(
  `^\\s*(?:(?:minutes?|mins?|seconds?|secs?|hours?|hrs?|days?|weeks?|months?|years?|percent|px|em|rem|am|pm|minutos?|segundos?|horas?|d[íi]as?|semanas?|meses|anos?|a[ñn]os?|secondes?|heures?|jours?|semaines?|mois|ans?|minuten?|sekunden?|stunden?|tagen?|wochen?|monaten?|jahren?|std\\.?|sek\\.?|minuti|minuto|secondi|secondo|ore|ora|giorni|giorno|settimane?|mesi|mese|anni|anno|uur|uren|dagen?|weken?|maanden?|minut[ya]?|sekund[ya]?|godzin[ya]?|dni|dzie[ńn]|tygodni|miesi[ęe]cy|lat|минут[ыу]?|мин\\.?|секунд[ыу]?|сек\\.?|час(?:а|ов)?|дн(?:я|ей)|недел[иь]|месяц(?:а|ев)?|лет|год(?:а|ов)?|хвилин[иу]?|хв\\.?|годин[иу]?|дн(?:і|ів)|тижн(?:і|ів)|місяц(?:і|ів)|рок(?:и|ів)|minuter?|sekunder?|timmar?|dagar?|veckor?|m[åa]nader?|[åa]r|dakika|dk\\.?|saniye|sn\\.?|saat|g[üu]n|hafta|ay|y[ıiI]l|menit|detik|jam|hari|minggu|bulan|tahun|ph[úu]t|gi[âa]y|gi[ờo]|ng[àa]y|tu[ầa]n|th[áa]ng|n[ăa]m|دقائق|دقيقة|ثوانٍ?|ثانية|ثواني|ساعات|ساعة|أيام|يوم|أسابيع|أسبوع|أشهر|شهر|سنوات|سنة|मिनट|सेकंड|सेकेंड|घंटे|घंटा|दिन|सप्ताह|हफ्ते|महीने|साल|वर्ष)${WB_R}|%|(?:分钟|分鐘|分|秒钟|秒鐘|秒|小时|小時|時間|天|日|周|週|个月|個月|年|분|초|시간|일|주|개월|년|นาที|วินาที|ชั่วโมง|วัน|สัปดาห์|เดือน|ปี))`,
  'iu',
);
const CNPJ_BRANCH_BEFORE_RE = /\d{2}\.\d{3}\.\d{3}\/\s*$/;
const US_STATE_CODE_SRC =
  '(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)';
const US_STATE_ZIP_BEFORE_RE = new RegExp(`\\b${US_STATE_CODE_SRC}\\s+$`);
const US_STATE_ZIP_COMMA_BEFORE_RE = new RegExp(
  `,\\s*${US_STATE_CODE_SRC}\\s+$`,
  'i',
);
const CORP_SUFFIX_YEAR_RE = new RegExp(
  `${WB_L}(?:inc|llc|ltd|corp|co|gmbh|plc|ltda|s\\.?a\\.?|s\\.?r\\.?l\\.?|s\\.?l\\.?|sarl|sas|b\\.?v\\.?|n\\.?v\\.?|ag|ab|sp\\.?\\s*z\\s*o\\.?o\\.?|ооо|ао|тов|a\\.?[şs]\\.?|tbk)\\.?,?\\s*$|(?:株式会社|有限会社)\\s*$`,
  'iu',
);
const LOCALIZED_MONTHS = [
  'jan(?:uary|eiro|vier|uar|uari)?',
  'feb(?:ruary|rero|ruar|ruari|braio)?',
  'fev(?:ereiro)?',
  'f[ée]vr(?:ier)?',
  'mar(?:ch|[çc]o|zo|s|t|et)?',
  'm[äa]rz',
  'm[äa]r',
  'maart',
  'mrt',
  'apr(?:il|ile)?',
  'abr(?:il)?',
  'avr(?:il)?',
  'may(?:o|[ıiI]s)?',
  'mai(?:o)?',
  'mei',
  'maj',
  'maggio',
  'mag',
  'jun(?:e|ho|io|i)?',
  'juin',
  'giugno',
  'giu',
  'jul(?:y|ho|io|i)?',
  'juil(?:let)?',
  'luglio',
  'lug',
  'aug(?:ust|usto|usti)?',
  'ago(?:sto)?',
  'ao[ûu]t',
  'agustus',
  'sep(?:t(?:ember|embre)?)?',
  'set(?:embro|tembre)?',
  'septiembre',
  'oct(?:ober|ubre|obre)?',
  'out(?:ubro)?',
  'okt(?:ober)?',
  'ott(?:obre)?',
  'nov(?:ember|embro|iembre|embre)?',
  'dec(?:ember|embre)?',
  'dez(?:embro|ember)?',
  'dic(?:iembre|embre)?',
  'd[ée]c(?:embre)?',
  'desember',
  'ene(?:ro)?',
  'gen(?:naio)?',
  'stycz(?:nia|e[ńn])',
  'lut(?:ego|y)',
  'marc[ae]',
  'kwietni[ae]',
  'kwiecie[ńn]',
  'maja',
  'czerwc[ae]',
  'czerwiec',
  'lipc[ae]',
  'lipiec',
  'sierpni[ae]',
  'sierpie[ńn]',
  'wrze[śs]ni[ae]',
  'wrzesie[ńn]',
  'pa[źz]dziernik[ae]?',
  'listopad[ae]?',
  'grudni[ae]',
  'grudzie[ńn]',
  'январ[яь]',
  'феврал[яь]',
  'март[а]?',
  'апрел[яь]',
  'ма[яй]',
  'июн[яь]',
  'июл[яь]',
  'август[а]?',
  'сентябр[яь]',
  'октябр[яь]',
  'ноябр[яь]',
  'декабр[яь]',
  'січ(?:ня|ень)',
  'лют(?:ого|ий)',
  'берез(?:ня|ень)',
  'квіт(?:ня|ень)',
  'трав(?:ня|ень)',
  'черв(?:ня|ень)',
  'лип(?:ня|ень)',
  'серп(?:ня|ень)',
  'верес(?:ня|ень)',
  'жовт(?:ня|ень)',
  'листопад[а]?',
  'груд(?:ня|ень)',
  'ocak',
  '[şs]ubat',
  'nisan',
  'haziran',
  'temmuz',
  'a[ğg]ustos',
  'eyl[üu]l',
  'ekim',
  'kas[ıiI]m',
  'aral[ıiI]k',
  'th[áa]ng\\s*\\d{1,2}',
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
  'जनवरी',
  'फरवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
].join('|');
const COPYRIGHT_OR_DATE_YEAR_RE = new RegExp(
  `(?:©|\\(c\\)|${WB_L}(?:copyright|in|since|until|through|from|(?:${LOCALIZED_MONTHS})(?:\\s+(?:de|del|of))?))\\s*$`,
  'iu',
);
const YEAR_SUFFIX_AFTER_RE = new RegExp(
  `^\\s*(?:年|년|(?:г|р)\\.?${WB_R})`,
  'iu',
);
const NUMERIC_DATE_BEFORE_YEAR_RE =
  /(?:\b\d{1,2}[/.-]\d{1,2}[/.-]|\b\d{1,2}\/)$/;
const NUMERIC_DATE_AFTER_YEAR_RE = /^[/.-]\d{1,2}[/.-]\d{1,2}\b/;

const NON_OTP_PREFIX_BOUNDED = [
  // English
  'order',
  'invoice',
  'ticket',
  'case',
  'tracking',
  'receipt',
  'ref(?:erence)?(?:\\s+(?:id|no|num|number))?',
  'error(?:\\s+code)?',
  'status(?:\\s+code)?',
  'http(?:\\s+status)?',
  'port',
  'ext(?:ension)?',
  'apt',
  'suite',
  'unit',
  'p\\.?o\\.?\\s*box',
  'zip(?:\\s+code)?',
  'postal(?:\\s+code)?',
  'area(?:\\s+code)?',
  'country(?:\\s+code)?',
  'promo(?:\\s+code)?',
  'coupon(?:\\s+code)?',
  'discount(?:\\s+code)?',
  'referral(?:\\s+code)?',
  'voucher(?:\\s+code)?',
  'gift(?:\\s+code)?',
  'invite(?:\\s+code)?',
  'sort(?:\\s+code)?',
  'product(?:\\s+code)?',
  'item(?:\\s+code)?',
  '(?:door|gate|entry|keypad|lockbox|garage|lobby|alarm|wi-?fi)\\s+code',
  'routing(?:\\s+number)?',
  'account(?:\\s+number)?',
  'ending(?:\\s+in)?',
  'card\\s+(?:ending(?:\\s+in)?|number\\s+ending(?:\\s+in)?)\\s*[*x×•]*',
  'total',
  'subtotal',
  'amount',
  'price',
  'balance',
  'fee',
  'cost',
  // Portuguese & Spanish
  'cnpj',
  'cpf',
  'pedido',
  'encomenda',
  'orden',
  'fatura',
  'factura',
  'nota\\s+fiscal',
  'recibo',
  'rastreio',
  'rastreamento',
  'seguimiento',
  'rastreo',
  'protocolo',
  'refer[êe]ncia',
  'cart[ãa]o\\s+(?:de\\s+)?(?:final|terminado\\s+em)',
  'tarjeta\\s+terminada\\s+en',
  'cep',
  'c[óo]digo\\s+(?:postal|promocional|promo|cupom|cup[ãa]o|cup[óo]n|desconto|descuento|de\\s+(?:erro|error|rastreio|rastreamento|seguimiento|pedido|desconto|descuento|cupom|porta|port[ãa]o|puerta|wi-?fi)|do\\s+pedido|del\\s+pedido)',
  'cupom',
  'cup[ãa]o',
  'cup[óo]n',
  'desconto',
  'descuento',
  'erro',
  'error',
  'senha\\s+(?:do\\s+)?wi-?fi',
  'clave\\s+(?:del?\\s+)?wi-?fi',
  'valor',
  'pre[çc]o',
  'precio',
  'saldo',
  'importe',
  'monto',
  // French
  'commande',
  'facture',
  're[çc]u',
  'suivi',
  'colis',
  'r[ée]f[ée]rence',
  'carte\\s+(?:se\\s+)?terminant\\s+par',
  "code\\s+(?:postal|promo(?:tionnel)?|de\\s+r[ée]duction|cadeau|parrainage|d['’]erreur|erreur|de\\s+porte|porte|digicode|wi-?fi|de\\s+suivi)",
  'bon\\s+de\\s+r[ée]duction',
  'digicode',
  'montant',
  'prix',
  'solde',
  'frais',
  // German
  'bestellung',
  'bestellnummer',
  'rechnung(?:snummer)?',
  'sendungsnummer',
  'quittung',
  'referenz(?:nummer)?',
  'auftragsnummer',
  'karte\\s+endend\\s+auf',
  'plz',
  'postleitzahl',
  'gutschein(?:code)?',
  'rabatt(?:code)?',
  'aktionscode',
  'promocode',
  'fehler(?:code|nummer)?',
  't[üu]rcode',
  'wlan(?:-?(?:code|passwort|schl[üu]ssel))?',
  'gesamt(?:betrag)?',
  'betrag',
  'preis',
  'summe',
  // Italian
  'ordine',
  'fattura',
  'ricevuta',
  'spedizione',
  'tracciamento',
  'riferimento',
  'carta\\s+che\\s+termina\\s+con',
  'cap',
  'codice\\s+(?:postale|fiscale|sconto|promo(?:zionale)?|coupon|di\\s+errore|errore|porta|cancello|wi-?fi)',
  'buono\\s+sconto',
  'errore',
  'totale',
  'importo',
  'prezzo',
  // Dutch
  'bestelling',
  'bestelnummer',
  'factuur(?:nummer)?',
  'volgnummer',
  'referentie',
  'postcode',
  'kortings(?:code|bon)',
  'actiecode',
  'promotiecode',
  'fout(?:code)?',
  'deurcode',
  'poortcode',
  'totaal',
  'bedrag',
  'prijs',
  // Polish
  'zam[óo]wieni[ae]',
  'faktura',
  'paragon',
  'numer\\s+zam[óo]wienia',
  'kod\\s+(?:pocztowy|rabatowy|promocyjny|zni[żz]kowy|b[łl][ęe]du|do\\s+drzwi|do\\s+bramy|wi-?fi)',
  'kupon',
  'b[łl][ąa]d',
  'suma',
  'kwota',
  'cena',
  // Russian & Ukrainian
  'заказ(?:а|у)?',
  'замовлення',
  'сч[её]т(?:а)?',
  'рахунок',
  'квитанци[яи]',
  'квитанці[яї]',
  'трек(?:-?номер)?',
  'карты?\\s*[*•x]*',
  'картки\\s*[*•x]*',
  'почтовый\\s+индекс',
  'поштовий\\s+індекс',
  'промо-?код',
  'купон',
  "код\\s+(?:ошибки|помилки|заказа|замовлення|домофона|двери|дверей|ворот|воріт|подъезда|під['’]їзду|wi-?fi)",
  'ошибка',
  'помилка',
  'домофон',
  'итого',
  'разом',
  'сумма',
  'сума',
  'цена',
  'ціна',
  'баланс',
  // Swedish
  'best[äa]llning',
  'ordernummer',
  'kvitto',
  'referens(?:nummer)?',
  'postnummer',
  'rabattkod',
  'kampanjkod',
  'felkod',
  'portkod',
  'd[öo]rrkod',
  'totalt',
  'belopp',
  'pris',
  // Turkish
  's[iİ]par[iİ][şs]',
  'makbuz',
  'kargo',
  'tak[iİ]p(?:\\s+kodu)?',
  'referans',
  'posta\\s+kodu',
  '[iİ]nd[iİ]r[iİ]m\\s+kodu',
  'promosyon\\s+kodu',
  'kupon(?:\\s+kodu)?',
  'hata\\s+kodu',
  'kap[ıiI]\\s+kodu',
  'toplam',
  'tutar',
  'f[iİ]yat',
  'bak[iİ]ye',
  // Indonesian
  'pesanan',
  'faktur',
  'tagihan',
  'kwitansi',
  'resi',
  'pelacakan',
  'referensi',
  'kode\\s+(?:pos|promo(?:si)?|kupon|diskon|voucher|error|kesalahan|pintu|gerbang|wi-?fi)',
  'diskon',
  'jumlah',
  'harga',
  // Vietnamese
  '[đd][ơo]n\\s+h[àa]ng',
  'h[óo]a\\s+[đd][ơo]n',
  'v[ậa]n\\s+[đd][ơo]n',
  'm[ãa]\\s+(?:b[ưu]u\\s+(?:ch[íi]nh|[đd]i[ệe]n)|gi[ảa]m\\s+gi[áa]|khuy[ếe]n\\s+m[ãa]i|ưu\\s+[đd][ãa]i|[đd][ơo]n\\s+h[àa]ng|v[ậa]n\\s+[đd][ơo]n|l[ỗo]i|c[ửu]a|c[ổo]ng|wi-?fi)',
  't[ổo]ng(?:\\s+c[ộo]ng)?',
  's[ốo]\\s+ti[ềe]n',
  // Arabic
  '(?:رقم\\s+)?(?:ال)?طلب',
  '(?:رقم\\s+)?(?:ال)?فاتورة',
  'إيصال',
  'تتبع',
  '(?:ال)?مرجع',
  'بطاقة\\s+تنتهي\\s+بـ?',
  '(?:ال)?رمز\\s+(?:ال)?(?:بريدي|خصم|ترويجي|خطأ|باب)',
  '[كک]ود\\s+(?:ال)?(?:خصم|تخفيض|ترويجي|خطأ|واي\\s*فاي)',
  'كوبون',
  'قسيمة',
  'خطأ',
  'الإجمالي',
  'المبلغ',
  'السعر',
  'الرصيد',
  // Hindi
  'ऑर्डर',
  'इनवॉइस',
  'रसीद',
  'ट्रैकिंग',
  'संदर्भ',
  'कार्ड\\s+(?:के\\s+)?अंतिम',
  'पिन\\s*कोड',
  'डाक\\s*कोड',
  'प्रोमो\\s*कोड',
  'कूपन(?:\\s*कोड)?',
  'छूट\\s*कोड',
  'वाउचर',
  'त्रुटि\\s*कोड',
  'एरर\\s*कोड',
  'वाई-?फाई\\s*(?:कोड|पासवर्ड)',
  'कुल',
  'राशि',
  'कीमत',
];

const NON_OTP_PREFIX_UNBOUNDED = [
  '订单号?',
  '訂單號?',
  '发票',
  '發票',
  '运单号?',
  '運單號?',
  '尾号',
  '尾號',
  '邮编',
  '郵編',
  '邮政编码',
  '郵遞區號',
  '优惠码',
  '優惠碼',
  '折扣码',
  '折扣碼',
  '促销码',
  '促銷碼',
  '错误码',
  '錯誤碼',
  '错误代码',
  '錯誤代碼',
  '门禁密码',
  '門禁密碼',
  '总计',
  '總計',
  '合计',
  '合計',
  '金额',
  '金額',
  '注文番号',
  '請求書',
  '追跡番号',
  '末尾',
  '郵便番号',
  'クーポン(?:コード)?',
  '割引コード',
  'プロモコード',
  'エラーコード',
  '残高',
  '주문번호',
  '송장번호',
  '운송장',
  '끝자리',
  '우편번호',
  '할인\\s*코드',
  '프로모션\\s*코드',
  '쿠폰(?:\\s*코드)?',
  '오류\\s*코드',
  '에러\\s*코드',
  '현관\\s*비밀번호',
  '총액',
  '합계',
  '금액',
  '잔액',
  'หมายเลขคำสั่งซื้อ',
  'รหัสคำสั่งซื้อ',
  'เลขพัสดุ',
  'ลงท้ายด้วย',
  'รหัสอ้างอิง',
  'เลขที่อ้างอิง',
  'รหัสไปรษณีย์',
  'รหัสส่วนลด',
  'รหัสโปรโมชั่น',
  'รหัสคูปอง',
  'โค้ดส่วนลด',
  'รหัสข้อผิดพลาด',
  'รหัสประตู',
  'ยอดรวม',
  'จำนวนเงิน',
];

const NON_OTP_PREFIX_RE = new RegExp(
  `(?:${WB_L}(?:${NON_OTP_PREFIX_BOUNDED.join('|')})${WB_R}|(?:${NON_OTP_PREFIX_UNBOUNDED.join('|')}))\\s*(?:(?:#|no\\.?|num\\.?|id|n[º°]\\.?|№)\\s*)?[:=\\-：]?\\s*$`,
  'iu',
);
const COLON_EXCLUDED_BEFORE_RE = new RegExp(
  `(?:${WB_L}(?:${NON_OTP_PREFIX_BOUNDED.join('|')}|time|date|at|https?|mailto|tel|ftp)${WB_R}|(?:${NON_OTP_PREFIX_UNBOUNDED.join('|')}))`,
  'iu',
);
const PROMO_DISCOUNT_BEFORE_RE = new RegExp(
  `(?:${WB_L}(?:(?:\\d+\\s*%|[$€£¥₹]\\s*\\d+)\\s+off|off\\s+(?:your\\s+)?(?:first\\s+|next\\s+)?(?:order|purchase|cart|booking|subscription|plan)|save\\s+(?:\\d+\\s*%|[$€£¥₹]\\s*\\d+)|promo(?:tional)?\\s+offer|discount\\s+on|\\d+\\s*%\\s+de\\s+(?:desconto|descuento|r[ée]duction)|(?:desconto|descuento|r[ée]duction)\\s+de\\s+\\d+\\s*%|\\d+\\s*%\\s+(?:rabatt|korting|rabatu|zni[żz]ki|di\\s+sconto)|sconto\\s+del\\s+\\d+\\s*%|(?:скидк[ауи]|знижк[ауи])\\s+\\d+\\s*%|%?\\s*\\d+\\s*%?\\s+[iİ]nd[iİ]r[iİ]m|diskon\\s+\\d+\\s*%|gi[ảa]m\\s+\\d+\\s*%|خصم\\s+\\d+\\s*%|\\d+\\s*%\\s*(?:की\\s+)?छूट)${WB_R}|(?:满\\d+减\\d+|立减\\d+|優惠\\d+%|割引|\\d+%\\s*(?:オフ|할인|ส่วนลด)|ลด\\s*\\d+\\s*%))`,
  'iu',
);
const PROMO_DISCOUNT_AFTER_RE = new RegExp(
  `(?:${WB_L}(?:for\\s+(?:\\d+\\s*%|[$€£¥₹]\\s*\\d+)\\s+off|to\\s+(?:get|save)\\s+(?:\\d+\\s*%|[$€£¥₹]\\s*\\d+)|off\\s+(?:your\\s+)?(?:first\\s+|next\\s+)?(?:order|purchase|cart)|(?:para|de)\\s+\\d+\\s*%\\s+de\\s+(?:desconto|descuento)|pour\\s+\\d+\\s*%\\s+de\\s+r[ée]duction|f[üu]r\\s+\\d+\\s*%\\s+rabatt|per\\s+\\d+\\s*%\\s+di\\s+sconto|voor\\s+\\d+\\s*%\\s+korting|na\\s+\\d+\\s*%\\s+(?:rabatu|zni[żz]ki)|для\\s+скидки\\s+\\d+\\s*%|для\\s+знижки\\s+\\d+\\s*%|f[öo]r\\s+\\d+\\s*%\\s+rabatt|untuk\\s+diskon\\s+\\d+\\s*%|để\\s+giảm\\s+\\d+\\s*%|لخصم\\s+\\d+\\s*%)${WB_R}|(?:享\\d+折|\\d+%\\s*(?:オフ|할인|ส่วนลด)|ลด\\s*\\d+\\s*%))`,
  'iu',
);
const AUTH_RESET_CONTEXT = unicodeWordRegex(
  [
    'password\\s+reset',
    'reset(?:\\s+your)?(?:\\s+[a-z0-9.-]+){0,3}\\s+password',
    'account\\s+recovery',
    'identity\\s+verification',
    'verify\\s+your\\s+(?:account|identity|email|phone)',
    'redefini[çc][ãa]o\\s+de\\s+senha',
    'redefinir\\s+(?:a\\s+)?(?:sua\\s+)?senha',
    'recupera[çc][ãa]o\\s+de\\s+conta',
    'verifica[çc][ãa]o\\s+de\\s+identidade',
    'confirmar\\s+(?:a\\s+)?sua\\s+identidade',
    'restablecimiento\\s+de\\s+contrase[ñn]a',
    'restablecer\\s+(?:tu|su)\\s+contrase[ñn]a',
    'recuperaci[óo]n\\s+de\\s+cuenta',
    'verificaci[óo]n\\s+de\\s+identidad',
    'r[ée]initialisation\\s+(?:de|du)\\s+mot\\s+de\\s+passe',
    'r[ée]initialiser\\s+votre\\s+mot\\s+de\\s+passe',
    'r[ée]cup[ée]ration\\s+de\\s+compte',
    "v[ée]rification\\s+d['’]identit[ée]",
    'passwort\\s+zur[üu]cksetzen',
    'kontowiederherstellung',
    'identit[äa]tspr[üu]fung',
    'reimpostazione\\s+(?:della\\s+)?password',
    'reimposta\\s+(?:la\\s+tua\\s+)?password',
    "recupero\\s+(?:dell['’])?account",
    "verifica\\s+(?:dell['’])?identit[àa]",
    'wachtwoord\\s+opnieuw\\s+instellen',
    'account\\s+herstellen',
    'identiteitsverificatie',
    'resetowanie\\s+has[łl]a',
    'odzyskiwanie\\s+konta',
    'weryfikacja\\s+to[żz]samo[śs]ci',
    'сброс\\s+пароля',
    'восстановление\\s+аккаунта',
    'подтверждение\\s+личности',
    'скидання\\s+пароля',
    'відновлення\\s+облікового\\s+запису',
    'підтвердження\\s+особи',
    '[åa]terst[äa]llning\\s+av\\s+l[öo]senord',
    'konto[åa]terst[äa]llning',
    'identitetsverifiering',
    '[şs][iİ]fre\\s+s[ıiI]f[ıiI]rlama',
    'hesap\\s+kurtarma',
    'k[iİ]ml[iİ]k\\s+do[ğg]rulama',
    'reset\\s+kata\\s+sandi',
    'pemulihan\\s+akun',
    'verifikasi\\s+identitas',
    '[đd][ặa]t\\s+l[ạa]i\\s+m[ậâ]t\\s+kh[ẩa]u',
    'kh[ôo]i\\s+ph[ụu]c\\s+t[àa]i\\s+kho[ảa]n',
    'x[áa]c\\s+minh\\s+danh\\s+t[íi]nh',
    'إعادة\\s+تعيين\\s+كلمة\\s+المرور',
    'استرداد\\s+الحساب',
    'التحقق\\s+من\\s+الهوية',
    'पासवर्ड\\s+रीसेट',
    'खाता\\s+पुनर्प्राप्ति',
    'पहचान\\s+सत्यापन',
  ],
  [
    '重置密码',
    '重設密碼',
    '找回密码',
    '找回密碼',
    '身份验证',
    '身分驗證',
    'パスワード(?:の)?リセット',
    'パスワード(?:の)?再設定',
    '本人確認',
    '비밀번호\\s*재설정',
    '계정\\s*복구',
    '본인\\s*확인',
    'รีเซ็ตรหัสผ่าน',
    'กู้คืนบัญชี',
    'ยืนยันตัวตน',
  ],
);
const IS_YOUR_AFTER_RE = new RegExp(
  `^[ \\t]+(?:is[ \\t]+your|[ée][ \\t]+(?:o[ \\t]+)?(?:seu|sua)|es[ \\t]+(?:tu|su)|est[ \\t]+votre|ist[ \\t]+(?:ihr|dein)|[èe][ \\t]+il[ \\t]+tuo|is[ \\t]+(?:je|jouw|uw)|to[ \\t]+tw[óo]j|[äa]r[ \\t]+din|adalah[ \\t]+kode|l[àa][ \\t]+m[ãa]|[—-][ \\t]+ваш|هو[ \\t]+(?:رمز|كود))${WB_R}`,
  'iu',
);
const IS_YOUR_NON_OTP_RE = new RegExp(
  `^[ \\t]+(?:is[ \\t]+your|[ée][ \\t]+(?:o[ \\t]+)?(?:seu|sua)|es[ \\t]+(?:tu|su)|est[ \\t]+votre|ist[ \\t]+(?:ihr|dein)|[èe][ \\t]+il[ \\t]+tuo|is[ \\t]+(?:je|jouw|uw)|to[ \\t]+tw[óo]j|[äa]r[ \\t]+din|[—-][ \\t]+ваш)[ \\t]+(?:new[ \\t]+|novo[ \\t]+|nuevo[ \\t]+|nouveau[ \\t]+)?(?:order|invoice|ticket|case|tracking|receipt|ref(?:erence)?|account|routing|balance|total|subtotal|amount|price|fee|cost|zip|postal|area|promo|coupon|discount|referral|voucher|gift|invite|confirmation[ \\t]+number|phone|member(?:ship)?|customer|policy|claim|room|flight|gate|seat|year|pedido|fatura|cupom|orden|factura|commande|facture|bestellung|rechnung|ordine|fattura|bestelling|factuur|zam[óo]wienie|заказ|замовлення|sipari[şs]|pesanan)${WB_R}`,
  'iu',
);
const TRUNCATED_IS_YOUR_END_RE =
  /^(?:[ \t]+is(?:[ \t]+y(?:o(?:u(?:r)?)?)?)?)?(?:\.{1,3}|\u2026)?\s*$/i;

export function isOtpCode(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Z0-9]{4,8}$/.test(value) &&
    /\d/.test(value)
  );
}

function spans(text: string, pattern: RegExp): Span[] {
  const found: Span[] = [];
  for (const match of text.matchAll(pattern)) {
    found.push({ start: match.index, end: match.index + match[0].length });
  }
  return found;
}

function localPhoneSpans(text: string): Span[] {
  const found: Span[] = [];
  for (const match of text.matchAll(LOCAL_PHONE_CONTEXT)) {
    const number = match[1];
    if (!number) continue;
    const end = match.index + match[0].length;
    found.push({ start: end - number.length, end });
  }
  return found;
}

function sameLineBefore(text: string, start: number, maxLen = 40): string {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  return text.slice(Math.max(lineStart, start - maxLen), start);
}

function sameLineAfter(text: string, end: number, maxLen = 24): string {
  const nextNl = text.indexOf('\n', end);
  const lineEnd = nextNl === -1 ? text.length : nextNl;
  return text.slice(end, Math.min(lineEnd, end + maxLen));
}

function isExcludedByContext(
  text: string,
  start: number,
  end: number,
  code: string,
  rawMatch: string,
): boolean {
  const before = sameLineBefore(text, start);
  const after = sameLineAfter(text, end);

  if (CURRENCY_PREFIX_RE.test(before)) return true;
  if (CNPJ_BRANCH_BEFORE_RE.test(before)) return true;
  if (CURRENCY_OR_UNIT_SUFFIX_RE.test(after)) return true;
  if (/^\.\d{2}\b/.test(after) && DECIMAL_PRICE_BEFORE_RE.test(before)) {
    return true;
  }

  if (
    (rawMatch.includes('-') || /^\d+$/.test(rawMatch)) &&
    RANGE_UNIT_SUFFIX_RE.test(after)
  ) {
    return true;
  }
  if (/^\d{2}-\d{2}$/.test(rawMatch)) {
    if (!SHORT_HYPHEN_OTP_PREFIX_RE.test(before)) {
      return true;
    }
  }

  if (
    /^\d{5}$/.test(code) &&
    (US_STATE_ZIP_BEFORE_RE.test(before) ||
      US_STATE_ZIP_COMMA_BEFORE_RE.test(before))
  ) {
    return true;
  }

  if (
    /^(?:19|20)\d{2}$/.test(code) &&
    (COPYRIGHT_OR_DATE_YEAR_RE.test(before) ||
      CORP_SUFFIX_YEAR_RE.test(before) ||
      NUMERIC_DATE_BEFORE_YEAR_RE.test(before) ||
      NUMERIC_DATE_AFTER_YEAR_RE.test(after) ||
      YEAR_SUFFIX_AFTER_RE.test(after))
  ) {
    return true;
  }

  if (NON_OTP_PREFIX_RE.test(before)) return true;

  const promoBefore = sameLineBefore(text, start, 72);
  const promoAfter = sameLineAfter(text, end, 48);
  if (
    PROMO_DISCOUNT_BEFORE_RE.test(promoBefore) ||
    PROMO_DISCOUNT_AFTER_RE.test(promoAfter)
  ) {
    return true;
  }

  return false;
}

function numericCandidates(text: string): Candidate[] {
  const found: Candidate[] = [];
  const usedSpans: Span[] = [];
  for (const match of text.matchAll(CANDIDATE)) {
    const start = match.index;
    const end = start + match[0].length;
    const separated = `${match[1] ?? ''}${match[2] ?? ''}${match[3] ?? ''}${match[4] ?? ''}${match[5] ?? ''}${match[7] ?? ''}${match[8] ?? ''}${match[9] ?? ''}${match[10] ?? ''}`;
    const code = match[11] ?? separated;
    if (code.length < 4 || code.length > 8) continue;
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'numeric' });
    usedSpans.push({ start, end });
  }
  for (const match of text.matchAll(SPACED_SINGLE_DIGITS)) {
    const start = match.index;
    const end = start + match[0].length;
    if (usedSpans.some((span) => start < span.end && end > span.start)) {
      continue;
    }
    const code = (match[1] ?? '').replace(/ /g, '');
    if (code.length < 4 || code.length > 8) continue;
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'spaced' });
  }
  return found;
}

function isValidAlnum(code: string): boolean {
  if (!/[A-Z]/.test(code) || !/\d/.test(code)) return false;
  if (NON_OTP_ALNUM.test(code) || TECH_ALNUM.test(code)) return false;
  return true;
}

function alnumCandidates(text: string): Candidate[] {
  const found: Candidate[] = [];
  const usedSpans: Span[] = [];
  for (const match of text.matchAll(ALNUM_HYPHEN)) {
    const code = `${match[1] ?? ''}${match[2] ?? ''}`;
    if (code.length < 4 || code.length > 8 || !isValidAlnum(code)) continue;
    const start = match.index;
    const end = start + match[0].length;
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'alnum' });
    usedSpans.push({ start, end });
  }
  for (const match of text.matchAll(ALNUM_SPACE)) {
    const left = match[1] ?? '';
    const right = match[2] ?? '';
    const code = `${left}${right}`;
    // Require both halves to mix letters and digits so "CODE 1234" isn't glued.
    const bothMixed =
      /[A-Z]/.test(left) &&
      /\d/.test(left) &&
      /[A-Z]/.test(right) &&
      /\d/.test(right);
    if (
      !bothMixed ||
      code.length < 6 ||
      code.length > 8 ||
      !isValidAlnum(code)
    ) {
      continue;
    }
    const start = match.index;
    const end = start + match[0].length;
    if (usedSpans.some((span) => start < span.end && end > span.start)) {
      continue;
    }
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'alnum' });
    usedSpans.push({ start, end });
  }
  for (const match of text.matchAll(ALNUM_PLAIN)) {
    const code = match[1] ?? '';
    if (code.length < 4 || code.length > 8 || !isValidAlnum(code)) continue;
    const start = match.index;
    const end = start + match[0].length;
    if (usedSpans.some((span) => start >= span.start && end <= span.end)) {
      continue;
    }
    if (isExcludedByContext(text, start, end, code, match[0])) continue;
    found.push({ code, start, end, kind: 'alnum' });
  }
  return found;
}

function gap(
  start: number,
  end: number,
  otherStart: number,
  otherEnd: number,
): number {
  if (end < otherStart) return otherStart - end;
  if (otherEnd < start) return start - otherEnd;
  return 0;
}

function closestCode(
  text: string,
  found: Candidate[],
  urlSpans: readonly Span[] = [],
): string | null {
  if (found.length === 0) return null;
  const keywords = [
    ...spans(text, ASCII_KEYWORD),
    ...spans(text, OTHER_KEYWORD),
  ].filter((kw) => !urlSpans.some((u) => kw.start < u.end && kw.end > u.start));
  if (keywords.length === 0) return null;

  const isSingleCandidate = found.length === 1;
  let best: {
    code: string;
    distance: number;
    after: boolean;
    numeric: boolean;
  } | null = null;

  for (const candidate of found) {
    const limit =
      candidate.kind === 'numeric' && isSingleCandidate
        ? LONE_KEYWORD_DISTANCE
        : MAX_KEYWORD_DISTANCE;
    for (const keyword of keywords) {
      const distance = gap(
        candidate.start,
        candidate.end,
        keyword.start,
        keyword.end,
      );
      if (distance > limit) continue;
      const after = candidate.start >= keyword.end;
      const numeric = candidate.kind !== 'alnum';
      if (
        best === null ||
        distance < best.distance ||
        (distance === best.distance && numeric && !best.numeric) ||
        (distance === best.distance &&
          numeric === best.numeric &&
          after &&
          !best.after)
      ) {
        best = { code: candidate.code, distance, after, numeric };
      }
    }
  }
  return best?.code ?? null;
}

function colonFallback(text: string, found: Candidate[]): string | null {
  const plainNumeric = found.filter((c) => c.kind === 'numeric');
  if (text.length > 120 || plainNumeric.length !== 1) return null;
  const only = plainNumeric[0];
  if (!only) return null;

  let searchFrom = only.start - 1;
  while (searchFrom >= 0) {
    const colon = Math.max(
      text.lastIndexOf(':', searchFrom),
      text.lastIndexOf('：', searchFrom),
    );
    if (colon === -1 || only.start - colon > 30) return null;
    const prev = text[colon - 1] ?? '';
    const next = text[colon + 1] ?? '';
    if (/\d/.test(prev) && /\d/.test(next)) {
      searchFrom = colon - 1;
      continue;
    }
    const between = text.slice(colon + 1, only.start);
    if (/[.!?$€£¥₹₩₽₴₺฿₫]/.test(between)) return null;
    const beforeColon = sameLineBefore(text, colon, 32);
    if (COLON_EXCLUDED_BEFORE_RE.test(beforeColon)) return null;
    return only.code;
  }
  return null;
}

function truncatedAuthFallback(
  text: string,
  found: Candidate[],
  urlSpans: readonly Span[],
): string | null {
  const plainNumeric = found.filter((c) => c.kind === 'numeric');
  if (plainNumeric.length !== 1) return null;
  const only = plainNumeric[0];
  if (!only) return null;

  const contexts = spans(text, AUTH_RESET_CONTEXT).filter(
    (ctx) => !urlSpans.some((u) => ctx.start < u.end && ctx.end > u.start),
  );
  if (contexts.length === 0) return null;

  const after = text.slice(only.end);
  if (IS_YOUR_AFTER_RE.test(after) && !IS_YOUR_NON_OTP_RE.test(after)) {
    return only.code;
  }
  if (TRUNCATED_IS_YOUR_END_RE.test(after)) {
    const before = sameLineBefore(text, only.start, 40);
    const atSentenceStart =
      before.trim().length === 0 || /[.!?]\s*$/.test(before);
    const nearContext = contexts.some(
      (ctx) => only.start >= ctx.end && only.start - ctx.end <= 80,
    );
    if (atSentenceStart && nearContext) {
      return only.code;
    }
  }
  return null;
}

function normalizeDigitsAndChars(text: string): string {
  return text
    .replace(
      /[\u200B-\u200F\u061C\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u00AD]/g,
      '',
    )
    .replace(/[\u2010-\u2015\u2212\uFF0D]/g, '-')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\uFF10-\uFF19]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
    )
    .replace(/[\uFF21-\uFF3A]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
    )
    .replace(/[\u0660-\u0669]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x0630),
    )
    .replace(/[\u06F0-\u06F9]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0x06c0),
    );
}

export function explainCode(text: string): {
  code: string | null;
  candidates: string[];
} {
  // Preserve newlines so codes on one line never merge with numbers on the next.
  const linePreserved = normalizeDigitsAndChars(text)
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .trim();
  if (!linePreserved) return { code: null, candidates: [] };

  const urlSpans = spans(linePreserved, URL_SPAN);
  const excludedSpans = [
    ...urlSpans,
    ...spans(linePreserved, PHONE),
    ...localPhoneSpans(linePreserved),
  ];
  const notExcluded = (candidate: Candidate): boolean =>
    !excludedSpans.some(
      (span) => candidate.start < span.end && candidate.end > span.start,
    );

  const numeric = numericCandidates(linePreserved).filter(notExcluded);
  const alnum = alnumCandidates(linePreserved).filter(notExcluded);
  const all = [...numeric, ...alnum];

  const unique: string[] = [];
  for (const candidate of all) {
    if (!unique.includes(candidate.code)) unique.push(candidate.code);
  }

  const code =
    closestCode(linePreserved, all, urlSpans) ??
    colonFallback(linePreserved, numeric) ??
    truncatedAuthFallback(linePreserved, numeric, urlSpans);
  return {
    code,
    candidates: unique,
  };
}

export function extractCode(text: string): string | null {
  return explainCode(text).code;
}
