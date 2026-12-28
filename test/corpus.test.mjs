import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractCode } from '../dist-test/extract-code.mjs';
import { mailFrom } from '../dist-test/fastmail.mjs';
import { extractMagicLink } from '../dist-test/magic-link.mjs';
import { jmapEnvelope } from './helpers/jmap.mjs';

test('corpus: true-positive OTP SMS and emails', () => {
  const cases = [
    {
      name: 'Venmo-style SMS',
      text: 'Venmo: Your verification code is 482913. Do not share this code with anyone.',
      expected: '482913',
    },
    {
      name: 'Bank SMS',
      text: 'Acme Bank Alert: Your one-time passcode is 739104. It expires in 10 minutes.',
      expected: '739104',
    },
    {
      name: 'GitHub 2FA email',
      text: 'Your GitHub launch code is 814206. Please enter this verification code to continue.',
      expected: '814206',
    },
    {
      name: 'Stripe login code',
      text: 'Your Stripe verification code is: 305-842. Enter it to verify your sign-in.',
      expected: '305842',
    },
    {
      name: 'AWS MFA / verification code',
      text: 'AWS verification code\nUse the following code to verify your email address:\n629471\nThis code expires in 15 minutes.',
      expected: '629471',
    },
    {
      name: 'Google G-code style',
      text: 'G-591024 is your Google verification code.',
      expected: '591024',
    },
    {
      name: 'Apple Account code',
      text: 'Your Apple Account code is: 904 217. Do not share it with anyone.',
      expected: '904217',
    },
    {
      name: 'Cloudflare login code',
      text: 'Your Cloudflare authentication code is 274819. If you did not request this, change your password.',
      expected: '274819',
    },
    {
      name: 'Discord security code',
      text: 'Your Discord security code is 640928. Expires in 5 minutes.',
      expected: '640928',
    },
    {
      name: 'Linear login code',
      text: 'Your Linear login code is 581349. Enter it in the browser tab where you requested access.',
      expected: '581349',
    },
    {
      name: 'PayPal security code',
      text: 'PayPal: 193847 is your security code. Don’t share your code.',
      expected: '193847',
    },
    {
      name: 'Hyphenated 8-digit code',
      text: 'Your one-time verification code is 4821-9037.',
      expected: '48219037',
    },
    {
      name: 'HTML split-digit spans',
      html: '<p>Your verification code:</p><div><span>5</span><span>2</span><span>8</span><span>1</span><span>9</span><span>4</span></div>',
      expected: '528194',
    },
    {
      name: 'Rasco/VTEX login email (pt_BR)',
      html: '<p>Código de Acesso</p><p>Seu Código é:</p><div>388275</div><p>Olá, Caio! Para continuar com segurança, volte à página de login e insira o código acima para confirmar sua identidade.</p>',
      expected: '388275',
    },
    {
      name: 'Rasco/VTEX login email (pt_PT)',
      html: '<p>Código de Acesso</p><p>O seu código é:</p><div>491826</div><p>Olá, João! Para continuar em segurança, volte à página de início de sessão e introduza o código acima para confirmar a sua identidade.</p>',
      expected: '491826',
    },
    {
      name: 'Rasco/VTEX login email (es)',
      html: '<p>Código de Acceso</p><p>Tu código es:</p><div>572914</div><p>¡Hola, Carlos! Para continuar de forma segura, vuelve a la página de inicio de sesión e ingresa el código anterior para confirmar tu identidad.</p>',
      expected: '572914',
    },
    {
      name: 'Rasco/VTEX login email (fr)',
      html: "<p>Code d'accès</p><p>Votre code est :</p><div>648203</div><p>Bonjour, Camille ! Pour continuer en toute sécurité, retournez sur la page de connexion et saisissez le code ci-dessus pour confirmer votre identité.</p>",
      expected: '648203',
    },
    {
      name: 'Rasco/VTEX login email (zh_CN)',
      html: '<p>访问验证码</p><p>您的验证码是：</p><div>719384</div><p>您好，小明！为确保安全，请返回登录页面并输入上方验证码以确认您的身份。</p>',
      expected: '719384',
    },
    {
      name: 'Rasco/VTEX login email (zh_TW)',
      html: '<p>存取驗證碼</p><p>您的驗證碼是：</p><div>826419</div><p>您好，小華！為確保安全，請返回登入頁面並輸入上方驗證碼以確認您的身分。</p>',
      expected: '826419',
    },
    {
      name: 'Rasco/VTEX login email (de)',
      html: '<p>Zugangscode</p><p>Ihr Code lautet:</p><div>934712</div><p>Hallo, Lukas! Um sicher fortzufahren, kehren Sie zur Anmeldeseite zurück und geben Sie den obigen Code ein, um Ihre Identität zu bestätigen.</p>',
      expected: '934712',
    },
    {
      name: 'Rasco/VTEX login email (it)',
      html: '<p>Codice di accesso</p><p>Il tuo codice è:</p><div>285931</div><p>Ciao, Marco! Per continuare in sicurezza, torna alla pagina di accesso e inserisci il codice sopra per confermare la tua identità.</p>',
      expected: '285931',
    },
    {
      name: 'Rasco/VTEX login email (ja)',
      html: '<p>アクセスコード</p><p>あなたのコード：</p><div>394827</div><p>こんにちは、太郎さん！安全に続行するため、ログインページに戻り、上記のコードを入力して本人確認を完了してください。</p>',
      expected: '394827',
    },
    {
      name: 'Rasco/VTEX login email (ko)',
      html: '<p>액세스 코드</p><p>인증 코드:</p><div>461928</div><p>안녕하세요, 민수님! 안전하게 계속하려면 로그인 페이지로 돌아가 위 코드를 입력하여 본인 확인을 완료하세요.</p>',
      expected: '461928',
    },
    {
      name: 'Rasco/VTEX login email (ru)',
      html: '<p>Код доступа</p><p>Ваш код:</p><div>518294</div><p>Здравствуйте, Иван! Чтобы безопасно продолжить, вернитесь на страницу входа и введите указанный выше код для подтверждения личности.</p>',
      expected: '518294',
    },
    {
      name: 'Rasco/VTEX login email (nl)',
      html: '<p>Toegangscode</p><p>Uw code is:</p><div>627381</div><p>Hallo, Sophie! Ga om veilig door te gaan terug naar de inlogpagina en voer de bovenstaande code in om uw identiteit te bevestigen.</p>',
      expected: '627381',
    },
    {
      name: 'Rasco/VTEX login email (pl)',
      html: '<p>Kod dostępu</p><p>Twój kod to:</p><div>739152</div><p>Cześć, Anna! Aby bezpiecznie kontynuować, wróć na stronę logowania i wpisz powyższy kod, aby potwierdzić swoją tożsamość.</p>',
      expected: '739152',
    },
    {
      name: 'Rasco/VTEX login email (ar)',
      html: '<p>رمز الدخول</p><p>رمزك هو:</p><div>841926</div><p>مرحباً، أحمد! للمتابعة بأمان، عُد إلى صفحة تسجيل الدخول وأدخل الرمز أعلاه لتأكيد هويتك.</p>',
      expected: '841926',
    },
    {
      name: 'Rasco/VTEX login email (hi)',
      html: '<p>एक्सेस कोड</p><p>आपका कोड है:</p><div>952714</div><p>नमस्ते, आरव! सुरक्षित रूप से जारी रखने के लिए, लॉगिन पृष्ठ पर वापस जाएं और अपनी पहचान की पुष्टि करने के लिए ऊपर दिया गया कोड दर्ज करें।</p>',
      expected: '952714',
    },
    {
      name: 'Rasco/VTEX login email (tr)',
      html: '<p>Giriş Kodu</p><p>Kodunuz:</p><div>164829</div><p>Merhaba, Emre! Güvenle devam etmek için giriş sayfasına dönün ve kimliğinizi doğrulamak için yukarıdaki kodu girin.</p>',
      expected: '164829',
    },
    {
      name: 'Rasco/VTEX login email (id)',
      html: '<p>Kode Akses</p><p>Kode Anda adalah:</p><div>275918</div><p>Halo, Budi! Untuk melanjutkan dengan aman, kembali ke halaman masuk dan masukkan kode di atas untuk mengonfirmasi identitas Anda.</p>',
      expected: '275918',
    },
    {
      name: 'Rasco/VTEX login email (vi)',
      html: '<p>Mã truy cập</p><p>Mã của bạn là:</p><div>386142</div><p>Xin chào, Minh! Để tiếp tục an toàn, hãy quay lại trang đăng nhập và nhập mã ở trên để xác nhận danh tính của bạn.</p>',
      expected: '386142',
    },
    {
      name: 'Rasco/VTEX login email (th)',
      html: '<p>รหัสการเข้าถึง</p><p>รหัสของคุณคือ:</p><div>497253</div><p>สวัสดี สมชาย! เพื่อดำเนินการต่ออย่างปลอดภัย โปรดกลับไปที่หน้าเข้าสู่ระบบและกรอกรหัสด้านบนเพื่อยืนยันตัวตนของคุณ</p>',
      expected: '497253',
    },
    {
      name: 'Rasco/VTEX login email (sv)',
      html: '<p>Åtkomstkod</p><p>Din kod är:</p><div>508364</div><p>Hej, Erik! För att fortsätta säkert, återgå till inloggningssidan och ange koden ovan för att bekräfta din identitet.</p>',
      expected: '508364',
    },
    {
      name: 'Rasco/VTEX login email (uk)',
      html: '<p>Код доступу</p><p>Ваш код:</p><div>619475</div><p>Вітаємо, Олено! Щоб безпечно продовжити, поверніться на сторінку входу та введіть код вище для підтвердження вашої особи.</p>',
      expected: '619475',
    },
    {
      name: 'French verification SMS',
      text: "Banque Exemple : Votre code d'accès est 492817. Ne le partagez avec personne.",
      expected: '492817',
    },
    {
      name: 'Arabic verification SMS',
      text: 'رمز التحقق الخاص بك للدخول هو 618294. صالح لمدة 5 دقائق.',
      expected: '618294',
    },
    {
      name: 'Hindi verification SMS',
      text: 'आपका सत्यापन कोड 749201 है। यह 10 मिनट के लिए वैध है।',
      expected: '749201',
    },
    {
      name: 'Thai OTP SMS',
      text: 'รหัสยืนยัน (OTP) ของคุณคือ 583921 ใช้ได้ภายใน 5 นาที',
      expected: '583921',
    },
    {
      name: 'Ukrainian verification SMS',
      text: 'Ваш код підтвердження для входу: 927416.',
      expected: '927416',
    },
    {
      name: 'Vietnamese verification SMS',
      text: 'Mã xác minh của bạn là 384920. Không chia sẻ mã này.',
      expected: '384920',
    },
    {
      name: 'Turkish verification SMS',
      text: 'Giriş doğrulama kodunuz: 615294. 3 dakika geçerlidir.',
      expected: '615294',
    },
  ];

  for (const item of cases) {
    if (item.html) {
      const [hit] = mailFrom(
        jmapEnvelope({
          id: `otp-${item.expected}`,
          subject: item.name,
          preview: '',
          from: [{ name: 'Auth', email: 'auth@acme.example' }],
          receivedAt: '2026-12-20T00:00:00Z',
          htmlBody: [{ partId: 'h1' }],
          bodyValues: { h1: { value: item.html } },
        }),
      );
      assert.equal(extractCode(hit.text), item.expected, item.name);
    } else {
      assert.equal(extractCode(item.text), item.expected, item.name);
    }
  }
});

