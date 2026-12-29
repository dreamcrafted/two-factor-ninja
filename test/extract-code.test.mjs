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

test('extractCode regression: Rasco/VTEX login email across all 21 non-English locale variants', () => {
  const locales = [
    {
      locale: 'pt_BR',
      code: '388275',
      text: [
        'Código de Acesso',
        'Seu Código é:',
        '388275',
        'Olá, Caio!',
        'Para continuar com segurança, volte à página de login e insira o código acima para confirmar sua identidade.',
      ].join('\n'),
    },
    {
      locale: 'pt_PT',
      code: '491826',
      text: [
        'Código de Acesso',
        'O seu código é:',
        '491826',
        'Olá, João!',
        'Para continuar em segurança, volte à página de início de sessão e introduza o código acima para confirmar a sua identidade.',
      ].join('\n'),
    },
    {
      locale: 'es',
      code: '572914',
      text: [
        'Código de Acceso',
        'Tu código es:',
        '572914',
        '¡Hola, Carlos!',
        'Para continuar de forma segura, vuelve a la página de inicio de sesión e ingresa el código anterior para confirmar tu identidad.',
      ].join('\n'),
    },
    {
      locale: 'fr',
      code: '648203',
      text: [
        "Code d'accès",
        'Votre code est :',
        '648203',
        'Bonjour, Camille !',
        'Pour continuer en toute sécurité, retournez sur la page de connexion et saisissez le code ci-dessus pour confirmer votre identité.',
      ].join('\n'),
    },
    {
      locale: 'zh_CN',
      code: '719384',
      text: [
        '访问验证码',
        '您的验证码是：',
        '719384',
        '您好，小明！',
        '为确保安全，请返回登录页面并输入上方验证码以确认您的身份。',
      ].join('\n'),
    },
    {
      locale: 'zh_TW',
      code: '826419',
      text: [
        '存取驗證碼',
        '您的驗證碼是：',
        '826419',
        '您好，小華！',
        '為確保安全，請返回登入頁面並輸入上方驗證碼以確認您的身分。',
      ].join('\n'),
    },
    {
      locale: 'de',
      code: '934712',
      text: [
        'Zugangscode',
        'Ihr Code lautet:',
        '934712',
        'Hallo, Lukas!',
        'Um sicher fortzufahren, kehren Sie zur Anmeldeseite zurück und geben Sie den obigen Code ein, um Ihre Identität zu bestätigen.',
      ].join('\n'),
    },
    {
      locale: 'it',
      code: '285931',
      text: [
        'Codice di accesso',
        'Il tuo codice è:',
        '285931',
        'Ciao, Marco!',
        'Per continuare in sicurezza, torna alla pagina di accesso e inserisci il codice sopra per confermare la tua identità.',
      ].join('\n'),
    },
    {
      locale: 'ja',
      code: '394827',
      text: [
        'アクセスコード',
        'あなたのコード：',
        '394827',
        'こんにちは、太郎さん！',
        '安全に続行するため、ログインページに戻り、上記のコードを入力して本人確認を完了してください。',
      ].join('\n'),
    },
    {
      locale: 'ko',
      code: '461928',
      text: [
        '액세스 코드',
        '인증 코드:',
        '461928',
        '안녕하세요, 민수님!',
        '안전하게 계속하려면 로그인 페이지로 돌아가 위 코드를 입력하여 본인 확인을 완료하세요.',
      ].join('\n'),
    },
    {
      locale: 'ru',
      code: '518294',
      text: [
        'Код доступа',
        'Ваш код:',
        '518294',
        'Здравствуйте, Иван!',
        'Чтобы безопасно продолжить, вернитесь на страницу входа и введите указанный выше код для подтверждения личности.',
      ].join('\n'),
    },
    {
      locale: 'nl',
      code: '627381',
      text: [
        'Toegangscode',
        'Uw code is:',
        '627381',
        'Hallo, Sophie!',
        'Ga om veilig door te gaan terug naar de inlogpagina en voer de bovenstaande code in om uw identiteit te bevestigen.',
      ].join('\n'),
    },
    {
      locale: 'pl',
      code: '739152',
      text: [
        'Kod dostępu',
        'Twój kod to:',
        '739152',
        'Cześć, Anna!',
        'Aby bezpiecznie kontynuować, wróć na stronę logowania i wpisz powyższy kod, aby potwierdzić swoją tożsamość.',
      ].join('\n'),
    },
    {
      locale: 'ar',
      code: '841926',
      text: [
        'رمز الدخول',
        'رمزك هو:',
        '841926',
        'مرحباً، أحمد!',
        'للمتابعة بأمان، عُد إلى صفحة تسجيل الدخول وأدخل الرمز أعلاه لتأكيد هويتك.',
      ].join('\n'),
    },
    {
      locale: 'hi',
      code: '952714',
      text: [
        'एक्सेस कोड',
        'आपका कोड है:',
        '952714',
        'नमस्ते, आरव!',
        'सुरक्षित रूप से जारी रखने के लिए, लॉगिन पृष्ठ पर वापस जाएं और अपनी पहचान की पुष्टि करने के लिए ऊपर दिया गया कोड दर्ज करें।',
      ].join('\n'),
    },
    {
      locale: 'tr',
      code: '164829',
      text: [
        'Giriş Kodu',
        'Kodunuz:',
        '164829',
        'Merhaba, Emre!',
        'Güvenle devam etmek için giriş sayfasına dönün ve kimliğinizi doğrulamak için yukarıdaki kodu girin.',
      ].join('\n'),
    },
    {
      locale: 'id',
      code: '275918',
      text: [
        'Kode Akses',
        'Kode Anda adalah:',
        '275918',
        'Halo, Budi!',
        'Untuk melanjutkan dengan aman, kembali ke halaman masuk dan masukkan kode di atas untuk mengonfirmasi identitas Anda.',
      ].join('\n'),
    },
    {
      locale: 'vi',
      code: '386142',
      text: [
        'Mã truy cập',
        'Mã của bạn là:',
        '386142',
        'Xin chào, Minh!',
        'Để tiếp tục an toàn, hãy quay lại trang đăng nhập và nhập mã ở trên để xác nhận danh tính của bạn.',
      ].join('\n'),
    },
    {
      locale: 'th',
      code: '497253',
      text: [
        'รหัสการเข้าถึง',
        'รหัสของคุณคือ:',
        '497253',
        'สวัสดี สมชาย!',
        'เพื่อดำเนินการต่ออย่างปลอดภัย โปรดกลับไปที่หน้าเข้าสู่ระบบและกรอกรหัสด้านบนเพื่อยืนยันตัวตนของคุณ',
      ].join('\n'),
    },
    {
      locale: 'sv',
      code: '508364',
      text: [
        'Åtkomstkod',
        'Din kod är:',
        '508364',
        'Hej, Erik!',
        'För att fortsätta säkert, återgå till inloggningssidan och ange koden ovan för att bekräfta din identitet.',
      ].join('\n'),
    },
    {
      locale: 'uk',
      code: '619475',
      text: [
        'Код доступу',
        'Ваш код:',
        '619475',
        'Вітаємо, Олено!',
        'Щоб безпечно продовжити, поверніться на сторінку входу та введіть код вище для підтвердження вашої особи.',
      ].join('\n'),
    },
  ];

  assert.equal(locales.length, 21);
  for (const item of locales) {
    assert.equal(
      extractCode(item.text),
      item.code,
      `Rasco/VTEX ${item.locale}`,
    );
  }
});

