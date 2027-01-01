import {
  deepActive,
  getRootNodeSafe,
  isElementDisabled,
  isInert,
  isVisible,
  shadowHostOf,
} from './dom-utils';
import { isOtpCode } from './extract-code';

const WB_L = '(?<![\\p{L}\\p{N}\\p{M}])';
const WB_R = '(?![\\p{L}\\p{N}\\p{M}])';

function unicodeWordRegex(
  boundedTerms: readonly string[],
  unboundedTerms: readonly string[] = [],
  flags = 'iu',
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

const HARD_REJECT = unicodeWordRegex(
  [
    // English
    'cvv',
    'cvc',
    'csc',
    'card\\s*(?:number|no|num|code|security|cvv|cvc|expir[\\p{L}\\p{N}]*|holder|name)',
    'credit\\s+card',
    'debit\\s+card',
    'payment\\s+card',
    'expir(?:y|ation)\\s*(?:date|month|year)?',
    'cc\\s+exp',
    'exp\\s*(?:date|month|year)',
    'zip(?:\\s+code)?',
    'postal(?:\\s+code)?',
    'ssn',
    'social\\s+security',
    'routing(?:\\s+number)?',
    'account\\s+number',
    'promo(?:\\s+code)?',
    'coupon(?:\\s+code)?',
    'discount(?:\\s+code)?',
    'referral(?:\\s+code)?',
    'voucher(?:\\s+code)?',
    'po\\s+box',
    // Portuguese
    'cart[ãa]o\\s+de\\s+(?:cr[ée]dito|d[ée]bito)',
    'n[úu]mero\\s+do\\s+cart[ãa]o',
    'c[óo]digo\\s+de\\s+seguran[çc]a\\s+do\\s+cart[ãa]o',
    'validade\\s+do\\s+cart[ãa]o',
    'data\\s+de\\s+validade',
    'cep',
    'c[óo]digo\\s+postal',
    'cpf',
    'cnpj',
    'nif',
    'cupom(?:\\s+de\\s+desconto)?',
    'cup[ãa]o',
    'c[óo]digo\\s+(?:promocional|de\\s+desconto)',
    'desconto',
    'vale\\s*presente',
    'caixa\\s+postal',
    // Spanish
    'tarjeta\\s+de\\s+(?:cr[ée]dito|d[ée]bito)',
    'n[úu]mero\\s+de\\s+tarjeta',
    'c[óo]digo\\s+de\\s+seguridad\\s+de\\s+(?:la\\s+)?tarjeta',
    'fecha\\s+de\\s+(?:caducidad|vencimiento|expiraci[óo]n)',
    'dni',
    'nie',
    'curp',
    'rfc',
    'cuit',
    'cup[óo]n(?:\\s+de\\s+descuento)?',
    'c[óo]digo\\s+de\\s+descuento',
    'descuento',
    'apartado\\s+postal',
    // French
    'carte\\s+(?:de\\s+cr[ée]dit|de\\s+d[ée]bit|bancaire)',
    'num[ée]ro\\s+de\\s+carte',
    'cryptogramme',
    "date\\s+d['’]expiration",
    'code\\s+postal',
    'code\\s+(?:promo(?:tionnel)?|de\\s+r[ée]duction|cadeau|parrainage)',
    'bon\\s+de\\s+r[ée]duction',
    'bo[îi]te\\s+postale',
    'num[ée]ro\\s+de\\s+s[ée]curit[ée]\\s+sociale',
    'num[ée]ro\\s+de\\s+compte',
    // German
    'kreditkarte',
    'debitkarte',
    'kartennummer',
    'pr[üu]fziffer',
    'sicherheitscode\\s+(?:der\\s+)?karte',
    'ablaufdatum',
    'g[üu]ltig\\s+bis',
    'plz',
    'postleitzahl',
    'gutschein(?:\\s*code)?',
    'rabatt(?:\\s*code)?',
    'aktionscode',
    'promocode',
    'kontonummer',
    'iban',
    'steuernummer',
    'postfach',
    // Italian
    'carta\\s+di\\s+(?:credito|debito)',
    'numero\\s+(?:di\\s+|della\\s+)?carta',
    'data\\s+di\\s+scadenza',
    'codice\\s+postale',
    'cap',
    'codice\\s+fiscale',
    'partita\\s+iva',
    'codice\\s+(?:sconto|promo(?:zionale)?|coupon)',
    'buono\\s+sconto',
    'casella\\s+postale',
    // Dutch
    'creditcard',
    'kaartnummer',
    'vervaldatum',
    'postcode',
    'bsn',
    'kortings(?:code|bon)',
    'actiecode',
    'promotiecode',
    'waardebon',
    'cadeaubon',
    'rekeningnummer',
    'postbus',
    // Polish
    'karta\\s+(?:kredytowa|debetowa|p[łl]atnicza)',
    'numer\\s+karty',
    'data\\s+wa[żz]no[śs]ci',
    'kod\\s+pocztowy',
    'pesel',
    'nip',
    'kod\\s+(?:rabatowy|promocyjny|zni[żz]kowy)',
    'kupon',
    'numer\\s+konta',
    // Russian & Ukrainian
    'номер\\s+карт(?:ы|ки|и)',
    'кредитн(?:ая|а)\\s+карт(?:а|ка)',
    'дебетов(?:ая|а)\\s+карт(?:а|ка)',
    'срок\\s+действия',
    'термін\\s+дії',
    'почтов(?:ый|ий)\\s+индекс',
    'поштовий\\s+індекс',
    'индекс',
    'індекс',
    'промо\\s*код',
    'купон',
    'скидк[аи]',
    'знижк[аи]',
    'инн',
    'іпн',
    'снилс',
    'номер\\s+(?:сч[её]та|рахунку)',
    // Swedish
    'kreditkort',
    'betalkort',
    'kortnummer',
    'utg[åa]ngsdatum',
    'giltighetstid',
    'postnummer',
    'personnummer',
    'rabattkod',
    'kampanjkod',
    'presentkort',
    'kupong',
    'kontonummer',
    // Turkish
    'kred[iİ]\\s+kart[ıiI]',
    'banka\\s+kart[ıiI]',
    'kart\\s+numaras[ıiI]',
    'son\\s+kullanma\\s+tar[iİ]h[iİ]',
    'posta\\s+kodu',
    'tc\\s*k[iİ]ml[iİ]k',
    '[iİ]nd[iİ]r[iİ]m\\s+kodu',
    'promosyon\\s+kodu',
    'kupon(?:\\s+kodu)?',
    'kampanya\\s+kodu',
    'hesap\\s+numaras[ıiI]',
    // Indonesian
    'kartu\\s+(?:kredit|debit)',
    'nomor\\s+kartu',
    'tanggal\\s+kedaluwarsa',
    'masa\\s+berlaku',
    'kode\\s+pos',
    'nik',
    'npwp',
    'kode\\s+(?:promo(?:si)?|kupon|diskon|voucher)',
    'nomor\\s+rekening',
    // Vietnamese
    'th[ẻe]\\s+(?:t[íi]n\\s+d[ụu]ng|ghi\\s+n[ợo])',
    's[ốo]\\s+th[ẻe]',
    'ng[àa]y\\s+h[ếe]t\\s+h[ạa]n',
    'm[ãa]\\s+b[ưu]u\\s+(?:ch[íi]nh|[đd]i[ệe]n)',
    'm[ãa]\\s+(?:gi[ảa]m\\s+gi[áa]|khuy[ếe]n\\s+m[ãa]i|ưu\\s+[đd][ãa]i)',
    's[ốo]\\s+t[àa]i\\s+kho[ảa]n',
    'cccd',
    'cmnd',
    // Arabic
    'بطاقة\\s+(?:ال)?(?:ائتمان|خصم|دفع)',
    'رقم\\s+(?:ال)?بطاقة',
    'تاريخ\\s+(?:ال)?انتهاء',
    '(?:ال)?رمز\\s+(?:ال)?بريدي',
    'كود\\s+(?:ال)?(?:خصم|تخفيض|ترويجي)',
    'رمز\\s+(?:ال)?(?:خصم|ترويجي)',
    'كوبون',
    'قسيمة',
    'رقم\\s+(?:ال)?حساب',
    'صندوق\\s+(?:ال)?بريد',
    // Hindi
    'क्रेडिट\\s*कार्ड',
    'डेबिट\\s*कार्ड',
    'कार्ड\\s*(?:नंबर|संख्या)',
    'समाप्ति\\s*तिथि',
    'पिन\\s*कोड',
    'डाक\\s*कोड',
    'प्रोमो\\s*कोड',
    'कूपन(?:\\s*कोड)?',
    'छूट\\s*कोड',
    'वाउचर',
    'खाता\\s*संख्या',
    'आधार',
    'पैन',
  ],
  [
    // Chinese
    '信用卡',
    '借记卡',
    '借記卡',
    '卡号',
    '卡號',
    '有效期',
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
    '优惠券',
    '優惠券',
    '银行账号',
    '銀行帳號',
    '身份证号',
    '身分證字號',
    // Japanese
    'クレジットカード',
    'デビットカード',
    'カード番号',
    '有効期限',
    '郵便番号',
    'クーポン',
    'プロモコード',
    '割引コード',
    '口座番号',
    'マイナンバー',
    // Korean
    '신용카드',
    '체크카드',
    '카드\\s*번호',
    '유효\\s*기간',
    '우편\\s*번호',
    '쿠폰',
    '프로모션\\s*코드',
    '할인\\s*코드',
    '계좌\\s*번호',
    '주민등록번호',
    // Thai
    'บัตรเครดิต',
    'บัตรเดบิต',
    'หมายเลขบัตร',
    'วันหมดอายุ',
    'รหัสไปรษณีย์',
    'รหัสส่วนลด',
    'รหัสโปรโมชั่น',
    'รหัสคูปอง',
    'โค้ดส่วนลด',
    'คูปอง',
    'เลขที่บัญชี',
    'เลขบัตรประชาชน',
  ],
);

const CONTACT_REJECT = unicodeWordRegex(
  [
    'phone',
    'mobile',
    'tel(?:ephone)?',
    'e[-\\s]?mail',
    'telefone',
    'celular',
    'telem[óo]vel',
    'correio\\s+eletr[ôo]nico',
    'tel[ée]fono',
    'm[óo]vil',
    'correo(?:\\s+electr[óo]nico)?',
    't[ée]l[ée]phone',
    'portable',
    'courriel',
    'adresse\\s+mail',
    'telefon(?:nummer)?',
    'handy(?:nummer)?',
    'mobil(?:nummer)?',
    'rufnummer',
    'telefono',
    'cellulare',
    'posta\\s+elettronica',
    'telefoon(?:nummer)?',
    'mobiel',
    'telefon(?:u)?',
    'kom[óo]rka',
    'телефон(?:[ау])?',
    'мобильный',
    'мобільний',
    'почта',
    'пошта',
    'e[-\\s]?post',
    'e[-\\s]?posta',
    'cep',
    'telepon',
    'ponsel',
    'surel',
    '[đd]i[ệe]n\\s+tho[ạa]i',
    'di\\s+[đd][ộo]ng',
    'th[ưư]\\s+[đd]i[ệe]n\\s+t[ửu]',
    '(?:ال)?هاتف',
    '(?:ال)?جوال',
    'موبايل',
    '(?:ال)?بريد(?:\\s+الإلكتروني)?',
    'फ़ोन',
    'फोन',
    'मोबाइल',
    'ई[-\\s]?मेल',
  ],
  [
    '手机号?',
    '手機號?',
    '电话',
    '電話',
    '邮箱',
    '郵箱',
    '电子邮箱',
    '電子郵件',
    '電郵',
    '信箱',
    '電話番号',
    '携帯',
    'メール(?:アドレス)?',
    '전화번호',
    '휴대폰',
    '핸드폰',
    '이메일',
    'โทรศัพท์',
    'เบอร์โทร',
    'มือถือ',
    'อีเมล',
  ],
);

const STRONG_OTP_BOUNDED = [
  // English
  'otp',
  'one[-\\s]?time',
  'passcode',
  'verification\\s+code',
  'security\\s+code',
  'login\\s+code',
  'sign[-\\s]?in\\s+code',
  'access\\s+code',
  'auth(?:entication)?\\s+code',
  '2fa',
  'mfa',
  'sms\\s+code',
  'confirm(?:ation)?\\s+code',
  // Portuguese
  'c[óo]digo\\s+(?:de\\s+)?(?:verifica[çc][ãa]o|seguran[çc]a|acesso|confirma[çc][ãa]o|autentica[çc][ãa]o|login|entrada|valida[çc][ãa]o|uso\\s+[úu]nico|[úu]nico|tempor[áa]rio|sms|2fa|enviado)',
  'senha\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|tempor[áa]ria|descart[áa]vel)',
  'palavra[-\\s]?passe\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|tempor[áa]ria|descart[áa]vel)',
  // Spanish
  'c[óo]digo\\s+(?:de\\s+)?(?:verificaci[óo]n|seguridad|acceso|confirmaci[óo]n|autenticaci[óo]n|inicio\\s+de\\s+sesi[óo]n|validaci[óo]n|uso\\s+[úu]nico|[úu]nico|temporal)',
  'clave\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|temporal|de\\s+verificaci[óo]n|de\\s+acceso|de\\s+seguridad|din[áa]mica)',
  'contrase[ñn]a\\s+(?:[úu]nica|de\\s+un\\s+solo\\s+uso|de\\s+uso\\s+[úu]nico|temporal)',
  // French
  "code\\s+(?:de\\s+(?:v[ée]rification|s[ée]curit[ée]|confirmation|connexion|validation)|d['’](?:acc[èe]s|authentification)|[àa]\\s+usage\\s+unique|unique|temporaire|sms|envoy[ée])",
  'mot\\s+de\\s+passe\\s+(?:[àa]\\s+usage\\s+unique|unique|temporaire)',
  // German
  '(?:best[äa]tigungs|sicherheits|verifizierungs|verifikations|anmelde|zugangs|einmal|pr[üu]f|freischalt|aktivierungs|authentifizierungs|login|sms)[-\\s]?(?:code|passwort|kennwort|pin)',
  'einmal(?:passwort|kennwort|code|pin)',
  // Italian
  'codice\\s+(?:di\\s+(?:verifica|sicurezza|accesso|conferma|autenticazione|login)|monouso|temporaneo|univoco|otp|sms|inviato)',
  'password\\s+(?:monouso|usa\\s+e\\s+getta|temporanea)',
  // Dutch
  '(?:verificatie|bevestigings|beveiligings|inlog|toegangs|eenmalige|activatie|authenticatie|controle|sms)[-\\s]?(?:code|wachtwoord|pin)',
  'eenmalig(?:e)?\\s+(?:code|wachtwoord|toegangscode|inlogcode)',
  // Polish
  'kod(?:u)?\\s+(?:weryfikacyjny|bezpiecze[ńn]stwa|dost[ęe]pu|logowania|potwierdzaj[ąa]cy|potwierdzenia|uwierzytelniaj[ąa]cy|jednorazowy|autoryzacyjny|sms)',
  'has[łl]o\\s+(?:jednorazowe|tymczasowe)',
  'jednorazowe\\s+has[łl]o',
  // Russian & Ukrainian
  'код\\s+(?:подтверждения|безопасности|доступа|проверки|входа|авторизации|аутентификации|верификации|из\\s+смс|підтвердження|безпеки|доступу|перевірки|входу|авторизації|аутентифікації|автентифікації|верифікації|з\\s+смс|смс)',
  '(?:одноразовый|проверочный|защитный|временный|одноразовий|перевірочний|захисний|тимчасовий)\\s+(?:код|пароль)',
  'смс[-\\s]?код',
  // Swedish
  '(?:verifierings|bekr[äa]ftelse|s[äa]kerhets|inloggnings|[åa]tkomst|eng[åa]ngs|aktiverings|autentiserings|sms)[-\\s]?(?:kod(?:en)?|l[öo]senord(?:et)?|pin)',
  'eng[åa]ngs(?:kod|l[öo]senord)',
  // Turkish
  '(?:do[ğg]rulama|g[üu]venl[iİ]k|g[iİ]r[iİ][şs]|onay|er[iİ][şs][iİ]m|oturum|tek\\s+kullan[ıiI]ml[ıiI]k|ge[çc][iİ]c[iİ]|sms)\\s*(?:kod(?:u(?:n(?:uz)?u?)?)?|[şs][iİ]fre(?:s[iİ](?:n[iİ](?:z[iİ]?)?)?|n[iİ]z[iİ]?|y[iİ])?)',
  'tek\\s+kullan[ıiI]ml[ıiI]k\\s+(?:[şs][iİ]fre(?:s[iİ](?:n[iİ]z?)?|n[iİ]z[iİ]?|y[iİ])?|parola|kod(?:u(?:n(?:uz)?u?)?)?)',
  // Indonesian
  'kode\\s+(?:verifikasi|keamanan|akses|masuk|login|konfirmasi|otentikasi|autentikasi|otp|sekali\\s+pakai|sementara|sms)',
  '(?:kata\\s+sandi|sandi)\\s+(?:sekali\\s+pakai|sementara)',
  // Vietnamese
  'm[ãa]\\s+(?:x[áa]c\\s+minh|x[áa]c\\s+th[ựư]c|x[áa]c\\s+nh[ậâ]n|b[ảa]o\\s+m[ậâ]t|[đd][ăa]ng\\s+nh[ậâ]p|truy\\s+c[ậâ]p|otp|m[ộo]t\\s+l[ầa]n|t[ạa]m\\s+th[ờo]i|sms)',
  'm[ậâ]t\\s+kh[ẩa]u\\s+(?:m[ộo]t\\s+l[ầa]n|d[ùu]ng\\s+m[ộo]t\\s+l[ầa]n|t[ạa]m\\s+th[ờo]i)',
  // Arabic
  '(?:ال)?رمز\\s+(?:ال)?(?:تحقق|أمان|امان|تأكيد|تاكيد|دخول|وصول|مصادقة|سري|تفعيل|مؤقت)',
  '(?:ال)?رمز\\s+ل?مرة\\s+واحدة',
  '(?:ال)?كود\\s+(?:ال)?(?:تحقق|أمان|امان|تأكيد|تاكيد|دخول|وصول|تفعيل|مصادقة|سري|مؤقت)',
  'كلمة\\s+(?:ال)?(?:مرور|سر)\\s+(?:ل?مرة\\s+واحدة|مؤقتة|المؤقتة)',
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
];

const STRONG_OTP_UNBOUNDED = [
  '验证码',
  '驗證碼',
  '校验码',
  '校驗碼',
  '安全码',
  '安全碼',
  '动态密码',
  '動態密碼',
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
  '访问码',
  '存取碼',
  '認証コード',
  '認証番号',
  '確認コード',
  '確認番号',
  'セキュリティコード',
  'ワンタイムパスワード',
  'ワンタイムコード',
  'パスコード',
  'ログインコード',
  'サインインコード',
  '検証コード',
  'アクセスコード',
  '暗証番号',
  '인증\\s*번호',
  '인증\\s*코드',
  '보안\\s*코드',
  '확인\\s*코드',
  '로그인\\s*코드',
  '액세스\\s*코드',
  '일회용\\s*(?:비밀번호|암호|코드)',
  '패스코드',
  'รหัสยืนยัน',
  'รหัสผ่านครั้งเดียว',
  'รหัสความปลอดภัย',
  'รหัสเข้าสู่ระบบ',
  'รหัสการเข้าถึง',
  'รหัสตรวจสอบ',
  'รหัสผ่านชั่วคราว',
  'รหัสชั่วคราว',
  'รหัส\\s*otp',
];

const FIELD_HINT_EXTRA_BOUNDED = [
  'verification',
  'verify',
  'pin',
  'auth(?:entication)?',
  'code',
  'c[óo]digo',
  'verifica[çc][ãa]o',
  'verificaci[óo]n',
  'verificar',
  'autentica[çc][ãa]o',
  'autenticaci[óo]n',
  'v[ée]rification',
  'v[ée]rifier',
  'authentification',
  'best[äa]tigung',
  'verifizierung',
  'authentifizierung',
  'codice',
  'verifica',
  'verificare',
  'autenticazione',
  'verificatie',
  'bevestiging',
  'authenticatie',
  'kod',
  'weryfikacj[ai]',
  'uwierzytelniani[ae]',
  'код',
  'подтверждени[ея]',
  'підтвердження',
  'проверк[аи]',
  'перевірк[аи]',
  'аутентификаци[яи]',
  'аутентифікаці[яї]',
  'автентифікаці[яї]',
  'verifiering',
  'bekr[äa]ftelse',
  'autentisering',
  'kod(?:u(?:n(?:uz)?u?)?)?',
  'do[ğg]rulama',
  'kode',
  'verifikasi',
  'otentikasi',
  'autentikasi',
  'x[áa]c\\s+minh',
  'x[áa]c\\s+th[ựư]c',
  '(?:ال)?رمز',
  '(?:ال)?كود',
  '(?:ال)?تحقق',
  '(?:ال)?مصادقة',
  'कोड',
  'सत्यापन',
  'प्रमाणीकरण',
];

const FIELD_HINT_EXTRA_UNBOUNDED = ['验证', '驗證', '認証', '인증'];

const FIELD_HINT = unicodeWordRegex(
  [...STRONG_OTP_BOUNDED, ...FIELD_HINT_EXTRA_BOUNDED],
  [...STRONG_OTP_UNBOUNDED, ...FIELD_HINT_EXTRA_UNBOUNDED],
);
const STRONG_OTP_HINT = unicodeWordRegex(
  STRONG_OTP_BOUNDED,
  STRONG_OTP_UNBOUNDED,
);
const DIGIT_BOX_HINT = unicodeWordRegex(
  [
    ...STRONG_OTP_BOUNDED,
    ...FIELD_HINT_EXTRA_BOUNDED,
    'digit',
    'char',
    'd[íi]gito',
    'caractere',
    'car[áa]cter',
    'chiffre',
    'caract[èe]re',
    'ziffer',
    'stelle',
    'zeichen',
    'cifra',
    'cijfer',
    'teken',
    'cyfra',
    'znak',
    'цифр[ауыи]',
    'символ',
    'siffra',
    'tecken',
    'rakam',
    'hane',
    'karakter',
    'angka',
    'ch[ữư]\\s+s[ốo]',
    'k[ýy]\\s+t[ựư]',
    '(?:ال)?رقم',
    '(?:ال)?خانة',
    'अंक',
    'अक्षर',
  ],
  [...STRONG_OTP_UNBOUNDED, '第\\d+位', '桁', '자리', 'หลัก'],
);

const AUTHENTICATOR_APP_REJECT = unicodeWordRegex(
  [
    'authenticator\\s+(?:app|code|device|token)',
    'authentication\\s+app',
    '(?:google|microsoft)\\s+authenticator',
    '(?:from|in|open|check)\\s+(?:your\\s+|an?\\s+)?authenticator',
    'authy',
    'duo\\s+mobile',
    'totp',
    'time[-\\s]?based\\s+one[-\\s]?time',
    'code\\s+generator',
    // Portuguese & Spanish
    '(?:aplicativo|app)\\s+(?:de\\s+)?autentica(?:dor|[çc][ãa]o)',
    '(?:aplicaci[óo]n|app)\\s+(?:de\\s+)?autenticaci[óo]n',
    'autenticador',
    'gerador\\s+de\\s+c[óo]digos?',
    'generador\\s+de\\s+c[óo]digos?',
    // French
    "(?:application|appli)\\s+d['’]authentification",
    'authentificateur',
    'g[ée]n[ée]rateur\\s+de\\s+codes?',
    // German
    'authentifizierungs[-\\s]?app',
    'authenticator[-\\s]?app',
    'code[-\\s]?generator',
    // Italian
    '(?:app|applicazione)\\s+di\\s+autenticazione',
    'autenticatore',
    'generatore\\s+di\\s+codici',
    // Dutch
    'authenticatie[-\\s]?app',
    'codegenerator',
    // Polish
    'aplikacj[aię]\\s+(?:uwierzytelniaj[ąa]c[aąe]|authenticator)',
    'generator\\s+kod[óo]w',
    // Russian & Ukrainian
    'приложени[еяи]\\s+(?:для\\s+)?аутентификации',
    'аутентификатор',
    '(?:додат(?:ок|ку)|застосун(?:ок|ку))\\s+(?:для\\s+)?(?:аутентифікації|автентифікації)',
    'аутентифікатор',
    'автентифікатор',
    'генератор\\s+(?:кодов|кодів)',
    // Swedish
    'autentiseringsapp',
    'kodgenerator',
    // Turkish
    'k[iİ]ml[iİ]k\\s+do[ğg]rulama\\s+uygulamas[ıiI]',
    'do[ğg]rulay[ıiI]c[ıiI]\\s+uygulama',
    'kod\\s+[üu]ret[iİ]c[iİ]',
    // Indonesian
    'aplikasi\\s+(?:autentikator|otentikator|autentikasi)',
    'autentikator',
    'pembuat\\s+kode',
    // Vietnamese
    '[ứu]ng\\s+d[ụu]ng\\s+x[áa]c\\s+th[ựư]c',
    'tr[ìi]nh\\s+x[áa]c\\s+th[ựư]c',
    'tr[ìi]nh\\s+t[ạa]o\\s+m[ãa]',
    // Arabic
    'تطبيق\\s+(?:ال)?مصادقة',
    'المصادق',
    'مولد\\s+(?:ال)?رموز',
    // Hindi
    'प्रमाणक\\s*ऐप',
    'ऑथेंटिकेटर\\s*ऐप',
    'प्रमाणीकरण\\s*ऐप',
    'कोड\\s*जनरेटर',
  ],
  [
    '身份验证器',
    '身份驗證器',
    '验证器应用',
    '驗證器應用程式',
    '动态令牌',
    '動態權杖',
    '谷歌验证器',
    '微软验证器',
    '代码生成器',
    '認証アプリ',
    'オーセンティケーター',
    'コードジェネレーター',
    '인증\\s*앱',
    '인증기',
    '코드\\s*생성기',
    'แอปยืนยันตัวตน',
    'แอปตรวจสอบสิทธิ์',
    'เครื่องมือสร้างรหัส',
  ],
);

const DELIVERED_CHANNEL_HINT = unicodeWordRegex(
  [
    'sms',
    'text\\s+message',
    'e[-\\s]?mail',
    'inbox',
    'phone\\s+number',
    'mobile\\s+number',
    'sent\\s+(?:to|via)',
    // PT/ES
    'mensagem\\s+de\\s+texto',
    'caixa\\s+de\\s+entrada',
    'n[úu]mero\\s+de\\s+(?:telefone|celular|telem[óo]vel|tel[ée]fono|m[óo]vil)',
    'enviado\\s+(?:para|a|por|v[íi]a)',
    'mensaje\\s+de\\s+texto',
    'correo(?:\\s+electr[óo]nico)?',
    'bandeja\\s+de\\s+entrada',
    // FR
    'message\\s+texte',
    'courriel',
    'bo[îi]te\\s+de\\s+r[ée]ception',
    'num[ée]ro\\s+de\\s+t[ée]l[ée]phone',
    'envoy[ée]\\s+(?:[àa]|par|via)',
    // DE
    'textnachricht',
    'posteingang',
    'telefonnummer',
    'handynummer',
    '(?:gesendet|verschickt)\\s+an',
    // IT
    'messaggio\\s+di\\s+testo',
    'posta\\s+in\\s+arrivo',
    'numero\\s+di\\s+(?:telefono|cellulare)',
    'inviato\\s+(?:a|tramite|via)',
    // NL
    'tekstbericht',
    'postvak',
    'telefoonnummer',
    '(?:verzonden|gestuurd)\\s+(?:naar|via)',
    // PL
    'wiadomo[śs][ćc]\\s+tekstowa',
    'skrzynk[aię]\\s+odbiorcz[aąe]',
    'numer\\s+telefonu',
    'wys[łl]an[yo]\\s+(?:na|przez)',
    // RU/UK
    'смс',
    'текстово?е\\s+(?:сообщение|повідомлення)',
    'почт[ауе]',
    'пошт[ауі]',
    'входящие',
    'вхідні',
    'номер\\s+телефон[ау]',
    '(?:отправлен(?:о|ный)?|надіслан(?:о|ий))\\s+(?:на|по|через)',
    // SV
    'textmeddelande',
    'e[-\\s]?post',
    'inkorg',
    'mobilnummer',
    'skickad\\s+(?:till|via)',
    // TR
    'k[ıiI]sa\\s+mesaj',
    'e[-\\s]?posta',
    'gelen\\s+kutusu',
    'telefon\\s+numaras[ıiI]',
    'g[öo]nderildi',
    // ID
    'pesan\\s+teks',
    'kotak\\s+masuk',
    'nomor\\s+(?:telepon|ponsel|hp)',
    'dikirim\\s+(?:ke|melalui|via)',
    // VI
    'tin\\s+nh[ắa]n',
    'h[ộo]p\\s+th[ưư]',
    's[ốo]\\s+[đd]i[ệe]n\\s+tho[ạa]i',
    '[đd][ãa]\\s+g[ửu]i\\s+(?:[đd][ếe]n|t[ớo]i|qua)',
    // AR
    'رسالة\\s+نصية',
    'البريد\\s+الإلكتروني',
    'صندوق\\s+الوارد',
    'رقم\\s+الهاتف',
    'أرسل(?:نا)?\\s+إلى',
    'تم\\s+إرسال',
    // HI
    'टेक्स्ट\\s*मैसेज',
    'एसएमएस',
    'ई[-\\s]?मेल',
    'इनबॉक्स',
    '(?:फ़ोन|फोन)\\s*नंबर',
    'भेजा\\s*गया',
  ],
  [
    '短信',
    '簡訊',
    '邮箱',
    '郵箱',
    '电子邮箱',
    '電子郵件',
    '收件箱',
    '收件匣',
    '发送至',
    '發送至',
    'ショートメッセージ',
    'メール',
    '受信トレイ',
    '送信しました',
    '문자',
    '이메일',
    '받은편지함',
    '전송되었습니다',
    'ข้อความ',
    'อีเมล',
    'กล่องขาเข้า',
    'ส่งไปยัง',
  ],
);

const ACTIVE_DELIVERED_PROMPT = unicodeWordRegex(
  [
    // English
    "(?:we(?:'ve|\\s+have)?\\s+)?sent\\s+(?:a\\s+|an\\s+|your\\s+)?(?:[\\p{L}\\p{N}-]+\\s+){0,3}(?:code|otp|passcode|pin)\\s+(?:to|via)",
    '(?:code|otp|passcode|pin)\\s+(?:was\\s+|has\\s+been\\s+)?sent\\s+(?:to|via)',
    'enter\\s+(?:the\\s+|your\\s+)?(?:[\\p{L}\\p{N}-]+\\s+){0,3}(?:code|otp|passcode|pin)\\s+(?:we\\s+)?sent\\s+(?:to|via)',
    'check\\s+your\\s+(?:e[-\\s]?mail|inbox|text\\s+messages?|sms)',
    'sms\\s+(?:verification\\s+)?code',
    'e[-\\s]?mail\\s+(?:verification\\s+)?code',
    // PT/ES
    '(?:c[óo]digo|pin|clave)\\s+enviado\\s+(?:para|a|por|v[íi]a)',
    'enviamos\\s+(?:um\\s+|un\\s+)?c[óo]digo',
    '(?:verifique|revisa)\\s+(?:o\\s+)?(?:seu|tu|su)\\s+(?:e[-\\s]?mail|correo|sms|telefone|celular)',
    'c[óo]digo\\s+(?:por|v[íi]a)\\s+(?:sms|e[-\\s]?mail|correo)',
    // FR
    'code\\s+envoy[ée]\\s+(?:[àa]|par|via)',
    'nous\\s+avons\\s+envoy[ée]\\s+(?:un\\s+)?code',
    'v[ée]rifiez\\s+votre\\s+(?:e[-\\s]?mail|courriel|bo[îi]te|sms)',
    'code\\s+par\\s+(?:sms|e[-\\s]?mail)',
    // DE
    'wir\\s+haben\\s+(?:einen\\s+)?code\\s+gesendet',
    'code\\s+(?:wurde\\s+)?(?:an|per)\\s+\\S{1,30}\\s+(?:gesendet|geschickt)',
    '(?:sms|e[-\\s]?mail)[-\\s]?code',
    // IT
    'codice\\s+inviato\\s+(?:a|via|tramite)',
    'abbiamo\\s+inviato\\s+(?:un\\s+)?codice',
    'controlla\\s+(?:la\\s+tua\\s+)?(?:e[-\\s]?mail|posta|sms)',
    // NL
    'code\\s+(?:is\\s+)?(?:verzonden|gestuurd)\\s+(?:naar|via)',
    'we\\s+hebben\\s+een\\s+code\\s+(?:verzonden|gestuurd)',
    // PL
    'kod\\s+(?:zosta[łl]\\s+)?wys[łl]any\\s+(?:na|przez)',
    'wys[łl]ali[śs]my\\s+kod',
    'sprawd[źz]\\s+(?:sw[óo]j\\s+)?(?:e[-\\s]?mail|sms)',
    'kod\\s+sms',
    // RU/UK
    'код\\s+(?:отправлен|надіслано)\\s+(?:на|по|через)',
    '(?:мы\\s+отправили|ми\\s+надіслали)\\s+код',
    '(?:проверьте|перевірте)\\s+(?:свою\\s+)?(?:почту|пошту|смс|sms)',
    'смс[-\\s]?код',
    // SV
    'kod(?:en)?\\s+(?:har\\s+)?skickats\\s+(?:till|via)',
    'vi\\s+har\\s+skickat\\s+en\\s+kod',
    '(?:sms|e[-\\s]?post)[-\\s]?kod',
    // TR
    'g[öo]nder[iİ]len\\s+(?:do[ğg]rulama\\s+)?kodu',
    'kod\\s+g[öo]nder(?:d[iİ]k|[iİ]ld[iİ])',
    '(?:sms|e[-\\s]?posta)\\s+kodu',
    // ID
    'kode\\s+(?:yang\\s+)?dikirim\\s+(?:ke|melalui|via)',
    'kami\\s+telah\\s+mengirim\\s+kode',
    'periksa\\s+(?:e[-\\s]?mail|sms)',
    'kode\\s+(?:sms|e[-\\s]?mail)',
    // VI
    'm[ãa]\\s+(?:[đd][ãa]\\s+)?g[ửu]i\\s+(?:[đd][ếe]n|t[ớo]i|qua)',
    'ch[úu]ng\\s+t[ôo]i\\s+[đd][ãa]\\s+g[ửu]i\\s+m[ãa]',
    'ki[ểe]m\\s+tra\\s+(?:e[-\\s]?mail|tin\\s+nh[ắa]n|sms)',
    'm[ãa]\\s+(?:sms|e[-\\s]?mail)',
    // AR
    '(?:تم\\s+إرسال|أرسلنا)\\s+(?:رمز|كود)',
    '(?:الرمز|الكود)\\s+المرسل\\s+إلى',
    'تحقق\\s+من\\s+(?:بريدك|رسائلك)',
    // HI
    '(?:कोड|ओटीपी)\\s+भेजा\\s+गया',
    'भेजा\\s+गया\\s+(?:कोड|ओटीपी)',
    'अपना\\s+(?:ई[-\\s]?मेल|एसएमएस|इनबॉक्स)\\s+जांचें',
  ],
  [
    '(?:已发送|已發送|发送至|發送至).{0,24}(?:验证码|驗證碼)',
    '(?:短信|簡訊|手机|手機|邮箱|信箱)(?:验证码|驗證碼)',
    '(?:メール|SMS).{0,24}(?:送信|届いた).{0,24}(?:コード|番号)',
    '(?:문자|이메일).{0,24}(?:전송|발송).{0,24}(?:인증|코드)',
    '(?:ส่งรหัส|รหัสที่ส่ง).{0,24}(?:ไปยัง|ทาง)',
  ],
);

const ALTERNATIVE_METHOD_HINT = new RegExp(
  `^(?:or|alternatively|ou|o|oder|oppure|of|lub|albo|или|або|чи|eller|veya|ya\\s+da|atau|ho[ặa]c|أو|या)${WB_R}|${WB_L}(?:instead|another\\s+way|other\\s+way|different\\s+(?:method|way)|prefer\\s+to\\s+use|switch\\s+to|em\\s+vez\\s+disso|outra\\s+forma|outro\\s+m[ée]todo|tentar\\s+de\\s+outra\\s+forma|en\\s+su\\s+lugar|otra\\s+forma|otro\\s+m[ée]todo|[àa]\\s+la\\s+place|autre\\s+(?:m[ée]thode|fa[çc]on|moyen)|stattdessen|andere\\s+(?:methode|m[öo]glichkeit)|invece|altro\\s+metodo|un\\s+altro\\s+modo|in\\s+plaats\\s+daarvan|andere\\s+(?:manier|methode)|zamiast\\s+tego|inn[aąy]\\s+(?:metod[aąe]|spos[óo]b)|вместо\\s+этого|другой\\s+способ|другим\\s+способом|замість\\s+цього|інший\\s+спосіб|іншим\\s+способом|ist[äa]llet|annat\\s+s[äa]tt|annan\\s+metod|bunun\\s+yerine|ba[şs]ka\\s+bir\\s+(?:yol|y[öo]ntem)|sebagai\\s+gantinya|cara\\s+lain|metode\\s+lain|thay\\s+v[àa]o\\s+[đd][óo]|c[áa]ch\\s+kh[áa]c|ph[ưu][ơo]ng\\s+th[ứu]c\\s+kh[áa]c|بدلاً?\\s+من\\s+ذلك|طريقة\\s+أخرى|इसके\\s+बजाय|अन्य\\s+तरीका|दूसरा\\s+तरीका)${WB_R}|(?:或者|改用|其他方式|其他方法|または|代わりに|別の方法|또는|대신|다른\\s*방법|หรือ|วิธีอื่น)`,
  'iu',
);
const PROMPT_SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'MATH',
  'IFRAME',
  'BUTTON',
  'A',
  'SELECT',
  'OPTION',
  'OPTGROUP',
  'INPUT',
  'TEXTAREA',
  'NAV',
  'FOOTER',
  'ASIDE',
]);
const PROMPT_SKIP_ROLES = new Set([
  'button',
  'link',
  'tab',
  'menuitem',
  'option',
  'radio',
  'switch',
  'navigation',
]);
const PROMPT_INLINE_TAGS = new Set([
  'SPAN',
  'STRONG',
  'B',
  'EM',
  'I',
  'SMALL',
  'MARK',
  'CODE',
  'KBD',
  'SAMP',
  'SUB',
  'SUP',
  'ABBR',
  'CITE',
  'Q',
  'TIME',
  'DATA',
  'BDI',
  'BDO',
  'WBR',
  'U',
  'S',
  'DEL',
  'INS',
  'FONT',
]);
const MAX_CONTEXT_CHARS = 1500;
const SUBMIT_REJECT_LABEL = unicodeWordRegex(
  [
    // English
    're-?send',
    'send\\s+(?:again|a?\\s*new\\s+code)',
    'new\\s+code',
    'request\\s+(?:a?\\s*new\\s+code|again)',
    'receive\\s+(?:a\\s+|an\\s+)?code',
    '(?:sign|log)\\s*in\\s+with\\s+(?:e[-\\s]?mail\\s+and\\s+)?password',
    'use\\s+(?:my\\s+)?password',
    'another\\s+way',
    'other\\s+way',
    'different\\s+(?:method|way)',
    'use\\s+backup',
    'switch\\s+method',
    'cancel',
    'back',
    'close',
    'dismiss',
    'skip',
    'log\\s*out',
    'sign\\s*out',
    'help',
    'need\\s+help',
    'trouble',
    // Portuguese
    'voltar',
    'retornar',
    'reenviar',
    'enviar\\s+(?:novamente|outro\\s+c[óo]digo|novo\\s+c[óo]digo)',
    'novo\\s+c[óo]digo',
    'receber\\s+(?:um\\s+|novo\\s+)?c[óo]digo',
    'solicitar\\s+(?:outro|novo)\\s+c[óo]digo',
    '(?:entrar|iniciar\\s+sess[ãa]o)\\s+com\\s+(?:e[-\\s]?mail\\s+e\\s+)?(?:senha|palavra[-\\s]?passe)',
    'usar\\s+(?:a\\s+)?(?:senha|palavra[-\\s]?passe)',
    'outra\\s+forma',
    'outro\\s+m[ée]todo',
    'cancelar',
    'fechar',
    'pular',
    'ignorar',
    'sair',
    'ajuda',
    'precisa\\s+de\\s+ajuda',
    // Spanish
    'volver',
    'atr[áa]s',
    'regresar',
    'enviar\\s+(?:de\\s+nuevo|otro\\s+c[óo]digo|nuevo\\s+c[óo]digo)',
    'nuevo\\s+c[óo]digo',
    'recibir\\s+(?:un\\s+)?c[óo]digo',
    '(?:iniciar\\s+sesi[óo]n|entrar)\\s+con\\s+(?:(?:correo(?:\\s+electr[óo]nico)?|e[-\\s]?mail)\\s+y\\s+)?contrase[ñn]a',
    'usar\\s+contrase[ñn]a',
    'otra\\s+forma',
    'otro\\s+m[ée]todo',
    'cerrar',
    'omitir',
    'saltar',
    'cerrar\\s+sesi[óo]n',
    'salir',
    'ayuda',
    // French
    'retour',
    'pr[ée]c[ée]dent',
    'renvoyer',
    'envoyer\\s+(?:[àa]\\s+nouveau|un\\s+nouveau\\s+code)',
    'nouveau\\s+code',
    'recevoir\\s+(?:un\\s+)?code',
    '(?:se\\s+connecter|connexion)\\s+avec\\s+(?:(?:(?:adresse\\s+)?e[-\\s]?mail|courriel)\\s+et\\s+)?(?:un\\s+)?mot\\s+de\\s+passe',
    'autre\\s+(?:m[ée]thode|fa[çc]on|moyen)',
    'annuler',
    'fermer',
    'ignorer',
    'passer',
    'd[ée]connexion',
    'se\\s+d[ée]connecter',
    'aide',
    // German
    'zur[üu]ck',
    'erneut\\s+senden',
    'nochmal\\s+senden',
    'neuen?\\s+code',
    '(?:zugangs|best[äa]tigungs|verifizierungs|sicherheits|anmelde|einmal)?code\\s+(?:(?:per|via)\\s+(?:e[-\\s]?mail|sms)\\s+)?(?:anfordern|erhalten|erneut|zusenden)',
    'mit\\s+(?:e[-\\s]?mail\\s+und\\s+)?passwort\\s+(?:anmelden|einloggen)',
    'andere\\s+(?:methode|m[öo]glichkeit)',
    'abbrechen',
    'schlie(?:ß|ss)en',
    '[üu]berspringen',
    'abmelden',
    'hilfe',
    // Italian
    'indietro',
    'invia\\s+di\\s+nuovo',
    'rinvia',
    'nuovo\\s+codice',
    'ricevi\\s+(?:il\\s+|un\\s+)?codice',
    'accedi\\s+con\\s+(?:e[-\\s]?mail\\s+e\\s+)?password',
    'altro\\s+metodo',
    'annulla',
    'chiudi',
    'salta',
    'esci',
    'disconnetti',
    'aiuto',
    // Dutch
    'terug',
    'opnieuw\\s+(?:verzenden|versturen)',
    'nieuwe\\s+code',
    '(?:toegangs|verificatie|bevestigings|inlog)?code\\s+(?:(?:per|via)\\s+(?:e[-\\s]?mail|sms)\\s+)?ontvangen',
    'inloggen\\s+met\\s+(?:e[-\\s]?mail\\s+en\\s+)?wachtwoord',
    'andere\\s+(?:manier|methode)',
    'annuleren',
    'sluiten',
    'overslaan',
    'uitloggen',
    'afmelden',
    'hulp',
    // Polish
    'wstecz',
    'wr[óo][ćc]',
    'powr[óo]t',
    'wy[śs]lij\\s+ponownie',
    'nowy\\s+kod',
    'otrzymaj\\s+kod',
    'zaloguj\\s+(?:si[ęe]\\s+)?(?:(?:za\\s+pomoc[ąa]\\s+)?(?:(?:adresem\\s+)?e[-\\s]?mailem\\s+i\\s+)?)?has[łl]em',
    'inna\\s+metoda',
    'anuluj',
    'zamknij',
    'pomi[ńn]',
    'wyloguj',
    'pomoc',
    // Russian & Ukrainian
    'назад',
    'отправить\\s+(?:повторно|ещ[её]\\s+раз|новый\\s+код)',
    'повторить\\s+отправку',
    'новый\\s+код',
    'получить\\s+(?:новый\\s+)?код',
    'войти\\s+(?:с\\s+(?:(?:почтой|e[-\\s]?mail)\\s+и\\s+)?паролем|по\\s+(?:почте|e[-\\s]?mail)\\s+и\\s+паролю)',
    'другой\\s+способ',
    'отмена',
    'отменить',
    'закрыть',
    'пропустить',
    'выйти',
    'помощь',
    'надіслати\\s+(?:повторно|ще\\s+раз|новий\\s+код)',
    'новий\\s+код',
    'отримати\\s+(?:новий\\s+)?код',
    'увійти\\s+(?:з\\s+(?:(?:поштою|e[-\\s]?mail)\\s+(?:та|і)\\s+)?паролем|за\\s+(?:поштою|e[-\\s]?mail)\\s+(?:та|і)\\s+паролем)',
    'інший\\s+спосіб',
    'скасувати',
    'відміна',
    'закрити',
    'пропустити',
    'вийти',
    'допомога',
    // Swedish
    'tillbaka',
    'skicka\\s+(?:igen|ny\\s+kod)',
    'ny\\s+kod',
    'f[åa]\\s+(?:en\\s+)?(?:[åa]tkomst|verifierings|bekr[äa]ftelse|inloggnings|eng[åa]ngs)?kod',
    'logga\\s+in\\s+med\\s+(?:e[-\\s]?post\\s+och\\s+)?l[öo]senord',
    'annat\\s+s[äa]tt',
    'avbryt',
    'st[äa]ng',
    'hoppa\\s+[öo]ver',
    'logga\\s+ut',
    'hj[äa]lp',
    // Turkish
    'ger[iİ]',
    'tekrar\\s+g[öo]nder',
    'yen[iİ]den\\s+g[öo]nder',
    'yen[iİ]\\s+kod',
    'kod(?:u)?\\s+(?:al|[iİ]ste|g[öo]nder)',
    '[şs][iİ]fre\\s+[iİ]le\\s+g[iİ]r[iİ][şs]',
    'ba[şs]ka\\s+(?:b[iİ]r\\s+)?y[öo]ntem',
    '[iİ]ptal',
    'kapat',
    'atla',
    '[çc][ıiI]k[ıiI][şs]',
    'yard[ıiI]m',
    // Indonesian
    'kembali',
    'kirim\\s+ulang',
    'kode\\s+baru',
    'dapatkan\\s+kode',
    'terima\\s+kode',
    'masuk\\s+dengan\\s+(?:e[-\\s]?mail\\s+dan\\s+)?kata\\s+sandi',
    'cara\\s+lain',
    'metode\\s+lain',
    'batal',
    'tutup',
    'lewati',
    'keluar',
    'bantuan',
    // Vietnamese
    'quay\\s+l[ạa]i',
    'tr[ởo]\\s+l[ạa]i',
    'g[ửu]i\\s+l[ạa]i',
    'm[ãa]\\s+m[ớo]i',
    'nh[ậa]n\\s+m[ãa]',
    '[đd][ăa]ng\\s+nh[ậâ]p\\s+b[ằa]ng\\s+(?:e[-\\s]?mail\\s+v[àa]\\s+)?m[ậâ]t\\s+kh[ẩa]u',
    'c[áa]ch\\s+kh[áa]c',
    'h[ủu]y',
    '[đd][óo]ng',
    'b[ỏo]\\s+qua',
    '[đd][ăa]ng\\s+xu[ấa]t',
    'tr[ợo]\\s+gi[úu]p',
    // Arabic
    'رجوع',
    'عودة',
    'السابق',
    'إعادة\\s+إرسال',
    'اعادة\\s+ارسال',
    'رمز\\s+جديد',
    '(?:الحصول\\s+على|استلام|إرسال|ارسال)\\s+(?:رمز|كود)',
    'الدخول\\s+(?:باستخدام\\s+|ب)?(?:البريد\\s+الإلكتروني\\s+و)?(?:ب)?كلمة\\s+(?:ال)?مرور',
    'طريقة\\s+أخرى',
    'إلغاء',
    'الغاء',
    'إغلاق',
    'اغلاق',
    'تخطي',
    'تسجيل\\s+الخروج',
    'مساعدة',
    // Hindi
    'वापस',
    'पीछे',
    'पुनः\\s*भेजें',
    'फिर\\s*से\\s*भेजें',
    'नया\\s*कोड',
    'कोड\\s*प्राप्त\\s*करें',
    'पासवर्ड\\s*से\\s*लॉग\\s*इन',
    'अन्य\\s*तरीका',
    'रद्द\\s*करें',
    'बंद\\s*करें',
    'छोड़ें',
    'लॉग\\s*आउट',
    'सहायता',
    'मदद',
  ],
  [
    // Chinese
    '返回',
    '上一步',
    '重新发送',
    '重新發送',
    '重发',
    '重發',
    '(?:获取|獲取|取得|发送|發送|傳送|寄送).{0,6}(?:验证码|驗證碼|访问码|存取碼|登录码|登入碼)',
    '密码登录',
    '密碼登入',
    '其他方式',
    '取消',
    '关闭',
    '關閉',
    '跳过',
    '跳過',
    '退出',
    '登出',
    '帮助',
    '幫助',
    // Japanese
    '戻る',
    '再送信',
    '再送',
    '新しいコード',
    'コードを受け取る',
    'コードを(?:送信|再送信|送る)',
    'パスワードでログイン',
    '別の方法',
    'キャンセル',
    '閉じる',
    'スキップ',
    'ログアウト',
    'ヘルプ',
    // Korean
    '뒤로',
    '이전',
    '다시\\s*보내기',
    '재전송',
    '새\\s*코드',
    '코드\\s*받기',
    '비밀번호로\\s*로그인',
    '다른\\s*방법',
    '취소',
    '닫기',
    '건너뛰기',
    '로그아웃',
    '도움말',
    // Thai
    'ย้อนกลับ',
    'กลับ',
    'ส่งอีกครั้ง',
    'ส่งรหัสใหม่',
    'ขอรหัสใหม่',
    'รับรหัส',
    'เข้าสู่ระบบด้วย(?:อีเมลและ)?รหัสผ่าน',
    'วิธีอื่น',
    'ยกเลิก',
    'ปิด',
    'ข้าม',
    'ออกจากระบบ',
    'ช่วยเหลือ',
  ],
);