test('corpus: true-positive magic-link emails', () => {
  const cases = [
    {
      name: 'Notion magic link',
      text: 'Your magic link to sign in to Notion',
      html: '<p>Click the button below to sign in.</p><a href="https://www.notion.so/login/magic-link-9f8e7d6c5b4a3210">Log in to Notion</a>',
      expected: 'https://www.notion.so/login/magic-link-9f8e7d6c5b4a3210',
    },
    {
      name: 'Linear passwordless sign-in',
      text: 'Sign in to Linear',
      html: '<p>Use this one-time link to sign in.</p><a href="https://linear.app/auth/magic?token=LinToken_9xK2mP7qR4tV">Sign in to Linear</a>',
      expected: 'https://linear.app/auth/magic?token=LinToken_9xK2mP7qR4tV',
    },
    {
      name: 'Slack workspace magic link',
      text: 'Confirm your email address to enter workspace',
      html: '<a href="https://acme.slack.com/sso/magic?ticket=xoxt-849201-ab12cd34">Enter workspace</a>',
      expected: 'https://acme.slack.com/sso/magic?ticket=xoxt-849201-ab12cd34',
    },
    {
      name: 'Supabase auth confirm',
      text: 'Your magic link',
      html: '<p>Follow this link to login:</p><a href="https://proj.supabase.co/auth/v1/verify?token=pkce_7a8b9c0d1e2f3456&amp;type=magiclink">Log In</a>',
      expected:
        'https://proj.supabase.co/auth/v1/verify?token=pkce_7a8b9c0d1e2f3456&type=magiclink',
    },
    {
      name: 'Firebase oobCode email link',
      text: 'Sign in to Acme App with this one-time link',
      html: '<a href="https://auth.acme.example/__/auth/action?mode=signIn&amp;oobCode=AbCdEfGhIjKlMnOpQrSt123456">Sign in</a>',
      expected:
        'https://auth.acme.example/__/auth/action?mode=signIn&oobCode=AbCdEfGhIjKlMnOpQrSt123456',
    },
    {
      name: 'Auth0 passwordless email',
      text: 'Passwordless sign-in link',
      html: '<a href="https://acme.us.auth0.com/passwordless/verify_redirect?code=a8F3kL9mP2qR7tV1&amp;connection=email">Verify email</a>',
      expected:
        'https://acme.us.auth0.com/passwordless/verify_redirect?code=a8F3kL9mP2qR7tV1&connection=email',
    },
    {
      name: 'Clerk verification link',
      text: 'Complete your sign-in to Acme',
      html: '<a href="https://clerk.acme.example/v1/verify?token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c">Complete sign-in</a>',
      expected:
        'https://clerk.acme.example/v1/verify?token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
    },
    {
      name: 'Substack / Medium passwordless',
      text: 'Your one-click sign-in link is ready',
      html: '<a href="https://reader.example.test/api/v1/auth/magic?token=550e8400-e29b-41d4-a716-446655440000">Sign in to Reader</a>',
      expected:
        'https://reader.example.test/api/v1/auth/magic?token=550e8400-e29b-41d4-a716-446655440000',
    },
    {
      name: 'Click-tracked magic link with explicit CTA',
      text: 'Click the button below to sign in to Acme.',
      html: '<a href="https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2mP7qR4tV">Sign in to Acme</a>',
      expected: 'https://u123.ct.sendgrid.net/ls/click?upn=u001.x9K2mP7qR4tV',
    },
    {
      name: 'Plain-text bare magic link',
      text: 'Here is your one-time sign-in link for Acme:\nhttps://auth.acme.example/magic-login?token=BareLink987654321.',
      html: '',
      expected: 'https://auth.acme.example/magic-login?token=BareLink987654321',
    },
    {
      name: 'Image button with alt="Sign in"',
      text: 'Use this magic link to access your account.',
      html: '<a href="https://auth.acme.example/magic?token=ImgBtnToken456789"><img alt="Sign in" src="https://cdn.acme.example/btn.png"></a>',
      expected: 'https://auth.acme.example/magic?token=ImgBtnToken456789',
    },
  ];

  for (const item of cases) {
    assert.equal(
      extractMagicLink(item.text, item.html),
      item.expected,
      item.name,
    );
  }
});