test('extractCode supports all 20 target languages with Unicode-safe boundaries', () => {
  const cases = [
    ['pt-BR', 'Seu código de verificação é 482913. Não compartilhe.', '482913'],
    [
      'pt-PT',
      'O seu código de acesso é 739104. Válido por 5 minutos.',
      '739104',
    ],
    ['pt-PT-otp', 'A sua palavra-passe única é 618294.', '618294'],
    ['es', 'Tu código de verificación es 529184. No lo compartas.', '529184'],
    ['es-clave', 'Tu clave única de acceso es 847291.', '847291'],
    ['fr', 'Votre code de vérification est 394821.', '394821'],
    ['fr-access', "Votre code d'accès à usage unique : 602914", '602914'],
    ['fr-otp', 'Votre mot de passe à usage unique est 112233.', '112233'],
    ['zh-CN', '您的登录验证码是246810，10分钟内有效。', '246810'],
    ['zh-CN-dyn', '您的动态密码为839201，请勿泄露。', '839201'],
    ['zh-TW', '您的身分驗證碼為748291，請於5分鐘內輸入。', '748291'],
    ['de', 'Ihr Bestätigungscode lautet 482913.', '482913'],
    ['de-einmal', 'Ihr Einmalpasswort für die Anmeldung: 905172', '905172'],
    ['it', 'Il tuo codice di verifica è 619482.', '619482'],
    ['it-mono', 'La tua password monouso è 384729.', '384729'],
    ['ja', '確認コードは482913です。10分間有効です。', '482913'],
    ['ja-otp', 'ワンタイムパスワード：751904', '751904'],
    ['ko', '인증번호는482913입니다. 타인에게 공유하지 마세요.', '482913'],
    ['ko-otp', '일회용 비밀번호는 629184 입니다.', '629184'],
    ['ru', 'Ваш код подтверждения: 482913. Никому не сообщайте.', '482913'],
    ['ru-otp', 'Одноразовый пароль для входа: 738291', '738291'],
    ['nl', 'Je verificatiecode is 482913.', '482913'],
    ['nl-otp', 'Uw eenmalige toegangscode: 819273', '819273'],
    ['pl', 'Twój kod weryfikacyjny to 482913.', '482913'],
    ['pl-otp', 'Twoje hasło jednorazowe: 593821', '593821'],
    ['ar', 'رمز التحقق الخاص بك هو 482913. لا تشاركه مع أحد.', '482913'],
    ['ar-kood', 'كود الدخول المؤقت: 719284', '719284'],
    [
      'hi',
      'आपका सत्यापन कोड 482913 है। इसे किसी के साथ साझा न करें।',
      '482913',
    ],
    ['hi-otp', 'आपका ओटीपी 639182 है।', '639182'],
    ['tr', 'Doğrulama kodunuz: 482913. Kimseyle paylaşmayın.', '482913'],
    ['tr-upper', 'GİRİŞ KODU: 718293', '718293'],
    ['id', 'Kode verifikasi Anda adalah 482913. Berlaku 5 menit.', '482913'],
    [
      'vi',
      'Mã xác minh của bạn là 482913. Có hiệu lực trong 5 phút.',
      '482913',
    ],
    ['vi-sec', 'Mã bảo mật đăng nhập: 918273', '918273'],
    ['th', 'รหัสยืนยันของคุณคือ 482913 ใช้งานได้ภายใน 5 นาที', '482913'],
    ['th-otp', 'รหัสผ่านครั้งเดียวของคุณคือ738291', '738291'],
    ['sv', 'Din verifieringskod är 482913.', '482913'],
    ['sv-otp', 'Din engångskod för inloggning: 649182', '649182'],
    ['uk', 'Ваш код підтвердження: 482913. Нікому не передавайте.', '482913'],
    ['uk-sec', 'Код безпеки для входу: 829174', '829174'],
  ];

  for (const [lang, text, expected] of cases) {
    assert.equal(extractCode(text), expected, `${lang}: ${text}`);
  }
});