const CTA_CONFIRM_LABEL = new RegExp(
  `^(?:${[
    // English
    'verify(?:\\s+(?:code|account|now|email|phone))?',
    'submit(?:\\s+code)?',
    'confirm(?:\\s+(?:code|sign[- ]?in|log[- ]?in))?',
    'continue',
    'next',
    'sign\\s*in',
    'log\\s*in',
    'authenticate',
    'unlock',
    'validate',
    // Portuguese
    'confirmar(?:\\s+(?:c[óo]digo|acesso|identidade))?',
    'verificar(?:\\s+(?:c[óo]digo|conta|agora))?',
    'continuar',
    'avan[çc]ar',
    'pr[óo]ximo',
    'seguinte',
    'entrar',
    'acessar',
    'aceder',
    'validar(?:\\s+c[óo]digo)?',
    'enviar',
    'autenticar',
    'desbloquear',
    'prosseguir',
    // Spanish
    'siguiente',
    'iniciar\\s+sesi[óo]n',
    'acceder',
    'aceptar',
    // French
    'valider(?:\\s+(?:le\\s+)?code)?',
    'v[ée]rifier(?:\\s+(?:le\\s+)?code)?',
    'confirmer(?:\\s+(?:le\\s+)?code)?',
    'continuer',
    'suivant',
    'se\\s+connecter',
    'connexion',
    'soumettre',
    'envoyer',
    'authentifier',
    'd[ée]verrouiller',
    // German
    'best[äa]tigen',
    'verifizieren',
    '[üu]berpr[üu]fen',
    'pr[üu]fen',
    'weiter',
    'fortfahren',
    'anmelden',
    'einloggen',
    'absenden',
    'senden',
    'authentifizieren',
    'entsperren',
    'validieren',
    // Italian
    'conferma(?:re)?',
    'verifica(?:re)?',
    'continua(?:re)?',
    'avanti',
    'prosegui',
    'accedi',
    'invia',
    'convalida(?:re)?',
    'autentica(?:re)?',
    'sblocca',
    // Dutch
    'bevestigen',
    'bevestig',
    'verifi[ëe]ren',
    'verifieer',
    'doorgaan',
    'ga\\s+verder',
    'verder',
    'volgende',
    'inloggen',
    'aanmelden',
    'verzenden',
    'versturen',
    'valideren',
    // Polish
    'potwierd[źz]',
    'zweryfikuj',
    'weryfikuj',
    'kontynuuj',
    'dalej',
    'nast[ęe]pny',
    'zaloguj(?:\\s+si[ęe])?',
    'wy[śs]lij',
    'zatwierd[źz]',
    'uwierzytelnij',
    // Russian & Ukrainian
    'подтвердить',
    'проверить',
    'продолжить',
    'далее',
    'войти',
    'отправить',
    'авторизоваться',
    'разблокировать',
    'підтвердити',
    'перевірити',
    'продовжити',
    'далі',
    'увійти',
    'надіслати',
    'відправити',
    'авторизуватися',
    'розблокувати',
    // Swedish
    'bekr[äa]fta',
    'verifiera',
    'forts[äa]tt',
    'n[äa]sta',
    'logga\\s+in',
    'skicka',
    'validera',
    'l[åa]s\\s+upp',
    // Turkish
    'onayla',
    'do[ğg]rula',
    'devam(?:\\s+et)?',
    '[iİ]ler[iİ]',
    'g[iİ]r[iİ][şs](?:\\s+yap)?',
    'oturum\\s+a[çc]',
    'g[öo]nder',
    // Indonesian
    'konfirmasi',
    'verifikasi',
    'lanjut(?:kan)?',
    'berikutnya',
    'masuk',
    'kirim',
    'validasi',
    'autentikasi',
    // Vietnamese
    'x[áa]c\\s+nh[ậâ]n',
    'x[áa]c\\s+minh',
    'x[áa]c\\s+th[ựư]c',
    'ti[ếe]p\\s+t[ụu]c',
    'ti[ếe]p(?:\\s+theo)?',
    '[đd][ăa]ng\\s+nh[ậâ]p',
    'g[ửu]i',
    // Arabic
    'تأكيد',
    'تاكيد',
    'تحقق',
    'التحقق',
    'متابعة',
    'استمرار',
    'التالي',
    'تسجيل\\s+الدخول',
    'دخول',
    'إرسال',
    'ارسال',
    'مصادقة',
    // Hindi
    'पुष्टि\\s*करें',
    'सत्यापित\\s*करें',
    'जारी\\s*रखें',
    'आगे(?:\\s*बढ़ें)?',
    'अगला',
    'लॉग\\s*इन(?:\\s*करें)?',
    'साइन\\s*इन(?:\\s*करें)?',
    'सबमिट(?:\\s*करें)?',
    'भेजें',
    // Chinese
    '确认',
    '確認',
    '确定',
    '確定',
    '验证',
    '驗證',
    '继续',
    '繼續',
    '下一步',
    '登录',
    '登錄',
    '登入',
    '提交',
    '验证并登录',
    '驗證並登入',
    '完成',
    // Japanese
    '認証',
    '検証',
    '続行',
    '次へ',
    'ログイン',
    'サインイン',
    '送信',
    // Korean
    '확인',
    '인증',
    '인증하기',
    '계속',
    '계속하기',
    '다음',
    '로그인',
    '제출',
    '완료',
    // Thai
    'ยืนยัน',
    'ตรวจสอบ',
    'ดำเนินการต่อ',
    'ต่อไป',
    'ถัดไป',
    'เข้าสู่ระบบ',
    'ลงชื่อเข้าใช้',
    'ส่ง',
  ].join('|')})$`,
  'iu',
);