test('corpus: false-positive emails return no OTP, no magic link, and flag bulk headers', () => {
  const cases = [
    {
      id: 'fp-reddit-reply',
      subject: 'u/dev_2026 replied to your comment in r/browsers',
      preview: 'Interesting idea!',
      from: [{ name: 'Reddit', email: 'noreply@reddit.example.test' }],
      receivedAt: '2026-12-20T04:30:02Z',
      'header:List-Unsubscribe': '<mailto:unsub@reddit.example.test>',
      html: `
        <style>.text{color:#123456;background:#987654}</style>
        <p>You have a new reply from u/dev_2026 &bull; 3m ago</p>
        <a href="https://click.reddit.example.test/CL0/https:%2F%2Fwww.reddit.example.test%2Fr%2Fbrowsers%2Fcomments%2F1abc23%2Fpost%2F/1/010001a2/Sig9xK2auth456token=998">View Reply</a>
        <p>548 Market St #16093, San Francisco, CA 94104-5401</p>
      `,
      expectBulk: true,
    },
    {
      id: 'fp-github-ci',
      subject: '[org/app] Run failed: CI - main (7c03fe1)',
      preview: 'Workflow run failed',
      from: [{ name: 'GitHub', email: 'noreply@github.example.test' }],
      receivedAt: '2026-12-20T05:10:00Z',
      'header:List-Unsubscribe': '<mailto:unsub@github.example.test>',
      'header:Precedence': 'list',
      html: `
        <p>[org/app] CI workflow run failed in 42s (run id 50652774944).</p>
        <a href="https://github.example.test/org/app/actions/runs/50652774944">View workflow run</a>
        <a href="https://github.example.test/login?return_to=https%3A%2F%2Fgithub.example.test%2Forg%2Fapp%2Factions">View results</a>
      `,
      expectBulk: true,
    },
    {
      id: 'fp-bank-secure-message',
      subject: 'RE: Account inquiry',
      preview: 'Sign in to read your new secure message',
      from: [{ name: 'Example Bank', email: 'alerts@bank.example.test' }],
      receivedAt: '2026-12-20T06:00:00Z',
      html: `
        <h1>Sign in to read your new secure message</h1>
        <p>RE: Account inquiry. The secure message will expire on 03/21/2027.</p>
        <a href="https://secure.bank.example.test/web/auth/nav?navKey=requestDashboard&amp;sid=X9k2Lp7Qv4Rm8Wz1">Read Secure Message</a>
        <a href="https://www.bank.example.test/digital/login-secure-message">Secure Message Center</a>
      `,
      expectBulk: false,
    },
    {
      id: 'fp-monthly-statement',
      subject: 'Your monthly statement is ready',
      preview: 'Log in to view your monthly statement',
      from: [{ name: 'Example Bank', email: 'statements@bank.example.test' }],
      receivedAt: '2026-12-20T07:00:00Z',
      html: `
        <p>Log in to view your monthly statement for account ending 4821.</p>
        <p>Current balance: $1,234.56 as of 12/20/2026.</p>
        <a href="https://portal.bank.example.test/auth/session?token=StmT9xK2mP7qR4tV">View statement</a>
      `,
      expectBulk: false,
    },
    {
      id: 'fp-order-shipping',
      subject: 'Order confirmation #849201 — your order has shipped',
      preview: 'Track your package',
      from: [{ name: 'Shop Example', email: 'orders@shop.example.test' }],
      receivedAt: '2026-12-20T08:00:00Z',
      'header:List-Unsubscribe': '<https://shop.example.test/unsub>',
      html: `
        <p>Order #849201 has shipped! Sign in to track your package.</p>
        <a href="https://shop.example.test/auth/sso?token=Ord9xK2mP7qR4tV1">Track your order</a>
      `,
      expectBulk: true,
    },
    {
      id: 'fp-promo-newsletter',
      subject: 'Winter Sale: Use code 482913 for 20% off',
      preview: 'Weekly digest deals inside',
      from: [{ name: 'Acme Deals', email: 'deals@acme.example.test' }],
      receivedAt: '2026-12-20T09:00:00Z',
      'header:List-Unsubscribe': '<mailto:unsub@acme.example.test>',
      'header:Precedence': 'bulk',
      html: `
        <p>Use promo code 482913 at checkout for 20% off this week.</p>
        <a href="https://auth.acme.example.test/magic?token=Promo9xK2mP7qR4tV">Sign in to claim</a>
      `,
      expectBulk: true,
    },
    {
      id: 'fp-security-alert',
      subject: 'Security alert: New sign-in from Chrome',
      preview: 'Review recent activity',
      from: [{ name: 'Acme Security', email: 'security@acme.example.test' }],
      receivedAt: '2026-12-20T10:00:00Z',
      html: `
        <p>We noticed a new sign-in from Chrome on Windows.</p>
        <a href="https://acme.example.test/auth/reset-password?token=Reset9xK2mP7qR4tV">Reset your password</a>
        <a href="https://acme.example.test/session/lock?token=Lock9xK2mP7qR4tV1">Wasn't me — lock account</a>
      `,
      expectBulk: false,
    },
    {
      id: 'fp-static-links',
      subject: 'Account resources',
      preview: 'Helpful links',
      from: [{ name: 'Acme Support', email: 'help@acme.example.test' }],
      receivedAt: '2026-12-20T11:00:00Z',
      html: `
        <a href="https://acme.example.test/login">Sign in</a>
        <a href="https://acme.example.test/customer-service">Customer Service</a>
        <a href="https://acme.example.test/privacy-security">Privacy Center</a>
        <a href="https://acme.example.test/account-settings">Account Settings</a>
      `,
      expectBulk: false,
    },
    {
      id: 'fp-duration-zip-corp-year',
      subject: 'Security policy update',
      preview: 'Verification session timeout updated',
      from: [{ name: 'Acme Corp', email: 'notice@acme.example.test' }],
      receivedAt: '2026-12-20T12:00:00Z',
      html: `
        <p>Your verification session expires in 3600 seconds.</p>
        <p>548 Market St, San Francisco, CA 94107</p>
        <p>Acme Inc. 2026</p>
      `,
      expectBulk: false,
    },
  ];

  for (const item of cases) {
    const record = {
      id: item.id,
      subject: item.subject,
      preview: item.preview,
      from: item.from,
      receivedAt: item.receivedAt,
      htmlBody: [{ partId: 'h1' }],
      bodyValues: { h1: { value: item.html } },
      ...(item['header:List-Unsubscribe']
        ? { 'header:List-Unsubscribe': item['header:List-Unsubscribe'] }
        : {}),
      ...(item['header:Precedence']
        ? { 'header:Precedence': item['header:Precedence'] }
        : {}),
    };
    const [hit] = mailFrom(jmapEnvelope(record));
    assert.equal(
      hit.magicLink,
      null,
      `${item.id}: expected magicLink === null`,
    );
    if (item.expectBulk) {
      assert.equal(hit.isBulk, true, `${item.id}: expected isBulk === true`);
    } else {
      assert.equal(hit.isBulk, undefined, `${item.id}: expected non-bulk`);
      assert.equal(extractCode(hit.text), null, `${item.id}: expected no OTP`);
    }
  }
});