test('extractCode rejects localized non-OTP prefixes, durations, phones, currencies, and years', () => {
  const negatives = [
    // Postal / ZIP / CEP / PLZ / CAP / PIN code (India)
    'Seu código postal (CEP) é 01310',
    'CEP: 01310-100',
    'O seu código postal é 1000-001',
    'Tu código postal es 28001',
    'Votre code postal est 75001',
    '您的邮政编码是 100000',
    '您的郵遞區號：10001',
    'Ihre Postleitzahl PLZ: 10115',
    'Il tuo codice postale CAP: 00184',
    'Uw postcode is 1012',
    'Twój kod pocztowy to 00-950',
    'Почтовый индекс: 101000',
    'Поштовий індекс: 01001',
    'Postnummer: 11122',
    'Posta kodu: 34000',
    'Kode pos Anda: 12190',
    'Mã bưu chính: 700000',
    'الرمز البريدي: 11564',
    'आपका पिन कोड 110001 है',
    'รหัสไปรษณีย์ของคุณคือ 10110',
    '郵便番号：1000001',
    '우편번호: 04524',
    // Promo / coupon / discount
    'Use o código promocional 482913 para 20% de desconto',
    'Cupom de desconto: 482913',
    'Cupão de desconto: 482913',
    'Cupón de descuento: 482913',
    'Utilisez le code promo 482913 pour 15% de réduction',
    '您的优惠码：482913',
    '您的優惠碼：482913',
    'Ihr Gutscheincode für 20% Rabatt: 482913',
    'Codice sconto 482913 per 15% di sconto',
    'Kortingscode: 482913 voor 15% korting',
    'Kod rabatowy: 482913',
    'Ваш промокод на скидку 20%: 482913',
    'Ваш промокод на знижку 20%: 482913',
    'Rabattkod 482913 för 15% rabatt',
    'İndirim kodu: 482913',
    'Kode promo: 482913 untuk diskon 20%',
    'Mã giảm giá: 482913',
    'كود الخصم: 482913',
    'استخدم كود خصم 482913 لخصم 20%',
    'प्रोमो कोड: 482913',
    'ใช้รหัสส่วนลด 482913 ลด 20%',
    // Order / invoice / tracking / error / door / Wi-Fi
    'Código do pedido: 849201',
    'Código de rastreamento: 849201',
    'Código de erro: 5024',
    "Code d'erreur : 5024",
    'Bestellnummer: 849201',
    'Код ошибки: 5024',
    'Код помилки: 5024',
    'รหัสอ้างอิง: 849201',
    'Mã đơn hàng: 849201',
    // Localized range / duration units
    'Seu código expira em 10-15 minutos',
    'Ваш код подтверждения действует 3600 секунд',
    'Ihr Bestätigungscode gilt 1200 Sekunden',
    '验证码有效期为1200秒',
    '인증번호 유효시간은 1800초입니다',
    'رمز التحقق صالح لمدة 1200 ثانية',
    'รหัสยืนยันใช้ได้ภายใน 1200 วินาที',
    // Localized phone call context
    'Erro no código de verificação. Ligue 555-0199',
    'Erreur de code. Appelez 555-0199',
    'Ошибка кода подтверждения. Позвоните 555-0199',
    'خطأ في رمز التحقق. اتصل 555-0199',
    // Localized months, corp suffixes, and year suffixes
    'Seu código expira em 12 de março de 2026',
    'Votre code expire le 15 janvier 2026',
    'Ihr Bestätigungscode gilt bis März 2026',
    'Ваш код действует до 15 марта 2026',
    'Código de acesso — Empresa Ltda. 2026',
    '验证码通知 2026年',
    '인증번호 안내 2026년',
    // Localized currencies
    'Código de acesso: R$ 1250',
    'Código: 1250 BRL',
    '認証コード：1500円',
    '인증번호: 5000원',
  ];

  for (const text of negatives) {
    assert.equal(extractCode(text), null, `expected null for: ${text}`);
  }
});