const ONE_TIME_PASSWORD_PHRASE = unicodeWordRegex(
  [
    'one[-\\s]?time\\s+password',
    'senha\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|tempor[áa]ria|descart[áa]vel)',
    'palavra[-\\s]?passe\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|tempor[áa]ria|descart[áa]vel)',
    'contrase[ñn]a\\s+(?:[úu]nica|de\\s+un\\s+solo\\s+uso|de\\s+uso\\s+[úu]nico|temporal)',
    'clave\\s+(?:[úu]nica|de\\s+uso\\s+[úu]nico|temporal|din[áa]mica|de\\s+acceso|de\\s+verificaci[óo]n|de\\s+seguridad)',
    'mot\\s+de\\s+passe\\s+(?:[àa]\\s+usage\\s+unique|unique|temporaire)',
    'einmal[-\\s]?(?:passwort|kennwort)',
    'einmalige[rs]?\\s+(?:passwort|kennwort)',
    'password\\s+(?:monouso|usa\\s+e\\s+getta|temporanea)',
    'eenmalig(?:e)?\\s+wachtwoord',
    'has[łl]o\\s+(?:jednorazowe|tymczasowe|sms)',
    'jednorazowe\\s+has[łl]o',
    '(?:одноразовый|временный|одноразовий|тимчасовий)\\s+пароль',
    'пароль\\s+(?:одноразовый|одноразовий|из\\s+смс|з\\s+смс)',
    'eng[åa]ngs[-\\s]?l[öo]senord',
    'tillf[äa]lligt\\s+l[öo]senord',
    '(?:tek\\s+kullan[ıiI]ml[ıiI]k|ge[çc][iİ]c[iİ]|do[ğg]rulama|g[üu]venlik|onay|sms)\\s+(?:[şs][iİ]fre(?:s[iİ](?:n[iİ](?:z[iİ]?)?)?|n[iİ]z[iİ]?|y[iİ])?|parola(?:s[ıiI])?)',
    '(?:kata\\s+sandi|sandi)\\s+(?:sekali\\s+pakai|sementara)',
    'm[ậâ]t\\s+kh[ẩa]u\\s+(?:m[ộo]t\\s+l[ầa]n|d[ùu]ng\\s+m[ộo]t\\s+l[ầa]n|t[ạa]m\\s+th[ờo]i)',
    'كلمة\\s+(?:ال)?(?:مرور|سر)\\s+(?:ل?مرة\\s+واحدة|مؤقتة|المؤقتة)',
    '(?:वन[-\\s]?टाइम|अस्थायी)\\s+पासवर्ड',
  ],
  [
    '(?:动态|動態|一次性|临时|臨時)(?:密码|密碼)',
    '(?:ワンタイム|一時)パスワード',
    '(?:일회용|임시)\\s*(?:비밀번호|암호)',
    'รหัสผ่าน(?:ครั้งเดียว|ชั่วคราว)',
  ],
  'giu',
);