test('corpus: false-positive SMS return no OTP and no magic link', () => {
  const smsCases = [
    {
      name: 'Appointment reminder with physical door code',
      text: 'Clinic reminds you of your appointment on Wednesday, Apr 12, 2026 at 10:30 AM for 45 min. Please note for in person appointments our door code is 482913 then press button at the bottom to unlock.',
    },
    {
      name: 'Short colon door/gate code',
      text: 'Delivery instructions — Gate code: 482913',
    },
    {
      name: 'Promo SMS with percent off before code keyword',
      text: 'Acme Store: Thanks for joining Acme. Take 15% off your order with code SAVE15. We will keep you in the loop on new launches.',
    },
    {
      name: 'Promo SMS with dollar off after code keyword',
      text: 'Acme Store: Use code DEAL20 for $20 off your next purchase!',
    },
    {
      name: 'Security alert SMS with "If this wasn\'t you" bare link',
      text: "We noticed a login to your Acme account from a new device or browser at 3:45 PM CDT on March 12. If this wasn't you, let us know: https://account.acme.example/secure?token=AlertTok987654321&type=device",
    },
    {
      name: 'Marketing SMS whose URL path contains /login/<token>',
      text: "Don't just pick 20 years: the right term depends on your situation. Tell us a little about yourself, and we'll find a policy that works for you: https://app.acme.example/login/AbCdEfGhIjKlMnOpQrStUvWx Msg&data rates may apply. Text STOP to quit.",
    },
    {
      name: 'Clinic discharge documents ready SMS with /auth/signin link',
      text: 'Hi, there are discharge documents ready from a recent visit to Acme Clinic. Tap the link for access: https://portal.acme.example/care/auth/signin?token=ClinicTok987654321 To opt out reply STOP.',
    },
    {
      name: 'Portuguese promo SMS with cupom and percentage discount',
      text: 'Loja Exemplo: Ganhe 20% de desconto na sua próxima compra com o código promocional 482913!',
    },
    {
      name: 'Portuguese order tracking SMS',
      text: 'Seu pedido foi postado. Código de rastreamento: 849201.',
    },
    {
      name: 'French postal code SMS',
      text: 'Livraison prévue à votre adresse, code postal 75001.',
    },
    {
      name: 'German promo voucher SMS',
      text: 'Sichern Sie sich 15% Rabatt mit dem Gutscheincode 482913.',
    },
    {
      name: 'Russian promo code SMS',
      text: 'Скидка 20% на первый заказ! Ваш промокод: 482913.',
    },
    {
      name: 'Hindi postal PIN code SMS',
      text: 'आपका डिलीवरी पिन कोड 110001 अपडेट किया गया है।',
    },
    {
      name: 'Thai discount code SMS',
      text: 'รับส่วนลด 20% ใช้รหัสส่วนลด 482913 เมื่อสั่งซื้อวันนี้',
    },
  ];

  for (const item of smsCases) {
    assert.equal(extractCode(item.text), null, `${item.name}: expected no OTP`);
    assert.equal(
      extractMagicLink(item.text),
      null,
      `${item.name}: expected no magic link`,
    );
  }
});