test('extractCode localized truncated password-reset fallback', () => {
  assert.equal(extractCode('Redefinição de senha\n388275 é o seu'), '388275');
  assert.equal(
    extractCode('Réinitialisation du mot de passe\n482913 est votre'),
    '482913',
  );
  assert.equal(
    extractCode('Redefinição de senha\n388275 é o seu pedido'),
    null,
  );
});

test('extractCode handles Rasco/VTEX email with CNPJ and CEP footer without false candidates', () => {
  const fullEmail = [
    'Seu Código é:',
    '012385',
    'Olá, Caio!',
    'Para continuar com segurança, volte à página de login e insira o código acima para confirmar sua identidade.',
    '© 2026, RASCO - CNPJ: 45.372.128/0005-48 | AVENIDA PREFEITO SAMUEL BATISTA CRUZ,',
    'Nº.S/N - TRES BARRAS - LINHARES - ES | CEP: 29907-045.',
  ].join('\n');
  const explained = explainCode(fullEmail);
  assert.equal(explained.code, '012385');
  assert.ok(!explained.candidates.includes('000548'));
  assert.ok(!explained.candidates.includes('29907045'));

  const footerOnly = [
    'Seu Código é:',
    '© 2026, RASCO - CNPJ: 45.372.128/0005-48 | AVENIDA PREFEITO SAMUEL BATISTA CRUZ,',
    'Nº.S/N - TRES BARRAS - LINHARES - ES | CEP: 29907-045.',
  ].join('\n');
  assert.equal(extractCode(footerOnly), null);
});