const STANDALONE_PASSWORD_WORD = unicodeWordRegex(
  [
    'password',
    'senha',
    'palavra[-\\s]?passe',
    'contrase[ñn]a',
    'clave',
    'mot\\s+de\\s+passe',
    'passwort',
    'kennwort',
    'wachtwoord',
    'has[łl]o',
    'пароль',
    'l[öo]senord',
    '[şs][iİ]fre(?:niz|s[iİ])?',
    'parola',
    'kata\\s+sandi',
    'm[ậâ]t\\s+kh[ẩa]u',
    'كلمة\\s+(?:ال)?(?:مرور|سر)',
    'पासवर्ड',
  ],
  ['密码', '密碼', 'パスワード', '비밀번호', 'รหัสผ่าน'],
);

type OtpField = HTMLInputElement | HTMLTextAreaElement;

function normalizeFieldTokens(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function elementByIdInRoot(element: Element, id: string): Element | null {
  const root = getRootNodeSafe(element);
  if (
    root &&
    'getElementById' in root &&
    typeof (root as Document | ShadowRoot).getElementById === 'function'
  ) {
    const local = (root as Document | ShadowRoot).getElementById(id);
    if (local) return local;
  }
  return element.ownerDocument.getElementById(id);
}

function elementAttrParts(element: Element): string[] {
  return [
    element.getAttribute('name') ?? '',
    element.id,
    element.getAttribute('placeholder') ?? '',
    element.getAttribute('aria-label') ?? '',
    element.getAttribute('autocomplete') ?? '',
    element.getAttribute('data-testid') ?? '',
  ];
}

function fieldText(element: OtpField): string {
  const parts = elementAttrParts(element);
  const labels = element.labels;
  if (labels) {
    for (const label of labels) parts.push(label.textContent);
  }
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) {
      if (!id) continue;
      parts.push(elementByIdInRoot(element, id)?.textContent ?? '');
    }
  }
  // Include Shadow DOM host attributes for custom-element OTP wrappers.
  const host = shadowHostOf(getRootNodeSafe(element));
  if (host) {
    parts.push(...elementAttrParts(host));
  }
  return normalizeFieldTokens(parts.join(' '));
}

function containerText(scope: ParentNode): string {
  if (typeof Element === 'undefined' || !(scope instanceof Element)) return '';
  const parts = [
    scope.id,
    scope.getAttribute('aria-label') ?? '',
    scope.getAttribute('data-testid') ?? '',
  ];
  const labelledBy = scope.getAttribute('aria-labelledby');
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) {
      if (!id) continue;
      parts.push(elementByIdInRoot(scope, id)?.textContent ?? '');
    }
  }
  return normalizeFieldTokens(parts.join(' '));
}

function isOneTime(element: HTMLElement): boolean {
  const attr = element.getAttribute('autocomplete');
  if (attr?.trim().toLowerCase().split(/\s+/).includes('one-time-code')) {
    return true;
  }
  const host = shadowHostOf(getRootNodeSafe(element));
  const hostAttr = host?.getAttribute('autocomplete') ?? '';
  return (
    hostAttr.length > 0 &&
    hostAttr.trim().toLowerCase().split(/\s+/).includes('one-time-code')
  );
}

function isTextLike(element: HTMLInputElement): boolean {
  const type = element.type.toLowerCase();
  return (
    type === 'text' ||
    type === 'tel' ||
    type === 'number' ||
    type === 'password' ||
    type === ''
  );
}

function elementTagName(element: Element): string {
  const raw = (element as { tagName?: unknown }).tagName;
  return typeof raw === 'string' ? raw.toUpperCase() : '';
}

function isPromptElementHidden(element: Element): boolean {
  if (element.getAttribute('aria-hidden') === 'true') return true;
  if (
    typeof (element as { hasAttribute?: unknown }).hasAttribute ===
      'function' &&
    element.hasAttribute('hidden')
  ) {
    return true;
  }
  if (isInert(element)) return true;
  const view = (element as { ownerDocument?: Document | null }).ownerDocument
    ?.defaultView;
  let display = '';
  if (view && typeof view.getComputedStyle === 'function') {
    const style = view.getComputedStyle(element);
    display = style.display;
    if (
      display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse'
    ) {
      return true;
    }
  }
  if (
    display !== 'contents' &&
    typeof (element as { getClientRects?: unknown }).getClientRects ===
      'function'
  ) {
    const rects = Array.from(element.getClientRects());
    if (rects.every((rect) => rect.width <= 0 || rect.height <= 0)) {
      return true;
    }
  }
  return false;
}

function isChoiceControlLabel(element: Element, target: OtpField): boolean {
  if (elementTagName(element) !== 'LABEL') return false;
  const control = (element as { control?: unknown }).control;
  if (control instanceof HTMLInputElement && control !== target) {
    const type = control.type.toLowerCase();
    if (type === 'radio' || type === 'checkbox') return true;
  }
  const forId = element.getAttribute('for');
  if (forId) {
    const linked = elementByIdInRoot(element, forId);
    if (linked instanceof HTMLInputElement && linked !== target) {
      const type = linked.type.toLowerCase();
      if (type === 'radio' || type === 'checkbox') return true;
    }
  }
  if (
    typeof (element as { querySelectorAll?: unknown }).querySelectorAll ===
    'function'
  ) {
    for (const candidate of element.querySelectorAll('input')) {
      if (candidate instanceof HTMLInputElement && candidate !== target) {
        const type = candidate.type.toLowerCase();
        if (type === 'radio' || type === 'checkbox') return true;
      }
    }
  }
  return false;
}

function shouldSkipPromptElement(element: Element, target: OtpField): boolean {
  if (element === target) return true;
  if (
    (typeof HTMLButtonElement !== 'undefined' &&
      element instanceof HTMLButtonElement) ||
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  ) {
    return true;
  }
  const tag = elementTagName(element);
  if (PROMPT_SKIP_TAGS.has(tag)) return true;
  const role = (element.getAttribute('role') ?? '').trim().toLowerCase();
  if (PROMPT_SKIP_ROLES.has(role)) return true;
  if (isPromptElementHidden(element)) return true;
  if (isChoiceControlLabel(element, target)) return true;
  return false;
}

function collectInlineText(
  element: Element,
  target: OtpField,
  out: string[],
  budget: { chars: number },
  depth = 0,
): void {
  if (budget.chars <= 0 || depth > 8) return;
  if (shouldSkipPromptElement(element, target)) return;
  const shadow = (element as { shadowRoot?: ShadowRoot | null }).shadowRoot;
  const container = shadow ?? element;
  const childNodes = (container as { childNodes?: ArrayLike<Node> }).childNodes;
  if (childNodes && childNodes.length > 0) {
    for (const child of Array.from(childNodes)) {
      if (budget.chars <= 0) break;
      if (child.nodeType === 3) {
        const txt = (child.nodeValue ?? '').trim();
        if (txt) {
          out.push(txt);
          budget.chars -= txt.length;
        }
      } else if (child instanceof Element) {
        collectInlineText(child, target, out, budget, depth + 1);
      }
    }
    return;
  }
  const children = (container as { children?: ArrayLike<Element> }).children;
  if (children && children.length > 0) {
    for (const child of Array.from(children)) {
      if (budget.chars <= 0) break;
      collectInlineText(child, target, out, budget, depth + 1);
    }
    return;
  }
  const txt = (element.textContent || '').replace(/\s+/g, ' ').trim();
  if (txt) {
    out.push(txt);
    budget.chars -= txt.length;
  }
}

function collectPromptSegments(
  element: Element,
  target: OtpField,
  segments: string[],
  budget: { chars: number },
  depth = 0,
): void {
  if (budget.chars <= 0 || depth > 12) return;
  if (shouldSkipPromptElement(element, target)) return;
  const shadow = (element as { shadowRoot?: ShadowRoot | null }).shadowRoot;
  const container = shadow ?? element;
  const childNodes = (container as { childNodes?: ArrayLike<Node> }).childNodes;
  if (childNodes && childNodes.length > 0) {
    const inlineParts: string[] = [];
    const flush = (): void => {
      if (inlineParts.length === 0) return;
      const joined = inlineParts.join(' ').replace(/\s+/g, ' ').trim();
      inlineParts.length = 0;
      if (joined) segments.push(joined);
    };
    for (const child of Array.from(childNodes)) {
      if (budget.chars <= 0) break;
      if (child.nodeType === 3) {
        const txt = (child.nodeValue ?? '').trim();
        if (txt) {
          inlineParts.push(txt);
          budget.chars -= txt.length;
        }
      } else if (child instanceof Element) {
        if (shouldSkipPromptElement(child, target)) continue;
        const tag = elementTagName(child);
        if (PROMPT_INLINE_TAGS.has(tag)) {
          collectInlineText(child, target, inlineParts, budget, depth + 1);
        } else {
          flush();
          collectPromptSegments(child, target, segments, budget, depth + 1);
        }
      }
    }
    flush();
    return;
  }
  const children = (container as { children?: ArrayLike<Element> }).children;
  if (children && children.length > 0) {
    for (const child of Array.from(children)) {
      if (budget.chars <= 0) break;
      collectPromptSegments(child, target, segments, budget, depth + 1);
    }
    return;
  }
  const txt = (element.textContent || '').replace(/\s+/g, ' ').trim();
  if (txt) {
    segments.push(txt);
    budget.chars -= txt.length;
  }
}

function isAuthenticatorAppPromptSegment(segment: string): boolean {
  const normalized = normalizeFieldTokens(segment);
  if (!AUTHENTICATOR_APP_REJECT.test(normalized)) return false;
  if (DELIVERED_CHANNEL_HINT.test(normalized)) return false;
  if (ALTERNATIVE_METHOD_HINT.test(normalized)) return false;
  return true;
}

function describedByTexts(element: OtpField): string[] {
  const out: string[] = [];
  const describedBy = element.getAttribute('aria-describedby');
  if (!describedBy) return out;
  for (const id of describedBy.split(/\s+/)) {
    if (!id) continue;
    const node = elementByIdInRoot(element, id);
    if (!node || isPromptElementHidden(node)) continue;
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) out.push(text);
  }
  return out;
}

function isAuthenticatorAppFieldText(element: OtpField): boolean {
  const text = fieldText(element);
  if (isAuthenticatorAppPromptSegment(text)) return true;
  for (const desc of describedByTexts(element)) {
    if (isAuthenticatorAppPromptSegment(desc)) return true;
  }
  return false;
}

function isDialogScope(element: Element): boolean {
  if (elementTagName(element) === 'DIALOG') return true;
  const role = (element.getAttribute('role') ?? '').trim().toLowerCase();
  return role === 'dialog' || role === 'alertdialog';
}

function countVisibleForms(scope: Element): number {
  if (
    typeof (scope as { querySelectorAll?: unknown }).querySelectorAll !==
    'function'
  ) {
    return 0;
  }
  let count = 0;
  for (const el of scope.querySelectorAll('form')) {
    if (!isPromptElementHidden(el)) {
      count += 1;
      if (count > 1) return count;
    }
  }
  return count;
}

function hasAuthenticatorAppContext(element: OtpField): boolean {
  const doc = element.ownerDocument;
  const scopes: Element[] = [];
  const form = (element as { form?: unknown }).form;
  if (typeof Element !== 'undefined' && form instanceof Element) {
    scopes.push(form);
  }
  for (const scope of ancestorScopes(element, 6)) {
    if (typeof Element !== 'undefined' && scope instanceof Element) {
      if (!scopes.includes(scope)) scopes.push(scope);
    }
  }

  for (const scope of scopes) {
    if (scope === doc.documentElement) break;
    if (scope !== form && countVisibleForms(scope) > 1) break;

    const budget = { chars: MAX_CONTEXT_CHARS };
    const segments: string[] = [];
    collectPromptSegments(scope, element, segments, budget);
    const exceededBudget = budget.chars <= 0;

    if (scope === doc.body && exceededBudget) break;

    let hasDeliveredPrompt = false;
    let hasAuthenticatorPrompt = false;
    for (const segment of segments) {
      const normalized = normalizeFieldTokens(segment);
      if (ACTIVE_DELIVERED_PROMPT.test(normalized)) {
        hasDeliveredPrompt = true;
      }
      if (isAuthenticatorAppPromptSegment(segment)) {
        hasAuthenticatorPrompt = true;
      }
    }
    if (scope !== doc.body) {
      const labelText = containerText(scope);
      if (labelText && isAuthenticatorAppPromptSegment(labelText)) {
        hasAuthenticatorPrompt = true;
      }
    }

    if (hasDeliveredPrompt) return false;
    if (hasAuthenticatorPrompt) return true;
    if (isDialogScope(scope) || exceededBudget) break;
  }
  return false;
}

function isRejected(element: OtpField): boolean {
  if (isAuthenticatorAppFieldText(element)) return true;
  if (isOneTime(element)) return false;
  const text = fieldText(element);
  if (HARD_REJECT.test(text)) return true;
  if (CONTACT_REJECT.test(text) && !FIELD_HINT.test(text)) return true;
  return false;
}

function isNumeric(element: HTMLInputElement): boolean {
  return (
    element.inputMode === 'numeric' ||
    element.inputMode === 'decimal' ||
    element.type === 'tel' ||
    element.type === 'number'
  );
}

function hasStandalonePasswordWord(text: string): boolean {
  return STANDALONE_PASSWORD_WORD.test(
    text.replace(ONE_TIME_PASSWORD_PHRASE, ''),
  );
}

function hasPasswordManagerAutocomplete(element: HTMLElement): boolean {
  const hasPmToken = (attr: string | null): boolean => {
    if (!attr) return false;
    const tokens = attr.trim().toLowerCase().split(/\s+/);
    return (
      tokens.includes('current-password') || tokens.includes('new-password')
    );
  };
  if (hasPmToken(element.getAttribute('autocomplete'))) return true;
  const host = shadowHostOf(getRootNodeSafe(element));
  return hasPmToken(host?.getAttribute('autocomplete') ?? null);
}

function isAllowedPasswordOtp(
  element: HTMLInputElement,
  text: string,
  forDigitBox: boolean,
): boolean {
  if (element.type.toLowerCase() !== 'password') return true;
  if (isOneTime(element)) return true;
  if (hasPasswordManagerAutocomplete(element)) return false;
  if (forDigitBox && element.maxLength === 1) return true;
  if (hasStandalonePasswordWord(text)) return false;
  if (STRONG_OTP_HINT.test(text)) return true;
  if (forDigitBox) {
    return (
      isCompactWidth(element) &&
      (isNumeric(element) || DIGIT_BOX_HINT.test(text))
    );
  }
  const maxLen = element.maxLength;
  return (
    isNumeric(element) && FIELD_HINT.test(text) && maxLen >= 4 && maxLen <= 8
  );
}

function isWholeField(
  element: OtpField,
  allowNumberType = true,
  isFocused = false,
): boolean {
  if (
    element.readOnly ||
    element.disabled ||
    isRejected(element) ||
    !isVisible(element)
  ) {
    return false;
  }
  const text = fieldText(element);
  if (element instanceof HTMLInputElement) {
    if (!isTextLike(element)) return false;
    if (!allowNumberType && element.type.toLowerCase() === 'number') {
      return false;
    }
    if (!isAllowedPasswordOtp(element, text, false)) return false;
  }
  let matched = isOneTime(element);
  if (!matched) {
    const strongHint = STRONG_OTP_HINT.test(text);
    const hinted = FIELD_HINT.test(text);
    const maxLen = element.maxLength;
    const notTooShort = maxLen < 0 || maxLen >= 4;
    if (strongHint && notTooShort) {
      matched = true;
    } else if (isFocused && hinted && notTooShort) {
      matched = true;
    } else {
      const shortStrict = maxLen >= 4 && maxLen <= 8;
      const shortHinted = maxLen >= 4 && maxLen <= 10;
      const numeric = element instanceof HTMLInputElement && isNumeric(element);
      matched =
        (hinted && (shortHinted || numeric)) || (shortStrict && numeric);
    }
  }
  if (!matched) return false;
  return !hasAuthenticatorAppContext(element);
}

function isCompactWidth(element: HTMLInputElement): boolean {
  const rects = element.getClientRects();
  const rect = rects[0];
  return rect !== undefined && rect.width > 0 && rect.width <= 84;
}

function isDigitBoxBase(
  element: HTMLInputElement,
  allowNumberType = true,
): boolean {
  if (element.readOnly || element.disabled) return false;
  if (
    !isTextLike(element) ||
    (!allowNumberType && element.type.toLowerCase() === 'number') ||
    isRejected(element)
  ) {
    return false;
  }
  const text = fieldText(element);
  if (!isAllowedPasswordOtp(element, text, true)) return false;
  return isVisible(element);
}

function isDigitBox(
  element: HTMLInputElement,
  allowNumberType = true,
): boolean {
  return element.maxLength === 1 && isDigitBoxBase(element, allowNumberType);
}

function isLooseDigitBox(
  element: HTMLInputElement,
  allowNumberType = true,
): boolean {
  if (element.maxLength > 8) return false;
  if (!isDigitBoxBase(element, allowNumberType)) return false;
  return element.maxLength === 1 || isCompactWidth(element);
}

function isPasteLeadBox(
  element: HTMLInputElement,
  groupLength: number,
  allowNumberType: boolean,
): boolean {
  return (
    element.maxLength >= 4 &&
    element.maxLength <= 8 &&
    element.maxLength >= groupLength &&
    isDigitBoxBase(element, allowNumberType)
  );
}

function parentContainer(node: Node | null): ParentNode | null {
  const host = shadowHostOf(node);
  if (host) return host;
  const parent = node?.parentNode ?? null;
  if (!parent) return null;
  if (
    (typeof Element !== 'undefined' && parent instanceof Element) ||
    shadowHostOf(parent) !== null
  ) {
    return parent;
  }
  return null;
}

function ancestorScopes(input: OtpField, maxDepth = 5): ParentNode[] {
  const scopes: ParentNode[] = [];
  let current: Node | null = input;
  for (let depth = 0; depth < maxDepth; depth += 1) {
    const parent = parentContainer(current);
    if (!parent) break;
    scopes.push(parent);
    current = parent;
  }
  return scopes;
}

function queryInputsDeep(
  scope: ParentNode,
  out: HTMLInputElement[] = [],
  depth = 0,
): HTMLInputElement[] {
  if (depth > 3) return out;
  for (const candidate of scope.querySelectorAll('input')) {
    if (candidate instanceof HTMLInputElement) {
      out.push(candidate);
    }
  }
  for (const el of scope.querySelectorAll('*')) {
    if (el.shadowRoot) {
      queryInputsDeep(el.shadowRoot, out, depth + 1);
    }
  }
  return out;
}

function digitGroup(
  input: HTMLInputElement,
  allowNumberType = true,
): HTMLInputElement[] | null {
  const scopes = ancestorScopes(input, 5);
  if (isDigitBox(input, allowNumberType)) {
    for (const scope of scopes) {
      if (scope === input.ownerDocument.documentElement) break;
      const boxes = queryInputsDeep(scope).filter((candidate) =>
        isDigitBox(candidate, allowNumberType),
      );
      if (boxes.length >= 4 && boxes.length <= 8 && boxes.includes(input)) {
        return hasAuthenticatorAppContext(input) ? null : boxes;
      }
    }
  }
  if (!isDigitBoxBase(input, allowNumberType) || input.maxLength > 8) {
    return null;
  }
  for (const scope of scopes) {
    if (scope === input.ownerDocument.documentElement) break;
    const visibleInputs = queryInputsDeep(scope).filter(
      (candidate) =>
        !candidate.disabled &&
        !candidate.readOnly &&
        isVisible(candidate) &&
        candidate.type.toLowerCase() !== 'hidden',
    );
    if (
      visibleInputs.length < 4 ||
      visibleInputs.length > 8 ||
      !visibleInputs.includes(input)
    ) {
      continue;
    }

    // Paste-friendly pattern: box 0 holds maxLength 4..8 while remaining boxes hold 1.
    const first = visibleInputs[0];
    const singleCharCount = visibleInputs.filter(
      (candidate) => candidate.maxLength === 1,
    ).length;
    const isPasteFriendly =
      first !== undefined &&
      singleCharCount === visibleInputs.length - 1 &&
      first.maxLength !== 1 &&
      isPasteLeadBox(first, visibleInputs.length, allowNumberType) &&
      visibleInputs
        .slice(1)
        .every((candidate) => isDigitBox(candidate, allowNumberType));
    if (isPasteFriendly) {
      return hasAuthenticatorAppContext(input) ? null : visibleInputs;
    }

    // Loose groups require every box to be single-char or compact-width.
    if (
      !visibleInputs.every((candidate) =>
        isLooseDigitBox(candidate, allowNumberType),
      )
    ) {
      continue;
    }

    const hasExplicitHint =
      FIELD_HINT.test(containerText(scope)) ||
      visibleInputs.some(
        (candidate) =>
          isOneTime(candidate) ||
          STRONG_OTP_HINT.test(fieldText(candidate)) ||
          DIGIT_BOX_HINT.test(fieldText(candidate)),
      );
    const hasNumberType = visibleInputs.some(
      (candidate) => candidate.type.toLowerCase() === 'number',
    );
    if (hasNumberType) {
      // Compact type="number" groups (e.g. cart quantities) require an explicit OTP/PIN cue.
      if (hasExplicitHint) {
        return hasAuthenticatorAppContext(input) ? null : visibleInputs;
      }
      continue;
    }
    if (hasExplicitHint) {
      return hasAuthenticatorAppContext(input) ? null : visibleInputs;
    }
  }
  return null;
}

function walkFields(
  node: ParentNode,
  visit: (element: OtpField) => boolean | undefined,
): boolean {
  for (const element of node.querySelectorAll('input, textarea')) {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      if (visit(element) === true) return true;
    }
  }
  for (const element of node.querySelectorAll('*')) {
    if (element.shadowRoot && walkFields(element.shadowRoot, visit)) {
      return true;
    }
  }
  return false;
}

export interface FillOutcome {
  filled: boolean;
  enter: boolean;
  submitted: boolean;
}

export interface FillOptions {
  autoSubmit?: boolean;
}

function idle(filled: boolean): FillOutcome {
  return { filled, enter: false, submitted: false };
}

export function shouldRequestSubmit(input: {
  held: boolean;
  enterHandled: boolean;
  enabledSubmitters: number;
  autoSubmit?: boolean;
}): boolean {
  return (
    input.autoSubmit !== false &&
    input.held &&
    !input.enterHandled &&
    input.enabledSubmitters === 1
  );
}

function isSubmitControl(
  element: HTMLButtonElement | HTMLInputElement,
): boolean {
  if (
    typeof HTMLButtonElement !== 'undefined' &&
    element instanceof HTMLButtonElement
  ) {
    return element.type === 'submit';
  }
  return element.type === 'submit' || element.type === 'image';
}

function submitControlLabel(element: HTMLElement): string {
  const valueProp = (element as { value?: unknown }).value;
  const parts = [
    element.textContent || '',
    typeof valueProp === 'string' ? valueProp : '',
    element.getAttribute('aria-label') ?? '',
    element.getAttribute('title') ?? '',
  ]
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part.length > 0);
  return parts.join(' ');
}

function isVisuallyClipped(
  element: Element,
  style: Partial<CSSStyleDeclaration>,
): boolean {
  if (typeof style.opacity === 'string') {
    const opacity = Number.parseFloat(style.opacity);
    if (opacity <= 0) return true;
  }
  const clip =
    typeof style.getPropertyValue === 'function'
      ? style.getPropertyValue('clip')
      : '';
  if (typeof clip === 'string' && clip.length > 0) {
    const clipMatch =
      /^rect\(\s*([-\d.]+)(?:px)?\s*,?\s*([-\d.]+)(?:px)?\s*,?\s*([-\d.]+)(?:px)?\s*,?\s*([-\d.]+)(?:px)?\s*\)$/i.exec(
        clip.trim(),
      );
    if (clipMatch) {
      const [, topRaw, rightRaw, bottomRaw, leftRaw] = clipMatch;
      if (
        topRaw !== undefined &&
        rightRaw !== undefined &&
        bottomRaw !== undefined &&
        leftRaw !== undefined
      ) {
        const top = Number.parseFloat(topRaw);
        const right = Number.parseFloat(rightRaw);
        const bottom = Number.parseFloat(bottomRaw);
        const left = Number.parseFloat(leftRaw);
        if (right - left <= 1 || bottom - top <= 1) return true;
      }
    }
  }
  if (
    typeof style.clipPath === 'string' &&
    /^inset\(\s*(?:50|100)%/i.test(style.clipPath.trim())
  ) {
    return true;
  }
  const overflow =
    typeof style.overflow === 'string'
      ? style.overflow.trim().toLowerCase()
      : '';
  const overflowX =
    typeof style.overflowX === 'string'
      ? style.overflowX.trim().toLowerCase()
      : '';
  const overflowY =
    typeof style.overflowY === 'string'
      ? style.overflowY.trim().toLowerCase()
      : '';
  const clipsOverflow =
    overflow === 'hidden' ||
    overflow === 'clip' ||
    ((overflowX === 'hidden' || overflowX === 'clip') &&
      (overflowY === 'hidden' || overflowY === 'clip'));
  if (
    clipsOverflow &&
    typeof (element as { getClientRects?: unknown }).getClientRects ===
      'function'
  ) {
    const rects = Array.from(element.getClientRects());
    if (
      rects.length > 0 &&
      rects.every((rect) => rect.width <= 1 && rect.height <= 1)
    ) {
      return true;
    }
  }
  return false;
}

function isSubmitControlVisible(element: HTMLElement): boolean {
  if (!isVisible(element)) return false;
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  if (!view) return false;
  let current: Element | null = element;
  while (current && current !== doc.documentElement && current !== doc.body) {
    if (current.getAttribute('aria-hidden') === 'true') return false;
    if (
      typeof (current as { hasAttribute?: unknown }).hasAttribute ===
        'function' &&
      current.hasAttribute('hidden')
    ) {
      return false;
    }
    if (isVisuallyClipped(current, view.getComputedStyle(current))) {
      return false;
    }
    const parent: Element | null =
      (current as { parentElement?: Element | null }).parentElement ?? null;
    current = parent ?? shadowHostOf(getRootNodeSafe(current));
  }
  return true;
}

function visibleSubmitControls(
  form: HTMLFormElement,
): (HTMLButtonElement | HTMLInputElement)[] {
  const visibleSubmitters: (HTMLButtonElement | HTMLInputElement)[] = [];
  for (const element of form.elements) {
    if (
      ((typeof HTMLButtonElement !== 'undefined' &&
        element instanceof HTMLButtonElement) ||
        element instanceof HTMLInputElement) &&
      isSubmitControl(element) &&
      element.isConnected &&
      isSubmitControlVisible(element)
    ) {
      visibleSubmitters.push(element);
    }
  }
  return visibleSubmitters;
}

function submitControls(
  form: HTMLFormElement,
): (HTMLButtonElement | HTMLInputElement)[] {
  const visibleSubmitters = visibleSubmitControls(form);
  // More than one visible submitter is ambiguous even if one is disabled.
  if (visibleSubmitters.length > 1) return [];
  const only = visibleSubmitters[0];
  if (!only || isElementDisabled(only)) return [];
  if (SUBMIT_REJECT_LABEL.test(submitControlLabel(only))) return [];
  return [only];
}

function queryButtonsDeep(
  scope: ParentNode,
  out: HTMLElement[] = [],
  depth = 0,
): HTMLElement[] {
  if (depth > 3) return out;
  for (const candidate of scope.querySelectorAll(
    'button, input[type="submit"], input[type="button"], [role="button"]',
  )) {
    if (
      typeof HTMLElement !== 'undefined' &&
      candidate instanceof HTMLElement
    ) {
      out.push(candidate);
    }
  }
  for (const el of scope.querySelectorAll('*')) {
    if (el.shadowRoot) {
      queryButtonsDeep(el.shadowRoot, out, depth + 1);
    }
  }
  return out;
}

const SIBLING_VALUE_INPUT_TYPES = new Set([
  '',
  'text',
  'password',
  'email',
  'tel',
  'number',
  'url',
]);

function isEmptyEditableSibling(candidate: Element, target: OtpField): boolean {
  if (candidate === target) return false;
  if (
    !(candidate instanceof HTMLInputElement) &&
    !(candidate instanceof HTMLTextAreaElement)
  ) {
    return false;
  }
  if (
    candidate.disabled ||
    candidate.readOnly ||
    !candidate.isConnected ||
    !isVisible(candidate) ||
    candidate.getAttribute('aria-hidden') === 'true' ||
    candidate.getAttribute('tabindex') === '-1' ||
    (candidate.getAttribute('role') ?? '').trim().toLowerCase() === 'searchbox'
  ) {
    return false;
  }
  if (
    candidate instanceof HTMLInputElement &&
    !SIBLING_VALUE_INPUT_TYPES.has(candidate.type.toLowerCase())
  ) {
    return false;
  }
  return candidate.value.trim().length === 0;
}

function hasEmptyFormSibling(form: HTMLFormElement, target: OtpField): boolean {
  for (const element of form.elements) {
    if (isEmptyEditableSibling(element, target)) return true;
  }
  return false;
}

function hasEmptyEditableSiblingInScope(
  scope: ParentNode,
  target: OtpField,
  depth = 0,
): boolean {
  if (depth > 3) return false;
  for (const candidate of scope.querySelectorAll('input, textarea')) {
    if (isEmptyEditableSibling(candidate, target)) return true;
  }
  for (const el of scope.querySelectorAll('*')) {
    if (
      el.shadowRoot &&
      hasEmptyEditableSiblingInScope(el.shadowRoot, target, depth + 1)
    ) {
      return true;
    }
  }
  return false;
}

function findSingleContainerCta(element: OtpField): HTMLElement | null {
  if (!(element instanceof HTMLInputElement)) return null;
  const doc = element.ownerDocument;
  const scopes = ancestorScopes(element, 5);
  for (const scope of scopes) {
    if (scope === doc.documentElement || scope === doc.body) break;
    const visibleButtons = queryButtonsDeep(scope).filter(
      (btn) => btn.isConnected && isSubmitControlVisible(btn),
    );
    if (visibleButtons.length === 0) continue;
    const positive: HTMLElement[] = [];
    let hasAmbiguousOther = false;
    for (const btn of visibleButtons) {
      const label = submitControlLabel(btn);
      if (SUBMIT_REJECT_LABEL.test(label)) continue;
      if (!isElementDisabled(btn) && CTA_CONFIRM_LABEL.test(label)) {
        positive.push(btn);
      } else {
        hasAmbiguousOther = true;
      }
    }
    if (positive.length === 1 && !hasAmbiguousOther) {
      if (hasEmptyEditableSiblingInScope(scope, element)) return null;
      return positive[0] ?? null;
    }
    if (positive.length > 1 || hasAmbiguousOther) {
      return null;
    }
  }
  return null;
}

function keyboardEventCtor(view: Window): typeof KeyboardEvent {
  const value: unknown = Reflect.get(view, 'KeyboardEvent');
  if (typeof value === 'function') return value as typeof KeyboardEvent;
  return KeyboardEvent;
}

function enterEvent(
  view: Window,
  type: 'keydown' | 'keypress' | 'keyup',
): KeyboardEvent {
  const event = new (keyboardEventCtor(view))(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    key: 'Enter',
    code: 'Enter',
    isComposing: false,
    view,
  });
  // Legacy listeners read keyCode/which 13; the KeyboardEvent constructor leaves it 0.
  for (const name of ['keyCode', 'which'] as const) {
    try {
      Object.defineProperty(event, name, { get: () => 13 });
    } catch {
      // Engine exposes a read-only keyCode.
    }
  }
  return event;
}

function pressEnter(element: OtpField): { pressed: boolean; handled: boolean } {
  const view = element.ownerDocument.defaultView;
  if (!view) return { pressed: false, handled: false };
  const form = element.form;
  let submitted = false;
  const mark = (): void => {
    submitted = true;
  };
  form?.addEventListener('submit', mark, { capture: true });
  const down = enterEvent(view, 'keydown');
  element.dispatchEvent(down);
  let pressHandled = false;
  if (!down.defaultPrevented) {
    const press = enterEvent(view, 'keypress');
    element.dispatchEvent(press);
    pressHandled = press.defaultPrevented;
  }
  element.dispatchEvent(enterEvent(view, 'keyup'));
  form?.removeEventListener('submit', mark, { capture: true });
  return {
    pressed: true,
    handled: down.defaultPrevented || pressHandled || submitted,
  };
}

function submitOwnedForm(element: OtpField): boolean {
  const form = element.form;
  if (!form?.isConnected) return false;
  const controls = submitControls(form);
  if (controls.length !== 1) return false;
  const submitter = controls[0];
  if (submitter?.form !== form) {
    return false;
  }
  const submitEvents: Event[] = [];
  const clickEvents: Event[] = [];
  const markSubmit = (event: Event): void => {
    submitEvents.push(event);
  };
  const captureClick = (event: Event): void => {
    if (event.target === submitter) clickEvents.push(event);
  };
  const root = getRootNodeSafe(submitter);
  const clickTarget: EventTarget | null =
    root !== null &&
    typeof (root as Partial<EventTarget>).addEventListener === 'function'
      ? root
      : typeof submitter.addEventListener === 'function'
        ? submitter
        : null;
  form.addEventListener('submit', markSubmit, { capture: true });
  clickTarget?.addEventListener('click', captureClick, { capture: true });
  try {
    submitter.click();
  } catch (err) {
    // Spec throws NotFoundError if submitter detaches or changes owner mid-call.
    if (!(err instanceof Error && err.name === 'NotFoundError')) throw err;
  } finally {
    clickTarget?.removeEventListener('click', captureClick, { capture: true });
    form.removeEventListener('submit', markSubmit, { capture: true });
  }
  return (
    submitEvents.length > 0 ||
    clickEvents.some((event) => event.defaultPrevented)
  );
}

function advance(element: OtpField, expected: string): FillOutcome {
  const form = element.form;
  if (form?.isConnected && hasEmptyFormSibling(form, element)) {
    return idle(true);
  }
  const enter = pressEnter(element);
  const held = element.isConnected && element.value === expected;
  if (form?.isConnected) {
    const visibleSubmitters = visibleSubmitControls(form);
    if (visibleSubmitters.length > 0) {
      const count = submitControls(form).length;
      const submitted = shouldRequestSubmit({
        held,
        enterHandled: enter.handled,
        enabledSubmitters: count,
      })
        ? submitOwnedForm(element)
        : false;
      return { filled: true, enter: enter.pressed, submitted };
    }
  }
  // Single-CTA fallback when no visible native submit control exists.
  const cta = findSingleContainerCta(element);
  if (
    cta &&
    shouldRequestSubmit({
      held,
      enterHandled: enter.handled,
      enabledSubmitters: 1,
    })
  ) {
    cta.click();
    return { filled: true, enter: enter.pressed, submitted: true };
  }
  return { filled: true, enter: enter.pressed, submitted: false };
}

function setValue(element: OtpField, value: string): void {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
  if (descriptor?.set) {
    // React/Vue ignore plain .value writes unless the prototype setter runs.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- apply the prototype setter to this element
    Reflect.apply(descriptor.set, element, [value]);
  } else {
    element.value = value;
  }

  const view = element.ownerDocument.defaultView;
  if (!view) return;
  element.dispatchEvent(
    new view.InputEvent('input', {
      bubbles: true,
      composed: true,
      data: value,
      inputType: 'insertFromPaste',
    }),
  );
  element.dispatchEvent(new view.Event('change', { bubbles: true }));
}

interface PendingAdvance {
  element: OtpField;
  expected: string;
  isStillHeld: () => boolean;
  wasAutoSubmitted: () => boolean;
  cleanup: () => void;
}

interface FillTargetResult {
  outcome: FillOutcome;
  pendingAdvance: PendingAdvance | null;
}

function observeAutoSubmit(form: HTMLFormElement | null | undefined): {
  wasAutoSubmitted: () => boolean;
  cleanup: () => void;
} {
  let submitted = false;
  if (
    !form?.isConnected ||
    typeof form.addEventListener !== 'function' ||
    typeof form.removeEventListener !== 'function'
  ) {
    return {
      wasAutoSubmitted: () => false,
      cleanup: () => undefined,
    };
  }
  const onSubmit = (): void => {
    submitted = true;
  };
  form.addEventListener('submit', onSubmit, { capture: true });
  return {
    wasAutoSubmitted: () => submitted,
    cleanup: () => {
      form.removeEventListener('submit', onSubmit, { capture: true });
    },
  };
}

function waitForFrameworkSettle(): Promise<void> {
  return Promise.resolve()
    .then(() => Promise.resolve())
    .then(
      () =>
        new Promise<void>((resolve) => {
          if (typeof globalThis.MessageChannel === 'function') {
            try {
              const channel = new globalThis.MessageChannel();
              channel.port1.onmessage = (): void => {
                channel.port1.onmessage = null;
                channel.port1.close();
                channel.port2.close();
                resolve();
              };
              channel.port2.postMessage(undefined);
              return;
            } catch {
              // Fall back to a 0ms timer if MessageChannel is restricted.
            }
          }
          globalThis.setTimeout(resolve, 0);
        }),
    );
}

function writeWholeTarget(element: OtpField, code: string): FillTargetResult {
  if (
    element.maxLength === 1 ||
    (element.maxLength > 0 && element.maxLength < code.length)
  ) {
    return { outcome: idle(false), pendingAdvance: null };
  }
  if (element.value === code) {
    return { outcome: idle(true), pendingAdvance: null };
  }
  if (element.value.length > 0) {
    return { outcome: idle(false), pendingAdvance: null };
  }
  const tracker = observeAutoSubmit(element.form);
  try {
    setValue(element, code);
  } catch (err) {
    tracker.cleanup();
    throw err;
  }
  if (element.value !== code) {
    const autoSubmitted = tracker.wasAutoSubmitted();
    tracker.cleanup();
    if (autoSubmitted) {
      return {
        outcome: { filled: true, enter: false, submitted: true },
        pendingAdvance: null,
      };
    }
    return { outcome: idle(element.value.length > 0), pendingAdvance: null };
  }
  return {
    outcome: idle(true),
    pendingAdvance: {
      element,
      expected: code,
      isStillHeld: () =>
        element.isConnected &&
        !element.disabled &&
        !element.readOnly &&
        element.value === code,
      wasAutoSubmitted: tracker.wasAutoSubmitted,
      cleanup: tracker.cleanup,
    },
  };
}

function writeGroupTarget(
  boxes: HTMLInputElement[],
  code: string,
): FillTargetResult {
  if (boxes.length !== code.length) {
    return { outcome: idle(false), pendingAdvance: null };
  }
  const already = boxes.every((box, index) => box.value === code.charAt(index));
  if (already) return { outcome: idle(true), pendingAdvance: null };
  if (boxes.some((box) => box.value.length > 0)) {
    return { outcome: idle(false), pendingAdvance: null };
  }
  const last = boxes[boxes.length - 1];
  const tracker = observeAutoSubmit(last?.form);
  try {
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index];
      if (!box) {
        tracker.cleanup();
        return { outcome: idle(false), pendingAdvance: null };
      }
      setValue(box, code.charAt(index));
    }
  } catch (err) {
    tracker.cleanup();
    throw err;
  }
  if (!last || !boxes.every((box, index) => box.value === code.charAt(index))) {
    const autoSubmitted = tracker.wasAutoSubmitted();
    tracker.cleanup();
    if (autoSubmitted) {
      return {
        outcome: { filled: true, enter: false, submitted: true },
        pendingAdvance: null,
      };
    }
    return {
      outcome: idle(boxes.some((box) => box.value.length > 0)),
      pendingAdvance: null,
    };
  }
  return {
    outcome: idle(true),
    pendingAdvance: {
      element: last,
      expected: last.value,
      isStillHeld: () =>
        boxes.every(
          (box, index) =>
            box.isConnected &&
            !box.disabled &&
            !box.readOnly &&
            box.value === code.charAt(index),
        ),
      wasAutoSubmitted: tracker.wasAutoSubmitted,
      cleanup: tracker.cleanup,
    },
  };
}

function collectGroups(
  boxes: HTMLInputElement[],
  code: string,
  allowNumberType: boolean,
): {
  matchingEmpty: HTMLInputElement[][];
  allGroupedInputs: Set<HTMLInputElement>;
} {
  const seen = new Set<HTMLInputElement>();
  const allGroupedInputs = new Set<HTMLInputElement>();
  const matchingEmpty: HTMLInputElement[][] = [];
  for (const box of boxes) {
    if (seen.has(box)) continue;
    const group = digitGroup(box, allowNumberType);
    if (!group) continue;
    for (const item of group) {
      seen.add(item);
      allGroupedInputs.add(item);
    }
    if (
      group.length === code.length &&
      group.every((item) => item.value.length === 0)
    ) {
      matchingEmpty.push(group);
    }
  }
  return { matchingEmpty, allGroupedInputs };
}

export function hasOtpField(doc: Document): boolean {
  const active = deepActive(doc);
  if (active instanceof HTMLInputElement) {
    if (digitGroup(active) || isWholeField(active, true, true)) return true;
  } else if (
    active instanceof HTMLTextAreaElement &&
    isWholeField(active, true, true)
  ) {
    return true;
  }

  const seenBoxes = new Set<HTMLInputElement>();
  return walkFields(doc, (element) => {
    if (
      element instanceof HTMLInputElement &&
      !seenBoxes.has(element) &&
      isDigitBoxBase(element) &&
      element.maxLength <= 8
    ) {
      const group = digitGroup(element);
      if (group) return true;
      seenBoxes.add(element);
    }
    if (isWholeField(element) && element.maxLength !== 1) return true;
    return false;
  });
}

export function findOtpAnchorElements(doc: Document): HTMLElement[] {
  const active = deepActive(doc);
  if (active instanceof HTMLInputElement) {
    const group = digitGroup(active);
    if (group) {
      if (group.some((box) => box.value.trim().length === 0)) return group;
      return [];
    }
    if (isWholeField(active, true, true) && active.value.trim().length === 0) {
      return [active];
    }
  } else if (
    active instanceof HTMLTextAreaElement &&
    isWholeField(active, true, true) &&
    active.value.trim().length === 0
  ) {
    return [active];
  }

  const seenBoxes = new Set<HTMLInputElement>();
  let matched: HTMLElement[] = [];
  walkFields(doc, (element) => {
    if (
      element instanceof HTMLInputElement &&
      !seenBoxes.has(element) &&
      isDigitBoxBase(element) &&
      element.maxLength <= 8
    ) {
      const group = digitGroup(element);
      if (group) {
        for (const box of group) seenBoxes.add(box);
        if (group.some((box) => box.value.trim().length === 0)) {
          matched = group;
          return true;
        }
        return false;
      }
      seenBoxes.add(element);
    }
    if (
      isWholeField(element) &&
      element.maxLength !== 1 &&
      element.value.trim().length === 0
    ) {
      matched = [element];
      return true;
    }
    return false;
  });
  return matched;
}

function fillTarget(doc: Document, code: string): FillTargetResult {
  if (!isOtpCode(code)) {
    return { outcome: idle(false), pendingAdvance: null };
  }
  const allowNumberType = !/[A-Z]/.test(code);

  const active = deepActive(doc);
  if (active instanceof HTMLInputElement) {
    const group = digitGroup(active, allowNumberType);
    if (group) {
      // Never fall through to writeWhole when focused inside a digit group.
      return writeGroupTarget(group, code);
    }
    if (isWholeField(active, allowNumberType, true)) {
      const result = writeWholeTarget(active, code);
      if (result.outcome.filled) return result;
    }
  } else if (
    active instanceof HTMLTextAreaElement &&
    isWholeField(active, allowNumberType, true)
  ) {
    return writeWholeTarget(active, code);
  }

  const whole: OtpField[] = [];
  const boxes: HTMLInputElement[] = [];
  walkFields(doc, (element) => {
    if (
      element instanceof HTMLInputElement &&
      isDigitBoxBase(element, allowNumberType) &&
      element.maxLength <= 8
    ) {
      boxes.push(element);
    }
    if (isWholeField(element, allowNumberType) && element.maxLength !== 1) {
      whole.push(element);
    }
    return false;
  });

  const { matchingEmpty, allGroupedInputs } = collectGroups(
    boxes,
    code,
    allowNumberType,
  );
  if (matchingEmpty.length === 1) {
    const group = matchingEmpty[0];
    if (group) return writeGroupTarget(group, code);
  }
  const emptyWhole = whole.filter(
    (element) =>
      !(element instanceof HTMLInputElement && allGroupedInputs.has(element)) &&
      element.value.length === 0 &&
      (element.maxLength < 0 || element.maxLength >= code.length),
  );
  if (matchingEmpty.length === 0) {
    if (emptyWhole.length === 1) {
      const field = emptyWhole[0];
      if (field) return writeWholeTarget(field, code);
    }
    if (emptyWhole.length > 1) {
      // Prefer explicit autocomplete="one-time-code" or strong hint over heuristics.
      const explicitOneTime = emptyWhole.filter((field) => isOneTime(field));
      if (explicitOneTime.length === 1 && explicitOneTime[0]) {
        return writeWholeTarget(explicitOneTime[0], code);
      }
      const strongHinted = emptyWhole.filter((field) =>
        STRONG_OTP_HINT.test(fieldText(field)),
      );
      if (strongHinted.length === 1 && strongHinted[0]) {
        return writeWholeTarget(strongHinted[0], code);
      }
    }
  }
  return { outcome: idle(false), pendingAdvance: null };
}

export function fillOtp(
  doc: Document,
  code: string,
  options: FillOptions = {},
): FillOutcome {
  const autoSubmit = options.autoSubmit !== false;
  const result = fillTarget(doc, code);
  const { pendingAdvance } = result;
  if (!pendingAdvance) return result.outcome;
  try {
    if (pendingAdvance.wasAutoSubmitted()) {
      return { filled: true, enter: false, submitted: true };
    }
    if (!autoSubmit) return result.outcome;
    return advance(pendingAdvance.element, pendingAdvance.expected);
  } finally {
    pendingAdvance.cleanup();
  }
}

export async function fillOtpAsync(
  doc: Document,
  code: string,
  options: FillOptions = {},
): Promise<FillOutcome> {
  const autoSubmit = options.autoSubmit !== false;
  const result = fillTarget(doc, code);
  const { pendingAdvance } = result;
  if (!pendingAdvance) return result.outcome;
  try {
    if (pendingAdvance.wasAutoSubmitted()) {
      return { filled: true, enter: false, submitted: true };
    }
    if (!autoSubmit) return result.outcome;
    await waitForFrameworkSettle();
    if (pendingAdvance.wasAutoSubmitted()) {
      return { filled: true, enter: false, submitted: true };
    }
    if (!pendingAdvance.isStillHeld()) return idle(true);
    return advance(pendingAdvance.element, pendingAdvance.expected);
  } finally {
    pendingAdvance.cleanup();
  }
}
