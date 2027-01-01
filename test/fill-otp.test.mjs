import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  fillOtp,
  fillOtpAsync,
  findOtpAnchorElements,
  hasOtpField,
  shouldRequestSubmit,
} from '../dist-test/fill-otp.mjs';
import { withDomStubs } from './helpers/dom-stub.mjs';

test('submit only when the code is still there and Enter did not handle it', () => {
  assert.equal(
    shouldRequestSubmit({
      held: true,
      enterHandled: false,
      enabledSubmitters: 1,
    }),
    true,
  );
  assert.equal(
    shouldRequestSubmit({
      held: true,
      enterHandled: false,
      enabledSubmitters: 1,
      autoSubmit: false,
    }),
    false,
  );
  assert.equal(
    shouldRequestSubmit({
      held: true,
      enterHandled: true,
      enabledSubmitters: 1,
    }),
    false,
  );
  assert.equal(
    shouldRequestSubmit({
      held: false,
      enterHandled: false,
      enabledSubmitters: 1,
    }),
    false,
  );
  assert.equal(
    shouldRequestSubmit({
      held: true,
      enterHandled: false,
      enabledSubmitters: 0,
    }),
    false,
  );
  assert.equal(
    shouldRequestSubmit({
      held: true,
      enterHandled: false,
      enabledSubmitters: 2,
    }),
    false,
  );
});

test('fillOtp fills the input without pressing Enter or submitting when autoSubmit is false', () => {
  withDomStubs(({ StubElement, StubHTMLInputElement, makeDoc, makeForm }) => {
    const form = makeForm(() => {
      throw new Error(
        'requestSubmit must not be called when autoSubmit is false',
      );
    });
    const root = new StubElement();
    const input = new StubHTMLInputElement({
      id: 'otp',
      autocomplete: 'one-time-code',
      inputMode: 'numeric',
      width: 100,
      height: 30,
      form,
    });
    root.append(input);
    const doc = makeDoc(root, input);

    const outcome = fillOtp(doc, '482913', { autoSubmit: false });
    assert.equal(input.value, '482913');
    assert.deepEqual(outcome, { filled: true, enter: false, submitted: false });
    assert.deepEqual(input.events, ['input', 'change']);

    const textInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      inputMode: 'numeric',
      form,
    });
    textInput.ownerDocument = doc;
    doc.activeElement = textInput;
    const alnumOutcome = fillOtp(doc, 'AB34CD56', { autoSubmit: false });
    assert.equal(textInput.value, 'AB34CD56');
    assert.equal(alnumOutcome.filled, true);

    const numInput = new StubHTMLInputElement({
      type: 'number',
      autocomplete: 'one-time-code',
      inputMode: 'numeric',
      form,
    });
    numInput.ownerDocument = doc;
    doc.activeElement = numInput;
    const skipped = fillOtp(doc, 'AB34CD56', { autoSubmit: false });
    assert.equal(numInput.value, '');
    assert.equal(skipped.filled, false);
  });
});

test('fillOtp accepts phone-labeled OTP fields, strong-hint text inputs, and paste-friendly 6-box groups while rejecting phone and card inputs', () => {
  withDomStubs(({ StubElement, StubHTMLInputElement, makeDoc }) => {
    const root1 = new StubElement();
    const venmoInput = new StubHTMLInputElement({
      id: 'phone-verification-code',
      type: 'text',
      labels: [{ textContent: 'Enter the 6-digit code sent to your phone' }],
    });
    root1.append(venmoInput);
    const doc1 = makeDoc(root1);
    assert.equal(hasOtpField(doc1), true);
    assert.equal(fillOtp(doc1, '894243', { autoSubmit: false }).filled, true);
    assert.equal(venmoInput.value, '894243');

    const root2 = new StubElement();
    const phoneInput = new StubHTMLInputElement({
      name: 'phone',
      type: 'tel',
      maxLength: 6,
      placeholder: 'Phone number',
    });
    root2.append(phoneInput);
    const doc2 = makeDoc(root2, phoneInput);
    assert.equal(hasOtpField(doc2), false);
    assert.equal(fillOtp(doc2, '894243', { autoSubmit: false }).filled, false);

    const root3 = new StubElement();
    const cvvInput = new StubHTMLInputElement({
      name: 'cardSecurityCode',
      type: 'text',
      maxLength: 4,
      labels: [{ textContent: 'Card security code' }],
    });
    root3.append(cvvInput);
    const doc3 = makeDoc(root3, cvvInput);
    assert.equal(hasOtpField(doc3), false);
    assert.equal(fillOtp(doc3, '8942', { autoSubmit: false }).filled, false);

    const root4 = new StubElement();
    const container4 = new StubElement({ 'aria-label': 'Verification code' });
    const boxes4 = [];
    for (let i = 0; i < 6; i += 1) {
      const outer = new StubElement();
      const inner = new StubElement();
      const box = new StubHTMLInputElement({
        type: 'tel',
        inputMode: 'numeric',
        maxLength: i === 0 ? 6 : 1,
        width: 44,
      });
      inner.append(box);
      outer.append(inner);
      container4.append(outer);
      boxes4.push(box);
    }
    root4.append(container4);
    const doc4 = makeDoc(root4, boxes4[0]);
    assert.equal(hasOtpField(doc4), true);
    assert.equal(fillOtp(doc4, '894243', { autoSubmit: false }).filled, true);
    assert.equal(boxes4.map((b) => b.value).join(''), '894243');

    const root5 = new StubElement();
    const container5 = new StubElement();
    const boxes5 = [];
    for (let i = 0; i < 6; i += 1) {
      const box = new StubHTMLInputElement({
        type: 'text',
        inputMode: 'numeric',
        maxLength: -1,
        'aria-label': `Digit ${String(i + 1)} of 6`,
        width: 48,
      });
      container5.append(box);
      boxes5.push(box);
    }
    root5.append(container5);
    const doc5 = makeDoc(root5);
    assert.equal(hasOtpField(doc5), true);
    assert.equal(fillOtp(doc5, '512904', { autoSubmit: false }).filled, true);
    assert.equal(boxes5.map((b) => b.value).join(''), '512904');
  });
});

test('fillOtp blocks normal forms, fixes HARD_REJECT/autocomplete/password/submitters/mismatch/ShadowDOM/CTA/priority', () => {
  withDomStubs(
    ({
      StubElement,
      StubShadowRoot,
      StubHTMLButtonElement,
      StubHTMLInputElement,
      makeDoc,
      makeForm,
    }) => {
      const rootAddr = new StubElement();
      const addrForm = new StubElement();
      let addrSubmitted = false;
      const fakeForm = makeForm(() => {
        addrSubmitted = true;
      });
      const addrFields = [
        'firstName',
        'lastName',
        'poBox',
        'city',
        'state',
        'country',
      ].map(
        (name) =>
          new StubHTMLInputElement({ name, width: 220, form: fakeForm }),
      );
      const saveBtn = new StubHTMLButtonElement({
        textContent: 'Save address',
        form: fakeForm,
      });
      fakeForm.elements = [...addrFields, saveBtn];
      addrForm.append(...addrFields, saveBtn);
      rootAddr.append(addrForm);
      const docAddr = makeDoc(rootAddr, addrFields[0]);
      assert.equal(hasOtpField(docAddr), false);
      assert.equal(fillOtp(docAddr, '482913').filled, false);
      assert.equal(addrSubmitted, false);
      assert.deepEqual(
        addrFields.map((f) => f.value),
        ['', '', '', '', '', ''],
      );

      const rootMiddle = new StubElement();
      const middleForm = new StubElement();
      const middleFields = [
        new StubHTMLInputElement({ name: 'first', width: 180 }),
        new StubHTMLInputElement({
          name: 'middleInitial',
          maxLength: 1,
          width: 40,
        }),
        new StubHTMLInputElement({ name: 'last', width: 180 }),
        new StubHTMLInputElement({ name: 'city', width: 180 }),
        new StubHTMLInputElement({ name: 'state', width: 180 }),
        new StubHTMLInputElement({ name: 'country', width: 180 }),
      ];
      middleForm.append(...middleFields);
      rootMiddle.append(middleForm);
      const docMiddle = makeDoc(rootMiddle, middleFields[1]);
      assert.equal(hasOtpField(docMiddle), false);
      assert.equal(fillOtp(docMiddle, '482913').filled, false);

      const rootQty = new StubElement();
      const qtyBox = new StubElement();
      const qtyFields = Array.from(
        { length: 6 },
        (_, idx) =>
          new StubHTMLInputElement({
            name: `qty_${String(idx)}`,
            type: 'number',
            width: 48,
          }),
      );
      qtyBox.append(...qtyFields);
      rootQty.append(qtyBox);
      const docQty = makeDoc(rootQty);
      assert.equal(hasOtpField(docQty), false);
      assert.equal(fillOtp(docQty, '482913').filled, false);

      const rootExp = new StubElement();
      const expInput = new StubHTMLInputElement({
        name: 'otp',
        labels: [
          {
            textContent: 'Enter your verification code (expires in 5 minutes)',
          },
        ],
      });
      rootExp.append(expInput);
      const docExp = makeDoc(rootExp);
      assert.equal(hasOtpField(docExp), true);
      assert.equal(
        fillOtp(docExp, '482913', { autoSubmit: false }).filled,
        true,
      );

      const root3ds = new StubElement();
      const input3ds = new StubHTMLInputElement({
        name: 'smsCode',
        labels: [{ textContent: 'Verify your card — enter SMS code' }],
      });
      root3ds.append(input3ds);
      const doc3ds = makeDoc(root3ds);
      assert.equal(hasOtpField(doc3ds), true);
      assert.equal(
        fillOtp(doc3ds, '482913', { autoSubmit: false }).filled,
        true,
      );

      const rootSec = new StubElement();
      const secInput = new StubHTMLInputElement({
        autocomplete: 'section-login one-time-code',
      });
      rootSec.append(secInput);
      const docSec = makeDoc(rootSec);
      assert.equal(hasOtpField(docSec), true);
      assert.equal(
        fillOtp(docSec, '482913', { autoSubmit: false }).filled,
        true,
      );

      const rootMasked = new StubElement();
      const maskedContainer = new StubElement();
      const maskedBoxes = Array.from(
        { length: 6 },
        () =>
          new StubHTMLInputElement({
            type: 'password',
            inputMode: 'numeric',
            maxLength: 1,
            width: 44,
          }),
      );
      maskedContainer.append(...maskedBoxes);
      rootMasked.append(maskedContainer);
      const docMasked = makeDoc(rootMasked);
      assert.equal(hasOtpField(docMasked), true);
      assert.equal(
        fillOtp(docMasked, '654321', { autoSubmit: false }).filled,
        true,
      );
      assert.equal(maskedBoxes.map((b) => b.value).join(''), '654321');

      const rootLoginPw = new StubElement();
      const loginPw = new StubHTMLInputElement({
        type: 'password',
        name: 'password',
      });
      rootLoginPw.append(loginPw);
      assert.equal(hasOtpField(makeDoc(rootLoginPw, loginPw)), false);

      for (const btnAttrs of [
        { textContent: 'Re-send code' },
        { textContent: 'Send a new code' },
        { textContent: 'Try another way' },
        { textContent: '×', 'aria-label': 'Close' },
      ]) {
        const rootBtn = new StubElement();
        let submitted = false;
        const formObj = makeForm(() => {
          submitted = true;
        });
        const inp = new StubHTMLInputElement({
          autocomplete: 'one-time-code',
          form: formObj,
        });
        const btn = new StubHTMLButtonElement({ ...btnAttrs, form: formObj });
        formObj.elements = [inp, btn];
        rootBtn.append(inp, btn);
        const out = fillOtp(makeDoc(rootBtn, inp), '482913');
        assert.equal(out.filled, true);
        assert.equal(
          out.submitted,
          false,
          `Must not click ${JSON.stringify(btnAttrs)}`,
        );
        assert.equal(submitted, false);
      }

      const rootMismatch = new StubElement();
      const pinContainer = new StubElement({ 'aria-label': 'Enter PIN' });
      const pinBoxes = Array.from(
        { length: 4 },
        (_, idx) =>
          new StubHTMLInputElement({
            maxLength: -1,
            width: 44,
            'aria-label': `Digit ${String(idx + 1)}`,
          }),
      );
      pinContainer.append(...pinBoxes);
      rootMismatch.append(pinContainer);
      const mismatchOutcome = fillOtp(
        makeDoc(rootMismatch, pinBoxes[0]),
        '482913',
        {
          autoSubmit: false,
        },
      );
      assert.equal(mismatchOutcome.filled, false);
      assert.deepEqual(
        pinBoxes.map((b) => b.value),
        ['', '', '', ''],
      );

      const rootWc = new StubElement();
      const wcRow = new StubElement();
      const wcInputs = [];
      for (let i = 0; i < 6; i += 1) {
        const host = new StubElement({
          'aria-label': `Digit ${String(i + 1)}`,
        });
        const sr = new StubShadowRoot(host);
        host.shadowRoot = sr;
        const inner = new StubHTMLInputElement({ maxLength: 1, width: 44 });
        sr.append(inner);
        wcRow.append(host);
        wcInputs.push(inner);
      }
      rootWc.append(wcRow);
      const docWc = makeDoc(rootWc);
      assert.equal(hasOtpField(docWc), true);
      assert.equal(
        fillOtp(docWc, '908172', { autoSubmit: false }).filled,
        true,
      );
      assert.equal(wcInputs.map((b) => b.value).join(''), '908172');

      const rootHiddenSub = new StubElement();
      let realSubmitted = false;
      const hiddenForm = makeForm((submitter) => {
        realSubmitted = submitter.textContent === 'Verify';
      });
      const hsInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: hiddenForm,
      });
      const zeroBtn = new StubHTMLButtonElement({
        textContent: 'Ghost',
        width: 0,
        height: 0,
        form: hiddenForm,
      });
      const inertBtn = new StubHTMLButtonElement({
        textContent: 'Inert',
        inert: true,
        form: hiddenForm,
      });
      const verifyBtn = new StubHTMLButtonElement({
        textContent: 'Verify',
        form: hiddenForm,
      });
      hiddenForm.elements = [hsInput, zeroBtn, inertBtn, verifyBtn];
      rootHiddenSub.append(hsInput, zeroBtn, inertBtn, verifyBtn);
      const hsOutcome = fillOtp(makeDoc(rootHiddenSub, hsInput), '482913');
      assert.equal(hsOutcome.filled, true);
      assert.equal(hsOutcome.submitted, true);
      assert.equal(realSubmitted, true);

      const rootSpa = new StubElement();
      const spaCard = new StubElement();
      const spaInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
      });
      const spaResend = new StubHTMLButtonElement({
        type: 'button',
        textContent: 'Resend code',
      });
      const spaVerify = new StubHTMLButtonElement({
        type: 'button',
        textContent: 'Verify',
      });
      spaCard.append(spaInput, spaResend, spaVerify);
      rootSpa.append(spaCard);
      const spaOutcome = fillOtp(makeDoc(rootSpa, spaInput), '482913');
      assert.equal(spaOutcome.filled, true);
      assert.equal(spaOutcome.submitted, true);
      assert.equal(spaVerify.clickedCount, 1);
      assert.equal(spaResend.clickedCount, 0);

      const rootPrio = new StubElement();
      const otherTel = new StubHTMLInputElement({ type: 'tel', maxLength: 6 });
      const explicitOtp = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
      });
      rootPrio.append(otherTel, explicitOtp);
      const prioOutcome = fillOtp(makeDoc(rootPrio), '482913', {
        autoSubmit: false,
      });
      assert.equal(prioOutcome.filled, true);
      assert.equal(explicitOtp.value, '482913');
      assert.equal(otherTel.value, '');

      const rootSingle = new StubElement();
      const singleAnchor = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
      });
      rootSingle.append(singleAnchor);
      assert.deepEqual(findOtpAnchorElements(makeDoc(rootSingle)), [
        singleAnchor,
      ]);
      singleAnchor.value = '482913';
      assert.deepEqual(findOtpAnchorElements(makeDoc(rootSingle)), []);

      const rootGroup = new StubElement();
      const groupContainer = new StubElement();
      const boxes = Array.from(
        { length: 6 },
        () =>
          new StubHTMLInputElement({
            maxLength: 1,
            inputMode: 'numeric',
            width: 44,
          }),
      );
      groupContainer.append(...boxes);
      rootGroup.append(groupContainer);
      assert.equal(findOtpAnchorElements(makeDoc(rootGroup)).length, 6);
      for (const box of boxes) box.value = '1';
      assert.deepEqual(findOtpAnchorElements(makeDoc(rootGroup)), []);
    },
  );
});

test('fillOtp DOM write safety, Enter/submit suppression, inert Shadow DOM, password OTP, textarea, and anchor edges', () => {
  withDomStubs(
    ({
      StubElement,
      StubShadowRoot,
      StubHTMLButtonElement,
      StubHTMLInputElement,
      StubHTMLTextAreaElement,
      makeDoc,
      makeForm,
    }) => {
      const rootPre = new StubElement();
      const preInp = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        value: '111111',
      });
      rootPre.append(preInp);
      assert.deepEqual(fillOtp(makeDoc(rootPre, preInp), '482913'), {
        filled: false,
        enter: false,
        submitted: false,
      });
      assert.equal(preInp.value, '111111');
      assert.deepEqual(preInp.events, []);

      preInp.value = '482913';
      assert.deepEqual(fillOtp(makeDoc(rootPre, preInp), '482913'), {
        filled: true,
        enter: false,
        submitted: false,
      });
      assert.deepEqual(preInp.events, []);

      const rootShort = new StubElement();
      const shortInp = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        maxLength: 4,
      });
      rootShort.append(shortInp);
      assert.equal(
        fillOtp(makeDoc(rootShort, shortInp), '482913').filled,
        false,
      );
      assert.equal(shortInp.value, '');

      const rootTrunc = new StubElement();
      const truncInp = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        transform: (v) => v.slice(0, 3),
      });
      rootTrunc.append(truncInp);
      assert.deepEqual(fillOtp(makeDoc(rootTrunc, truncInp), '482913'), {
        filled: true,
        enter: false,
        submitted: false,
      });
      const rootRej = new StubElement();
      const rejInp = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        transform: () => '',
      });
      rootRej.append(rejInp);
      assert.deepEqual(fillOtp(makeDoc(rootRej, rejInp), '482913'), {
        filled: false,
        enter: false,
        submitted: false,
      });

      const rootGrp = new StubElement();
      const grpContainer = new StubElement();
      const grpBoxes = Array.from(
        { length: 4 },
        () =>
          new StubHTMLInputElement({
            maxLength: 1,
            inputMode: 'numeric',
            width: 44,
          }),
      );
      grpContainer.append(...grpBoxes);
      rootGrp.append(grpContainer);
      grpBoxes[0].value = '9';
      assert.equal(
        fillOtp(makeDoc(rootGrp, grpBoxes[0]), '1234').filled,
        false,
      );
      assert.deepEqual(
        grpBoxes.map((b) => b.value),
        ['9', '', '', ''],
      );
      grpBoxes.forEach((b, i) => {
        b.value = '1234'[i];
        b.events = [];
      });
      assert.deepEqual(fillOtp(makeDoc(rootGrp, grpBoxes[0]), '1234'), {
        filled: true,
        enter: false,
        submitted: false,
      });
      assert.deepEqual(
        grpBoxes.flatMap((b) => b.events),
        [],
      );

      const rootGrpRej = new StubElement();
      const grpRejContainer = new StubElement();
      const grpRejBoxes = Array.from(
        { length: 4 },
        (_, i) =>
          new StubHTMLInputElement({
            maxLength: 1,
            inputMode: 'numeric',
            width: 44,
            transform: i === 2 ? () => '' : null,
          }),
      );
      grpRejContainer.append(...grpRejBoxes);
      rootGrpRej.append(grpRejContainer);
      assert.deepEqual(fillOtp(makeDoc(rootGrpRej, grpRejBoxes[0]), '1234'), {
        filled: true,
        enter: false,
        submitted: false,
      });

      let reqCount = 0;
      const fDown = makeForm(() => {
        reqCount += 1;
      });
      const inpDown = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: fDown,
      });
      const btnDown = new StubHTMLButtonElement({
        textContent: 'Verify',
        form: fDown,
      });
      fDown.elements = [inpDown, btnDown];
      inpDown.on('keydown', (e) => {
        e.defaultPrevented = true;
      });
      const rootDown = new StubElement();
      rootDown.append(inpDown, btnDown);
      assert.deepEqual(fillOtp(makeDoc(rootDown, inpDown), '482913'), {
        filled: true,
        enter: true,
        submitted: false,
      });
      assert.equal(inpDown.events.includes('keypress'), false);
      assert.equal(reqCount, 0);

      const fPress = makeForm(() => {
        reqCount += 1;
      });
      const inpPress = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: fPress,
      });
      const btnPress = new StubHTMLButtonElement({
        textContent: 'Verify',
        form: fPress,
      });
      fPress.elements = [inpPress, btnPress];
      inpPress.on('keypress', (e) => {
        e.defaultPrevented = true;
      });
      const rootPress = new StubElement();
      rootPress.append(inpPress, btnPress);
      assert.deepEqual(fillOtp(makeDoc(rootPress, inpPress), '482913'), {
        filled: true,
        enter: true,
        submitted: false,
      });
      assert.equal(reqCount, 0);

      const fEnterSub = makeForm(() => {
        reqCount += 1;
      });
      const inpEnterSub = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: fEnterSub,
      });
      const btnEnterSub = new StubHTMLButtonElement({
        textContent: 'Verify',
        form: fEnterSub,
      });
      fEnterSub.elements = [inpEnterSub, btnEnterSub];
      inpEnterSub.on('keydown', () => {
        fEnterSub.fireSubmit();
      });
      const rootEnterSub = new StubElement();
      rootEnterSub.append(inpEnterSub, btnEnterSub);
      assert.deepEqual(fillOtp(makeDoc(rootEnterSub, inpEnterSub), '482913'), {
        filled: true,
        enter: true,
        submitted: false,
      });
      assert.equal(reqCount, 0);

      const fThrow = makeForm();
      fThrow.requestSubmit = () => {
        throw new DOMException('submitter not owned by form', 'NotFoundError');
      };
      const inpThrow = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: fThrow,
      });
      const btnThrow = new StubHTMLButtonElement({
        textContent: 'Verify',
        form: fThrow,
      });
      fThrow.elements = [inpThrow, btnThrow];
      const rootThrow = new StubElement();
      rootThrow.append(inpThrow, btnThrow);
      assert.deepEqual(fillOtp(makeDoc(rootThrow, inpThrow), '482913'), {
        filled: true,
        enter: true,
        submitted: false,
      });

      const fDetached = makeForm(() => {
        reqCount += 1;
      });
      const inpDetached = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: fDetached,
      });
      const btnDetached = new StubHTMLButtonElement({
        textContent: 'Verify',
        form: null,
      });
      fDetached.elements = [inpDetached, btnDetached];
      const rootDetached = new StubElement();
      rootDetached.append(inpDetached, btnDetached);
      assert.equal(
        fillOtp(makeDoc(rootDetached, inpDetached), '482913').submitted,
        false,
      );
      assert.equal(reqCount, 0);

      let ambigReq = false;
      const fAmbig = makeForm(() => {
        ambigReq = true;
      });
      const inpAmbig = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: fAmbig,
      });
      const btnDisabled = new StubHTMLButtonElement({
        textContent: 'Verify',
        disabled: true,
        form: fAmbig,
      });
      const btnEnabled = new StubHTMLButtonElement({
        textContent: 'Submit',
        form: fAmbig,
      });
      fAmbig.elements = [inpAmbig, btnDisabled, btnEnabled];
      const rootAmbig = new StubElement();
      rootAmbig.append(inpAmbig, btnDisabled, btnEnabled);
      assert.equal(
        fillOtp(makeDoc(rootAmbig, inpAmbig), '482913').submitted,
        false,
      );
      assert.equal(ambigReq, false);

      for (const buttons of [
        [
          new StubHTMLButtonElement({ type: 'button', textContent: 'Verify' }),
          new StubHTMLButtonElement({
            type: 'button',
            textContent: 'Continue',
          }),
        ],
        [
          new StubHTMLButtonElement({ type: 'button', textContent: 'Verify' }),
          new StubHTMLButtonElement({ type: 'button', textContent: 'OK' }),
        ],
      ]) {
        const rootCta = new StubElement();
        const card = new StubElement();
        const inp = new StubHTMLInputElement({ autocomplete: 'one-time-code' });
        card.append(inp, ...buttons);
        rootCta.append(card);
        assert.equal(fillOtp(makeDoc(rootCta, inp), '482913').submitted, false);
        assert.deepEqual(
          buttons.map((b) => b.clickedCount),
          [0, 0],
        );
      }

      const rootInert = new StubElement();
      const inertHost = new StubElement({ inert: true });
      const inertSr = new StubShadowRoot(inertHost);
      inertHost.shadowRoot = inertSr;
      const inertInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
      });
      inertSr.append(inertInput);
      rootInert.append(inertHost);
      assert.equal(hasOtpField(makeDoc(rootInert)), false);

      const rootCollapse = new StubElement();
      const collapseInp = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        visibility: 'collapse',
      });
      rootCollapse.append(collapseInp);
      assert.equal(hasOtpField(makeDoc(rootCollapse)), false);

      const rootPwReset = new StubElement();
      const pwResetInp = new StubHTMLInputElement({
        type: 'password',
        inputMode: 'numeric',
        maxLength: 6,
        labels: [{ textContent: 'Password reset code' }],
      });
      rootPwReset.append(pwResetInp);
      assert.equal(hasOtpField(makeDoc(rootPwReset, pwResetInp)), false);

      const rootTie = new StubElement();
      const weakField = new StubHTMLInputElement({ type: 'tel', maxLength: 6 });
      const strongField = new StubHTMLInputElement({
        type: 'text',
        labels: [{ textContent: 'Enter your verification code' }],
      });
      rootTie.append(weakField, strongField);
      assert.equal(
        fillOtp(makeDoc(rootTie), '482913', { autoSubmit: false }).filled,
        true,
      );
      assert.equal(strongField.value, '482913');
      assert.equal(weakField.value, '');

      const rootTa = new StubElement();
      const ta = new StubHTMLTextAreaElement({
        autocomplete: 'one-time-code',
      });
      rootTa.append(ta);
      const docTa = makeDoc(rootTa, ta);
      assert.equal(hasOtpField(docTa), true);
      assert.deepEqual(findOtpAnchorElements(docTa), [ta]);
      assert.equal(
        fillOtp(docTa, '482913', { autoSubmit: false }).filled,
        true,
      );
      assert.equal(ta.value, '482913');

      const rootPartial = new StubElement();
      const partialContainer = new StubElement();
      const pBoxes = Array.from(
        { length: 4 },
        () =>
          new StubHTMLInputElement({
            maxLength: 1,
            inputMode: 'numeric',
            width: 44,
          }),
      );
      pBoxes[0].value = '1';
      pBoxes[1].value = '2';
      partialContainer.append(...pBoxes);
      rootPartial.append(partialContainer);
      assert.equal(
        findOtpAnchorElements(makeDoc(rootPartial, pBoxes[2])).length,
        4,
      );

      const rootFilledActive = new StubElement();
      const filledActive = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        value: '482913',
      });
      rootFilledActive.append(filledActive);
      assert.deepEqual(
        findOtpAnchorElements(makeDoc(rootFilledActive, filledActive)),
        [],
      );

      const rootFormCta = new StubElement();
      const formCtaContainer = new StubElement();
      const fakeNoSubmitForm = makeForm(() => {
        throw new Error(
          'requestSubmit must not be called without native submitters',
        );
      });
      const formCtaInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: fakeNoSubmitForm,
      });
      const formCtaResend = new StubHTMLButtonElement({
        type: 'button',
        textContent: 'Resend code',
        form: fakeNoSubmitForm,
      });
      const formCtaVerify = new StubHTMLButtonElement({
        type: 'button',
        textContent: 'Verify',
        form: fakeNoSubmitForm,
      });
      fakeNoSubmitForm.elements = [formCtaInput, formCtaResend, formCtaVerify];
      formCtaContainer.append(formCtaInput, formCtaResend, formCtaVerify);
      rootFormCta.append(formCtaContainer);
      const formCtaOutcome = fillOtp(
        makeDoc(rootFormCta, formCtaInput),
        '482913',
      );
      assert.equal(formCtaOutcome.filled, true);
      assert.equal(formCtaOutcome.submitted, true);
      assert.equal(formCtaVerify.clickedCount, 1);
      assert.equal(formCtaResend.clickedCount, 0);

      for (const submitBtns of [
        [
          { type: 'submit', textContent: 'Resend code' },
          { type: 'submit', textContent: 'Verify' },
        ],
        [{ type: 'submit', textContent: 'Verify', disabled: true }],
        [
          { type: 'submit', textContent: 'Resend code' },
          { type: 'button', textContent: 'Verify' },
        ],
      ]) {
        const rootAmbigForm = new StubElement();
        const ambigContainer = new StubElement();
        let formSubmitted = false;
        const ambigForm = makeForm(() => {
          formSubmitted = true;
        });
        const ambigInput = new StubHTMLInputElement({
          autocomplete: 'one-time-code',
          form: ambigForm,
        });
        const btns = submitBtns.map(
          (attrs) => new StubHTMLButtonElement({ ...attrs, form: ambigForm }),
        );
        ambigForm.elements = [ambigInput, ...btns];
        ambigContainer.append(ambigInput, ...btns);
        rootAmbigForm.append(ambigContainer);
        const ambigOutcome = fillOtp(
          makeDoc(rootAmbigForm, ambigInput),
          '773322',
        );
        assert.equal(ambigOutcome.filled, true);
        assert.equal(
          ambigOutcome.submitted,
          false,
          `must not auto-submit ${JSON.stringify(submitBtns)}`,
        );
        assert.equal(formSubmitted, false);
        for (const btn of btns) {
          assert.equal(btn.clickedCount, 0);
        }
      }

      for (const ac of [
        'current-password',
        'new-password',
        'section-login current-password',
      ]) {
        const rootPm = new StubElement();
        const pmInput = new StubHTMLInputElement({
          type: 'password',
          autocomplete: ac,
          inputMode: 'numeric',
          maxLength: 6,
          labels: [{ textContent: 'Verification code' }],
        });
        rootPm.append(pmInput);
        const docPm = makeDoc(rootPm, pmInput);
        assert.equal(
          hasOtpField(docPm),
          false,
          `must reject autocomplete="${ac}"`,
        );
        assert.equal(
          fillOtp(docPm, '482913', { autoSubmit: false }).filled,
          false,
        );
      }
      const rootPmBoxes = new StubElement();
      const pmBoxContainer = new StubElement();
      const pmBoxes = Array.from(
        { length: 6 },
        () =>
          new StubHTMLInputElement({
            type: 'password',
            autocomplete: 'current-password',
            maxLength: 1,
            width: 44,
          }),
      );
      pmBoxContainer.append(...pmBoxes);
      rootPmBoxes.append(pmBoxContainer);
      assert.equal(hasOtpField(makeDoc(rootPmBoxes, pmBoxes[0])), false);

      const rootExplicitPw = new StubElement();
      const explicitPw = new StubHTMLInputElement({
        type: 'password',
        autocomplete: 'one-time-code',
      });
      rootExplicitPw.append(explicitPw);
      assert.equal(hasOtpField(makeDoc(rootExplicitPw, explicitPw)), true);
    },
  );
});

test('fillOtp ignores authenticator-app / TOTP prompts without blocking SMS/email OTP screens', () => {
  const prevElement = globalThis.Element;
  const prevHtmlElement = globalThis.HTMLElement;
  const prevInput = globalThis.HTMLInputElement;
  const prevButton = globalThis.HTMLButtonElement;
  const prevTextarea = globalThis.HTMLTextAreaElement;
  const prevShadowRoot = globalThis.ShadowRoot;

  class StubTextNode {
    constructor(text) {
      this.nodeType = 3;
      this.nodeValue = text;
      this.parentNode = null;
    }
  }

  class StubElement {
    constructor(tagName = 'div', attrs = {}) {
      this.nodeType = 1;
      this.tagName = tagName.toUpperCase();
      this.id = attrs.id ?? '';
      this._attrs = attrs;
      this._display = attrs.display ?? 'block';
      this._visibility = attrs.visibility ?? 'visible';
      this._width = attrs.width ?? 140;
      this._height = attrs.height ?? 32;
      this.parentNode = null;
      this.parentElement = null;
      this.childNodes = [];
      this.children = [];
      this.shadowRoot = null;
      this.isConnected = true;
      this.inert = Boolean(attrs.inert);
      this.ownerDocument = null;
      if (attrs.text) {
        this.append(new StubTextNode(attrs.text));
      }
    }
    get textContent() {
      return this.childNodes
        .map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent))
        .join('');
    }
    getAttribute(name) {
      return this._attrs[name] ?? null;
    }
    hasAttribute(name) {
      return name in this._attrs || (name === 'inert' && this.inert);
    }
    getClientRects() {
      if (this._display === 'none') return [];
      return [{ width: this._width, height: this._height }];
    }
    getRootNode() {
      let cur = this;
      while (cur.parentNode) cur = cur.parentNode;
      return cur;
    }
    append(...kids) {
      for (const kid of kids) {
        if (typeof kid === 'string') {
          const textNode = new StubTextNode(kid);
          textNode.parentNode = this;
          this.childNodes.push(textNode);
          continue;
        }
        kid.parentNode = this;
        if (kid instanceof StubElement) {
          kid.parentElement = this instanceof StubShadowRoot ? null : this;
          this.children.push(kid);
        }
        this.childNodes.push(kid);
      }
      return this;
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children ?? []) {
          const isButtonQuery = selector.includes('button');
          if (
            selector === '*' ||
            (selector === 'form' && child.tagName === 'FORM') ||
            (!isButtonQuery &&
              selector.includes('input') &&
              child instanceof StubHTMLInputElement) ||
            (selector.includes('textarea') &&
              child instanceof StubHTMLTextAreaElement) ||
            (isButtonQuery &&
              (child instanceof StubHTMLButtonElement ||
                child.getAttribute('role') === 'button' ||
                (child instanceof StubHTMLInputElement &&
                  (child.type === 'submit' || child.type === 'button'))))
          ) {
            out.push(child);
          }
          walk(child);
        }
      };
      walk(this);
      return out;
    }
  }
  class StubShadowRoot extends StubElement {
    constructor(host) {
      super('div');
      this.host = host;
    }
  }
  class StubHTMLElement extends StubElement {}
  class StubHTMLButtonElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super('button', attrs);
      this.type = attrs.type ?? 'submit';
      this.value = attrs.value ?? '';
    }
  }
  class StubHTMLInputElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super('input', attrs);
      this.type = attrs.type ?? 'text';
      this.inputMode = attrs.inputMode ?? '';
      this.readOnly = false;
      this.disabled = Boolean(attrs.disabled);
      this.maxLength = attrs.maxLength ?? -1;
      this.labels = attrs.labels ?? null;
      this._value = attrs.value ?? '';
      this.form = attrs.form ?? null;
    }
    get value() {
      return this._value;
    }
    set value(v) {
      this._value = v;
    }
    dispatchEvent() {
      return true;
    }
  }
  class StubHTMLTextAreaElement extends StubHTMLElement {}

  globalThis.Element = StubElement;
  globalThis.HTMLElement = StubHTMLElement;
  globalThis.HTMLInputElement = StubHTMLInputElement;
  globalThis.HTMLButtonElement = StubHTMLButtonElement;
  globalThis.HTMLTextAreaElement = StubHTMLTextAreaElement;
  globalThis.ShadowRoot = StubShadowRoot;

  const makeDoc = (body, active = null) => {
    const html = new StubElement('html');
    html.append(body);
    const byId = new Map();
    const doc = {
      documentElement: html,
      body,
      activeElement: active,
      defaultView: {
        getComputedStyle: (el) => ({
          display: el?._display ?? 'block',
          visibility: el?._visibility ?? 'visible',
        }),
        InputEvent: class {
          constructor(type) {
            this.type = type;
          }
        },
        Event: class {
          constructor(type) {
            this.type = type;
          }
        },
      },
      getElementById: (id) => byId.get(id) ?? null,
      querySelectorAll: (sel) => html.querySelectorAll(sel),
    };
    const bind = (node) => {
      node.ownerDocument = doc;
      if (node.id) byId.set(node.id, node);
      if (node.shadowRoot) bind(node.shadowRoot);
      for (const child of node.children ?? []) bind(child);
    };
    bind(html);
    return doc;
  };

  try {
    // 1. Amazon-style "2-Step Verification with authenticator app" prompt
    const bodyAmazon = new StubElement('body');
    const cardAmazon = new StubElement('div');
    const formAmazon = new StubElement('form');
    const amazonInput = new StubHTMLInputElement({
      id: 'auth-mfa-otpcode',
      name: 'otpCode',
      autocomplete: 'one-time-code',
      form: formAmazon,
    });
    const checkboxLabel = new StubElement('label');
    checkboxLabel.append(
      new StubHTMLInputElement({ type: 'checkbox' }),
      " Don't ask for codes on this device",
    );
    formAmazon.append(
      new StubElement('p', {
        text: 'Enter the code from your authenticator app.',
      }),
      amazonInput,
      checkboxLabel,
      new StubHTMLButtonElement({ text: 'Verify' }),
      new StubElement('div', { text: 'or' }),
      new StubHTMLButtonElement({
        type: 'button',
        text: 'Send code to +1 ***-***-88',
      }),
      new StubElement('a', { text: 'Sign in another way ›' }),
    );
    cardAmazon.append(
      new StubElement('h1', {
        text: '2-Step Verification with authenticator app',
      }),
      new StubElement('p', { text: 'Email: hello@example.com' }),
      formAmazon,
    );
    bodyAmazon.append(cardAmazon);
    const docAmazon = makeDoc(bodyAmazon, amazonInput);
    assert.equal(hasOtpField(docAmazon), false);
    assert.deepEqual(findOtpAnchorElements(docAmazon), []);
    assert.equal(
      fillOtp(docAmazon, '482913', { autoSubmit: false }).filled,
      false,
    );
    assert.equal(amazonInput.value, '');

    // 2. Authenticator app heading outside <form> + inline <strong> formatting
    const bodyHeading = new StubElement('body');
    const cardHeading = new StubElement('div');
    const formHeading = new StubElement('form');
    const headingInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: formHeading,
    });
    const inlineP = new StubElement('p');
    inlineP.append(
      'Enter the 6-digit code from your ',
      new StubElement('strong', { text: 'authenticator app' }),
      '.',
    );
    formHeading.append(headingInput);
    cardHeading.append(inlineP, formHeading);
    bodyHeading.append(cardHeading);
    assert.equal(hasOtpField(makeDoc(bodyHeading, headingInput)), false);

    // 3. 6-box multi-digit TOTP group rejected by surrounding prompt
    const bodyTotpBoxes = new StubElement('body');
    const cardTotpBoxes = new StubElement('div');
    const rowTotpBoxes = new StubElement('div');
    const totpBoxes = Array.from(
      { length: 6 },
      () =>
        new StubHTMLInputElement({
          maxLength: 1,
          inputMode: 'numeric',
          width: 44,
        }),
    );
    rowTotpBoxes.append(...totpBoxes);
    cardTotpBoxes.append(
      new StubElement('h2', {
        text: 'Enter the 6-digit code from your authenticator app',
      }),
      rowTotpBoxes,
    );
    bodyTotpBoxes.append(cardTotpBoxes);
    const docTotpBoxes = makeDoc(bodyTotpBoxes, totpBoxes[0]);
    assert.equal(hasOtpField(docTotpBoxes), false);
    assert.deepEqual(findOtpAnchorElements(docTotpBoxes), []);
    assert.equal(
      fillOtp(docTotpBoxes, '482913', { autoSubmit: false }).filled,
      false,
    );

    // 4. Input-level TOTP attributes & aria-describedby override autocomplete="one-time-code"
    for (const attrs of [
      { name: 'totpCode', autocomplete: 'one-time-code' },
      {
        'aria-label': 'Google Authenticator code',
        autocomplete: 'one-time-code',
      },
      { id: 'authy-code', autocomplete: 'one-time-code' },
    ]) {
      const b = new StubElement('body');
      const inp = new StubHTMLInputElement(attrs);
      b.append(inp);
      assert.equal(
        hasOtpField(makeDoc(b, inp)),
        false,
        `must reject ${JSON.stringify(attrs)}`,
      );
    }
    const bodyDesc = new StubElement('body');
    const descNode = new StubElement('p', {
      id: 'otp-help',
      text: 'Open your authentication app to view your code.',
    });
    const descInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      'aria-describedby': 'otp-help',
    });
    bodyDesc.append(descInput, descNode);
    assert.equal(hasOtpField(makeDoc(bodyDesc, descInput)), false);

    // 5. SMS screen with "Use your authenticator app instead" button & link is STILL fillable
    const bodySmsFallback = new StubElement('body');
    const cardSmsFallback = new StubElement('div');
    const formSmsFallback = new StubElement('form');
    const smsInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: formSmsFallback,
    });
    formSmsFallback.append(
      new StubElement('p', { text: 'Enter the code sent to +1 ***-***-88.' }),
      smsInput,
      new StubHTMLButtonElement({ text: 'Verify' }),
      new StubHTMLButtonElement({
        type: 'button',
        text: 'Use your authenticator app instead',
      }),
      new StubElement('a', {
        text: 'Or enter a code from your authenticator app',
      }),
    );
    cardSmsFallback.append(
      new StubElement('h1', { text: '2-Step Verification' }),
      formSmsFallback,
    );
    bodySmsFallback.append(cardSmsFallback);
    const docSmsFallback = makeDoc(bodySmsFallback, smsInput);
    assert.equal(hasOtpField(docSmsFallback), true);
    assert.equal(
      fillOtp(docSmsFallback, '482913', { autoSubmit: false }).filled,
      true,
    );
    assert.equal(smsInput.value, '482913');

    // 6. SMS screen with plain-text fallback paragraph is STILL fillable
    const bodySmsAltP = new StubElement('body');
    const cardSmsAltP = new StubElement('div');
    const smsAltInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
    });
    cardSmsAltP.append(
      new StubElement('p', { text: 'We sent a 6-digit code to your phone.' }),
      smsAltInput,
      new StubElement('p', { text: 'Or use your authenticator app instead.' }),
    );
    bodySmsAltP.append(cardSmsAltP);
    assert.equal(hasOtpField(makeDoc(bodySmsAltP, smsAltInput)), true);

    // 7. Dual-channel single prompt ("email, SMS, or authenticator app") is STILL fillable
    const bodyDual = new StubElement('body');
    const cardDual = new StubElement('div');
    const dualInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
    });
    cardDual.append(
      new StubElement('p', {
        text: 'Enter the 6-digit code from your email, SMS, or authenticator app.',
      }),
      dualInput,
    );
    bodyDual.append(cardDual);
    const docDual = makeDoc(bodyDual, dualInput);
    assert.equal(hasOtpField(docDual), true);
    assert.equal(
      fillOtp(docDual, '482913', { autoSubmit: false }).filled,
      true,
    );

    // 8. Hidden authenticator tab panel next to visible SMS panel does NOT block SMS input
    const bodyTabs = new StubElement('body');
    const tabsWrap = new StubElement('div');
    const hiddenTab = new StubElement('div', { display: 'none' });
    hiddenTab.append(
      new StubElement('h2', { text: 'Authenticator app' }),
      new StubElement('p', {
        text: 'Enter the code from your authenticator app.',
      }),
    );
    const visibleTab = new StubElement('div');
    const tabSmsInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
    });
    visibleTab.append(
      new StubElement('h2', { text: 'Text message' }),
      tabSmsInput,
    );
    tabsWrap.append(hiddenTab, visibleTab);
    bodyTabs.append(tabsWrap);
    assert.equal(hasOtpField(makeDoc(bodyTabs, tabSmsInput)), true);

    // 9. Radio-button method picker label ("Authenticator app") does NOT block SMS input
    const bodyRadio = new StubElement('body');
    const formRadio = new StubElement('form');
    const radioLabel = new StubElement('label');
    radioLabel.append(
      new StubHTMLInputElement({ type: 'radio', name: 'method' }),
      ' Authenticator app',
    );
    const radioSmsInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: formRadio,
    });
    formRadio.append(radioLabel, radioSmsInput);
    bodyRadio.append(formRadio);
    assert.equal(hasOtpField(makeDoc(bodyRadio, radioSmsInput)), true);

    // 10. SMS modal (role="dialog") over background page mentioning authenticator app is STILL fillable
    const bodyModal = new StubElement('body');
    const bgSection = new StubElement('div');
    bgSection.append(
      new StubElement('p', {
        text: 'Security settings: authenticator app enabled.',
      }),
    );
    const dialog = new StubElement('div', { role: 'dialog' });
    const modalInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
    });
    dialog.append(
      new StubElement('h2', { text: 'Enter verification code' }),
      modalInput,
    );
    bodyModal.append(bgSection, dialog);
    assert.equal(hasOtpField(makeDoc(bodyModal, modalInput)), true);

    // 11. Sibling <form> mentioning authenticator app does NOT block target SMS <form>
    const bodyMultiForm = new StubElement('body');
    const pageWrap = new StubElement('div');
    const totpForm = new StubElement('form');
    totpForm.append(
      new StubElement('p', {
        text: 'Enter the code from your authenticator app.',
      }),
    );
    const smsForm = new StubElement('form');
    const targetSmsInput = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
      form: smsForm,
    });
    smsForm.append(
      new StubElement('p', { text: 'Enter your 6-digit code.' }),
      targetSmsInput,
    );
    pageWrap.append(totpForm, smsForm);
    bodyMultiForm.append(pageWrap);
    assert.equal(hasOtpField(makeDoc(bodyMultiForm, targetSmsInput)), true);
  } finally {
    globalThis.Element = prevElement;
    globalThis.HTMLElement = prevHtmlElement;
    globalThis.HTMLInputElement = prevInput;
    globalThis.HTMLButtonElement = prevButton;
    globalThis.HTMLTextAreaElement = prevTextarea;
    globalThis.ShadowRoot = prevShadowRoot;
  }
});

test('fillOtp regression: Rasco/VTEX multi-button login form across all 21 non-English locale variants (SPA and native form layouts)', () => {
  const fixtures = [
    {
      locale: 'pt_BR',
      code: '388275',
      heading: 'Digite o código enviado para seu email',
      placeholder: 'Adicione seu código de acesso',
      back: 'VOLTAR',
      confirm: 'CONFIRMAR',
      receiveByEmail: 'RECEBER CÓDIGO DE ACESSO POR EMAIL',
      signInPassword: 'ENTRAR COM EMAIL E SENHA',
    },
    {
      locale: 'pt_PT',
      code: '491826',
      heading: 'Introduza o código enviado para o seu e-mail',
      placeholder: 'Introduza o seu código de acesso',
      back: 'VOLTAR',
      confirm: 'CONFIRMAR',
      receiveByEmail: 'RECEBER CÓDIGO DE ACESSO POR E-MAIL',
      signInPassword: 'ENTRAR COM E-MAIL E PALAVRA-PASSE',
    },
    {
      locale: 'es',
      code: '572914',
      heading: 'Ingresa el código enviado a tu correo electrónico',
      placeholder: 'Agrega tu código de acceso',
      back: 'VOLVER',
      confirm: 'CONFIRMAR',
      receiveByEmail: 'RECIBIR CÓDIGO DE ACCESO POR CORREO',
      signInPassword: 'INICIAR SESIÓN CON CORREO Y CONTRASEÑA',
    },
    {
      locale: 'fr',
      code: '648203',
      heading: 'Saisissez le code envoyé à votre adresse e-mail',
      placeholder: "Saisissez votre code d'accès",
      back: 'RETOUR',
      confirm: 'CONFIRMER',
      receiveByEmail: "RECEVOIR UN CODE D'ACCÈS PAR E-MAIL",
      signInPassword: 'SE CONNECTER AVEC E-MAIL ET MOT DE PASSE',
    },
    {
      locale: 'zh_CN',
      code: '719384',
      heading: '请输入发送至您邮箱的验证码',
      placeholder: '输入您的访问验证码',
      back: '返回',
      confirm: '确认',
      receiveByEmail: '通过邮箱获取访问验证码',
      signInPassword: '使用邮箱和密码登录',
    },
    {
      locale: 'zh_TW',
      code: '826419',
      heading: '請輸入傳送至您電子郵件的驗證碼',
      placeholder: '輸入您的存取驗證碼',
      back: '返回',
      confirm: '確認',
      receiveByEmail: '透過電子郵件取得存取驗證碼',
      signInPassword: '使用電子郵件和密碼登入',
    },
    {
      locale: 'de',
      code: '934712',
      heading: 'Geben Sie den an Ihre E-Mail gesendeten Code ein',
      placeholder: 'Zugangscode eingeben',
      back: 'ZURÜCK',
      confirm: 'BESTÄTIGEN',
      receiveByEmail: 'ZUGANGSCODE PER E-MAIL ERHALTEN',
      signInPassword: 'MIT E-MAIL UND PASSWORT ANMELDEN',
    },
    {
      locale: 'it',
      code: '285931',
      heading: 'Inserisci il codice inviato alla tua email',
      placeholder: 'Inserisci il tuo codice di accesso',
      back: 'INDIETRO',
      confirm: 'CONFERMA',
      receiveByEmail: 'RICEVI CODICE DI ACCESSO VIA EMAIL',
      signInPassword: 'ACCEDI CON EMAIL E PASSWORD',
    },
    {
      locale: 'ja',
      code: '394827',
      heading: 'メールに送信されたコードを入力してください',
      placeholder: 'アクセスコードを入力',
      back: '戻る',
      confirm: '確認',
      receiveByEmail: 'メールでアクセスコードを受け取る',
      signInPassword: 'メールとパスワードでログイン',
    },
    {
      locale: 'ko',
      code: '461928',
      heading: '이메일로 전송된 코드를 입력하세요',
      placeholder: '액세스 코드 입력',
      back: '뒤로',
      confirm: '확인',
      receiveByEmail: '이메일로 액세스 코드 받기',
      signInPassword: '이메일과 비밀번호로 로그인',
    },
    {
      locale: 'ru',
      code: '518294',
      heading: 'Введите код, отправленный на вашу электронную почту',
      placeholder: 'Введите ваш код доступа',
      back: 'НАЗАД',
      confirm: 'ПОДТВЕРДИТЬ',
      receiveByEmail: 'ПОЛУЧИТЬ КОД ДОСТУПА ПО ПОЧТЕ',
      signInPassword: 'ВОЙТИ С ПОЧТОЙ И ПАРОЛЕМ',
    },
    {
      locale: 'nl',
      code: '627381',
      heading: 'Voer de code in die naar uw e-mail is verzonden',
      placeholder: 'Voer uw toegangscode in',
      back: 'TERUG',
      confirm: 'BEVESTIGEN',
      receiveByEmail: 'TOEGANGSCODE PER E-MAIL ONTVANGEN',
      signInPassword: 'INLOGGEN MET E-MAIL EN WACHTWOORD',
    },
    {
      locale: 'pl',
      code: '739152',
      heading: 'Wpisz kod wysłany na Twój adres e-mail',
      placeholder: 'Wpisz swój kod dostępu',
      back: 'WSTECZ',
      confirm: 'POTWIERDŹ',
      receiveByEmail: 'OTRZYMAJ KOD DOSTĘPU E-MAILEM',
      signInPassword: 'ZALOGUJ SIĘ E-MAILEM I HASŁEM',
    },
    {
      locale: 'ar',
      code: '841926',
      heading: 'أدخل الرمز المرسل إلى بريدك الإلكتروني',
      placeholder: 'أضف رمز الدخول الخاص بك',
      back: 'رجوع',
      confirm: 'تأكيد',
      receiveByEmail: 'استلام رمز الدخول عبر البريد الإلكتروني',
      signInPassword: 'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور',
    },
    {
      locale: 'hi',
      code: '952714',
      heading: 'अपने ईमेल पर भेजा गया कोड दर्ज करें',
      placeholder: 'अपना एक्सेस कोड दर्ज करें',
      back: 'वापस',
      confirm: 'पुष्टि करें',
      receiveByEmail: 'ईमेल द्वारा एक्सेस कोड प्राप्त करें',
      signInPassword: 'ईमेल और पासवर्ड से लॉग इन करें',
    },
    {
      locale: 'tr',
      code: '164829',
      heading: 'E-postanıza gönderilen kodu girin',
      placeholder: 'Erişim kodunuzu girin',
      back: 'GERİ',
      confirm: 'ONAYLA',
      receiveByEmail: 'E-POSTA İLE ERİŞİM KODU AL',
      signInPassword: 'E-POSTA VE ŞİFRE İLE GİRİŞ YAP',
    },
    {
      locale: 'id',
      code: '275918',
      heading: 'Masukkan kode yang dikirim ke email Anda',
      placeholder: 'Tambahkan kode akses Anda',
      back: 'KEMBALI',
      confirm: 'KONFIRMASI',
      receiveByEmail: 'TERIMA KODE AKSES MELALUI EMAIL',
      signInPassword: 'MASUK DENGAN EMAIL DAN KATA SANDI',
    },
    {
      locale: 'vi',
      code: '386142',
      heading: 'Nhập mã đã gửi tới email của bạn',
      placeholder: 'Nhập mã truy cập của bạn',
      back: 'QUAY LẠI',
      confirm: 'XÁC NHẬN',
      receiveByEmail: 'NHẬN MÃ TRUY CẬP QUA EMAIL',
      signInPassword: 'ĐĂNG NHẬP BẰNG EMAIL VÀ MẬT KHẨU',
    },
    {
      locale: 'th',
      code: '497253',
      heading: 'กรอกรหัสที่ส่งไปยังอีเมลของคุณ',
      placeholder: 'กรอกรหัสการเข้าถึงของคุณ',
      back: 'ย้อนกลับ',
      confirm: 'ยืนยัน',
      receiveByEmail: 'รับรหัสการเข้าถึงทางอีเมล',
      signInPassword: 'เข้าสู่ระบบด้วยอีเมลและรหัสผ่าน',
    },
    {
      locale: 'sv',
      code: '508364',
      heading: 'Ange koden som skickades till din e-post',
      placeholder: 'Ange din åtkomstkod',
      back: 'TILLBAKA',
      confirm: 'BEKRÄFTA',
      receiveByEmail: 'FÅ ÅTKOMSTKOD VIA E-POST',
      signInPassword: 'LOGGA IN MED E-POST OCH LÖSENORD',
    },
    {
      locale: 'uk',
      code: '619475',
      heading: 'Введіть код, надісланий на вашу електронну пошту',
      placeholder: 'Введіть ваш код доступу',
      back: 'НАЗАД',
      confirm: 'ПІДТВЕРДИТИ',
      receiveByEmail: 'ОТРИМАТИ КОД ДОСТУПУ НА ПОШТУ',
      signInPassword: 'УВІЙТИ З ПОШТОЮ ТА ПАРОЛЕМ',
    },
  ];

  assert.equal(fixtures.length, 21);

  withDomStubs(
    ({
      StubElement,
      StubHTMLButtonElement,
      StubHTMLInputElement,
      makeDoc,
      makeForm,
    }) => {
      for (const f of fixtures) {
        // Layout A: SPA card where all 4 buttons are type="button" in the same container
        const spaRoot = new StubElement();
        const spaCard = new StubElement();
        const spaHeading = new StubElement({
          tagName: 'H2',
          textContent: f.heading,
        });
        const spaInput = new StubHTMLInputElement({
          type: 'text',
          placeholder: f.placeholder,
        });
        const btnBack = new StubHTMLButtonElement({
          type: 'button',
          textContent: f.back,
        });
        const btnConfirm = new StubHTMLButtonElement({
          type: 'button',
          textContent: f.confirm,
        });
        const btnReceive = new StubHTMLButtonElement({
          type: 'button',
          textContent: f.receiveByEmail,
        });
        const btnPassword = new StubHTMLButtonElement({
          type: 'button',
          textContent: f.signInPassword,
        });
        spaCard.append(
          spaHeading,
          spaInput,
          btnBack,
          btnConfirm,
          btnReceive,
          btnPassword,
        );
        spaRoot.append(spaCard);
        const spaDoc = makeDoc(spaRoot);

        assert.equal(hasOtpField(spaDoc), true, `${f.locale} SPA: hasOtpField`);
        const spaOutcome = fillOtp(spaDoc, f.code);
        assert.equal(spaOutcome.filled, true, `${f.locale} SPA: filled`);
        assert.equal(spaOutcome.submitted, true, `${f.locale} SPA: submitted`);
        assert.equal(spaInput.value, f.code, `${f.locale} SPA: value`);
        assert.equal(
          btnConfirm.clickedCount,
          1,
          `${f.locale} SPA: confirm clicked`,
        );
        assert.equal(
          btnBack.clickedCount,
          0,
          `${f.locale} SPA: back not clicked`,
        );
        assert.equal(
          btnReceive.clickedCount,
          0,
          `${f.locale} SPA: receiveByEmail not clicked`,
        );
        assert.equal(
          btnPassword.clickedCount,
          0,
          `${f.locale} SPA: signInPassword not clicked`,
        );

        // Layout B: Native <form> with confirm as type="submit" and secondary buttons as type="button"
        const formRoot = new StubElement();
        const formWrap = new StubElement({ tagName: 'FORM' });
        let submittedLabel = '';
        const nativeForm = makeForm((submitter) => {
          submittedLabel = submitter.textContent;
        });
        const formHeading = new StubElement({
          tagName: 'H2',
          textContent: f.heading,
        });
        const formInput = new StubHTMLInputElement({
          type: 'text',
          placeholder: f.placeholder,
          form: nativeForm,
        });
        const fBack = new StubHTMLButtonElement({
          type: 'button',
          textContent: f.back,
          form: nativeForm,
        });
        const fConfirm = new StubHTMLButtonElement({
          type: 'submit',
          textContent: f.confirm,
          form: nativeForm,
        });
        const fReceive = new StubHTMLButtonElement({
          type: 'button',
          textContent: f.receiveByEmail,
          form: nativeForm,
        });
        const fPassword = new StubHTMLButtonElement({
          type: 'button',
          textContent: f.signInPassword,
          form: nativeForm,
        });
        nativeForm.elements = [formInput, fBack, fConfirm, fReceive, fPassword];
        formWrap.append(
          formHeading,
          formInput,
          fBack,
          fConfirm,
          fReceive,
          fPassword,
        );
        formRoot.append(formWrap);
        const formDoc = makeDoc(formRoot);

        assert.equal(
          hasOtpField(formDoc),
          true,
          `${f.locale} form: hasOtpField`,
        );
        const formOutcome = fillOtp(formDoc, f.code);
        assert.equal(formOutcome.filled, true, `${f.locale} form: filled`);
        assert.equal(
          formOutcome.submitted,
          true,
          `${f.locale} form: submitted`,
        );
        assert.equal(formInput.value, f.code, `${f.locale} form: value`);
        assert.equal(
          submittedLabel,
          f.confirm,
          `${f.locale} form: submitted via confirm`,
        );
        assert.equal(
          fBack.clickedCount,
          0,
          `${f.locale} form: back not clicked`,
        );
        assert.equal(
          fReceive.clickedCount,
          0,
          `${f.locale} form: receiveByEmail not clicked`,
        );
        assert.equal(
          fPassword.clickedCount,
          0,
          `${f.locale} form: signInPassword not clicked`,
        );
      }
    },
  );
});

test('fillOtp detects OTP fields and auto-submits CTA across all 20 target languages', () => {
  const cases = [
    ['pt-BR', 'Digite o código de verificação', 'Confirmar', 'Voltar'],
    ['pt-PT', 'Introduza o código de acesso', 'Avançar', 'Reenviar código'],
    ['es', 'Ingresa tu código de verificación', 'Confirmar', 'Volver'],
    ['fr', 'Saisissez votre code de vérification', 'Valider', 'Renvoyer'],
    ['zh-CN', '请输入验证码', '确认', '重新发送'],
    ['zh-TW', '請輸入驗證碼', '確認', '重新發送'],
    ['de', 'Bestätigungscode eingeben', 'Bestätigen', 'Erneut senden'],
    ['it', 'Inserisci il codice di verifica', 'Conferma', 'Indietro'],
    ['ja', '確認コードを入力してください', '認証', '再送信'],
    ['ko', '인증번호를 입력하세요', '확인', '다시 보내기'],
    ['ru', 'Введите код подтверждения', 'Подтвердить', 'Отправить повторно'],
    ['nl', 'Voer uw verificatiecode in', 'Bevestigen', 'Opnieuw verzenden'],
    ['pl', 'Wpisz kod weryfikacyjny', 'Potwierdź', 'Wstecz'],
    ['ar', 'أدخل رمز التحقق', 'تأكيد', 'إعادة إرسال'],
    ['hi', 'सत्यापन कोड दर्ज करें', 'पुष्टि करें', 'पुनः भेजें'],
    ['tr', 'Doğrulama kodunu girin', 'Onayla', 'Tekrar gönder'],
    ['id', 'Masukkan kode verifikasi', 'Verifikasi', 'Kirim ulang'],
    ['vi', 'Nhập mã xác minh', 'Xác nhận', 'Gửi lại'],
    ['th', 'กรอกรหัสยืนยัน', 'ยืนยัน', 'ส่งอีกครั้ง'],
    ['sv', 'Ange din verifieringskod', 'Bekräfta', 'Skicka igen'],
    ['uk', 'Введіть код підтвердження', 'Підтвердити', 'Назад'],
  ];

  withDomStubs(
    ({ StubElement, StubHTMLButtonElement, StubHTMLInputElement, makeDoc }) => {
      for (const [lang, placeholder, confirmText, rejectText] of cases) {
        const root = new StubElement();
        const card = new StubElement();
        const input = new StubHTMLInputElement({
          type: 'text',
          placeholder,
        });
        const rejectBtn = new StubHTMLButtonElement({
          type: 'button',
          textContent: rejectText,
        });
        const confirmBtn = new StubHTMLButtonElement({
          type: 'button',
          textContent: confirmText,
        });
        card.append(input, rejectBtn, confirmBtn);
        root.append(card);
        const doc = makeDoc(root);

        assert.equal(hasOtpField(doc), true, `${lang}: hasOtpField`);
        const outcome = fillOtp(doc, '482913');
        assert.equal(outcome.filled, true, `${lang}: filled`);
        assert.equal(outcome.submitted, true, `${lang}: submitted`);
        assert.equal(input.value, '482913', `${lang}: value`);
        assert.equal(confirmBtn.clickedCount, 1, `${lang}: confirm clicked`);
        assert.equal(rejectBtn.clickedCount, 0, `${lang}: reject not clicked`);
      }

      // Localized split-digit boxes without maxLength=1 using DIGIT_BOX_HINT
      for (const [lang, labelPrefix] of [
        ['pt', 'Dígito'],
        ['fr', 'Chiffre'],
        ['de', 'Ziffer'],
        ['ru', 'Цифра'],
        ['tr', 'Rakam'],
        ['ar', 'رقم'],
      ]) {
        const root = new StubElement();
        const row = new StubElement();
        const boxes = Array.from(
          { length: 6 },
          (_, i) =>
            new StubHTMLInputElement({
              type: 'text',
              inputMode: 'numeric',
              maxLength: -1,
              'aria-label': `${labelPrefix} ${String(i + 1)}`,
              width: 44,
            }),
        );
        row.append(...boxes);
        root.append(row);
        const doc = makeDoc(root);
        assert.equal(hasOtpField(doc), true, `${lang} digit boxes`);
        assert.equal(
          fillOtp(doc, '654321', { autoSubmit: false }).filled,
          true,
          `${lang} digit boxes fill`,
        );
        assert.equal(boxes.map((b) => b.value).join(''), '654321');
      }
    },
  );
});

test('fillOtp rejects standalone localized password/card/postal/promo/contact inputs while allowing one-time passwords', () => {
  withDomStubs(({ StubElement, StubHTMLInputElement, makeDoc }) => {
    const standalonePasswords = [
      'Senha',
      'Palavra-passe',
      'Contraseña',
      'Clave',
      'Mot de passe',
      'Passwort',
      'Kennwort',
      'Wachtwoord',
      'Hasło',
      'Пароль',
      'Lösenord',
      'Şifre',
      'Parola',
      'Kata sandi',
      'Mật khẩu',
      'كلمة المرور',
      'पासवर्ड',
      '密码',
      '密碼',
      'パスワード',
      '비밀번호',
      'รหัสผ่าน',
    ];
    for (const label of standalonePasswords) {
      const root = new StubElement();
      const inp = new StubHTMLInputElement({
        type: 'password',
        inputMode: 'numeric',
        maxLength: 6,
        placeholder: label,
      });
      root.append(inp);
      assert.equal(
        hasOtpField(makeDoc(root, inp)),
        false,
        `must reject standalone password: ${label}`,
      );
    }

    const oneTimePasswords = [
      'Senha única',
      'Palavra-passe única',
      'Contraseña de un solo uso',
      'Mot de passe à usage unique',
      'Einmalpasswort',
      'Password monouso',
      'Eenmalig wachtwoord',
      'Hasło jednorazowe',
      'Одноразовый пароль',
      'Одноразовий пароль',
      'Engångslösenord',
      'Tek kullanımlık şifre',
      'Kata sandi sekali pakai',
      'Mật khẩu một lần',
      'كلمة مرور لمرة واحدة',
      'वन-टाइम पासवर्ड',
      '动态密码',
      '動態密碼',
      'ワンタイムパスワード',
      '일회용 비밀번호',
      'รหัสผ่านครั้งเดียว',
    ];
    for (const label of oneTimePasswords) {
      const root = new StubElement();
      const inp = new StubHTMLInputElement({
        type: 'password',
        placeholder: label,
      });
      root.append(inp);
      const doc = makeDoc(root, inp);
      assert.equal(
        hasOtpField(doc),
        true,
        `must allow one-time password: ${label}`,
      );
      assert.equal(
        fillOtp(doc, '482913', { autoSubmit: false }).filled,
        true,
        `must fill one-time password: ${label}`,
      );
    }

    const hardRejectedFields = [
      'CEP',
      'CPF',
      'Cupom de desconto',
      'Código postal',
      'Número do cartão',
      'Code postal',
      'Code promo',
      'PLZ',
      'Gutscheincode',
      'Codice postale',
      'CAP',
      'Kod pocztowy',
      'Промокод',
      'Почтовый индекс',
      'Posta kodu',
      'Kode pos',
      'Mã bưu chính',
      'الرمز البريدي',
      'पिन कोड',
      '邮政编码',
      '郵便番号',
      '우편번호',
      'รหัสไปรษณีย์',
    ];
    for (const placeholder of hardRejectedFields) {
      const root = new StubElement();
      const inp = new StubHTMLInputElement({
        type: 'tel',
        maxLength: 6,
        placeholder,
      });
      root.append(inp);
      assert.equal(
        hasOtpField(makeDoc(root, inp)),
        false,
        `must hard-reject: ${placeholder}`,
      );
    }

    const contactRejected = [
      'Telefone',
      'Correo electrónico',
      'Téléphone',
      'Telefonnummer',
      'Телефон',
      'رقم الهاتف',
      'फ़ोन नंबर',
      '手机号',
      '電話番号',
      '전화번호',
      'เบอร์โทรศัพท์',
    ];
    for (const placeholder of contactRejected) {
      const root = new StubElement();
      const inp = new StubHTMLInputElement({
        type: 'tel',
        maxLength: 6,
        placeholder,
      });
      root.append(inp);
      assert.equal(
        hasOtpField(makeDoc(root, inp)),
        false,
        `must reject contact field: ${placeholder}`,
      );
    }

    // Contact word alongside OTP hint must STILL be accepted
    const emailOtpRoot = new StubElement();
    const emailOtpInput = new StubHTMLInputElement({
      type: 'text',
      labels: [{ textContent: 'Digite o código enviado para seu email' }],
    });
    emailOtpRoot.append(emailOtpInput);
    assert.equal(hasOtpField(makeDoc(emailOtpRoot)), true);
  });
});

test('fillOtp rejects localized authenticator-app prompts without blocking localized SMS/email screens', () => {
  withDomStubs(({ StubElement, StubHTMLInputElement, makeDoc }) => {
    const totpPrompts = [
      'Digite o código do seu aplicativo autenticador',
      "Entrez le code de votre application d'authentification",
      'Geben Sie den Code aus Ihrer Authentifizierungs-App ein',
      'Введите код из приложения аутентификации',
      '请输入身份验证器中的验证码',
      '認証アプリのコードを入力してください',
      '인증 앱의 코드를 입력하세요',
      'أدخل الرمز من تطبيق المصادقة',
      'กรอกรหัสจากแอปยืนยันตัวตนของคุณ',
    ];
    for (const promptText of totpPrompts) {
      const root = new StubElement();
      const card = new StubElement();
      const p = new StubElement({ tagName: 'P', textContent: promptText });
      const inp = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
      });
      card.append(p, inp);
      root.append(card);
      assert.equal(
        hasOtpField(makeDoc(root, inp)),
        false,
        `must reject TOTP prompt: ${promptText}`,
      );
    }

    // Delivered email prompt with alternative authenticator option must STILL be fillable
    const deliveredRoot = new StubElement();
    const deliveredCard = new StubElement();
    const deliveredP = new StubElement({
      tagName: 'P',
      textContent: 'Digite o código enviado para seu email.',
    });
    const deliveredInp = new StubHTMLInputElement({
      autocomplete: 'one-time-code',
    });
    const altP = new StubElement({
      tagName: 'P',
      textContent: 'Ou use seu aplicativo autenticador em vez disso.',
    });
    deliveredCard.append(deliveredP, deliveredInp, altP);
    deliveredRoot.append(deliveredCard);
    assert.equal(hasOtpField(makeDoc(deliveredRoot, deliveredInp)), true);
  });
});

test('fillOtp clicks submit button onClick handlers and skips auto-submit when sibling editable inputs are empty', () => {
  withDomStubs(
    ({
      StubElement,
      StubHTMLButtonElement,
      StubHTMLInputElement,
      makeDoc,
      makeForm,
    }) => {
      // 1. VTEX CodeConfirmation: <form> has no onSubmit; <button type="submit"> handles click + preventDefault.
      const vtexRoot = new StubElement();
      const vtexForm = makeForm(() => {
        throw new Error('native form submit must not run');
      });
      const vtexToken = new StubHTMLInputElement({
        name: 'token',
        type: 'text',
        placeholder: 'Adicione seu código de acesso',
        form: vtexForm,
      });
      const vtexBack = new StubHTMLButtonElement({
        type: 'button',
        textContent: 'Voltar',
        form: vtexForm,
      });
      const vtexConfirm = new StubHTMLButtonElement({
        type: 'submit',
        textContent: 'Confirmar',
        form: vtexForm,
      });
      let confirmedCode = '';
      vtexConfirm.addEventListener('click', (event) => {
        event.preventDefault();
        confirmedCode = vtexToken.value;
      });
      vtexForm.elements = [vtexToken, vtexBack, vtexConfirm];
      vtexRoot.append(vtexToken, vtexBack, vtexConfirm);
      const vtexOutcome = fillOtp(makeDoc(vtexRoot, vtexToken), '972044');
      assert.deepEqual(vtexOutcome, {
        filled: true,
        enter: true,
        submitted: true,
      });
      assert.equal(confirmedCode, '972044');
      assert.equal(vtexConfirm.clickedCount, 1);
      assert.equal(vtexBack.clickedCount, 0);

      // 2. VTEX forgotPasswordForm with empty password fields: fill token, do not press Enter or submit.
      const resetRoot = new StubElement();
      const resetForm = makeForm(() => {
        throw new Error('forgotPasswordForm must not auto-submit');
      });
      const resetToken = new StubHTMLInputElement({
        name: 'token',
        type: 'text',
        placeholder: 'Adicione seu código de acesso',
        form: resetForm,
      });
      const newPassword = new StubHTMLInputElement({
        type: 'password',
        placeholder: 'Adicione sua senha',
        form: resetForm,
      });
      const confirmPassword = new StubHTMLInputElement({
        type: 'password',
        placeholder: 'Confirmar senha',
        form: resetForm,
      });
      const resetBack = new StubHTMLButtonElement({
        type: 'button',
        textContent: 'Voltar',
        form: resetForm,
      });
      const resetCreate = new StubHTMLButtonElement({
        type: 'submit',
        textContent: 'Criar',
        form: resetForm,
      });
      resetForm.elements = [
        resetToken,
        newPassword,
        confirmPassword,
        resetBack,
        resetCreate,
      ];
      resetRoot.append(
        resetToken,
        newPassword,
        confirmPassword,
        resetBack,
        resetCreate,
      );
      const resetEmptyOutcome = fillOtp(
        makeDoc(resetRoot, resetToken),
        '972044',
      );
      assert.deepEqual(resetEmptyOutcome, {
        filled: true,
        enter: false,
        submitted: false,
      });
      assert.equal(resetToken.value, '972044');
      assert.equal(newPassword.value, '');
      assert.equal(confirmPassword.value, '');
      assert.equal(resetToken.events.includes('keydown'), false);
      assert.equal(resetBack.clickedCount, 0);
      assert.equal(resetCreate.clickedCount, 0);

      // Same forgotPasswordForm once password fields are already filled: clicks Criar.
      resetToken.value = '';
      newPassword.value = 'secret-pass';
      confirmPassword.value = 'secret-pass';
      let createdCode = '';
      resetCreate.addEventListener('click', (event) => {
        event.preventDefault();
        createdCode = resetToken.value;
      });
      const resetFilledOutcome = fillOtp(
        makeDoc(resetRoot, resetToken),
        '972044',
      );
      assert.deepEqual(resetFilledOutcome, {
        filled: true,
        enter: true,
        submitted: true,
      });
      assert.equal(createdCode, '972044');
      assert.equal(resetCreate.clickedCount, 1);
      assert.equal(resetBack.clickedCount, 0);

      // 3. Non-blocking sibling controls (unchecked checkbox, hidden input) do not block auto-submit.
      const chkRoot = new StubElement();
      let chkSubmitted = false;
      const chkForm = makeForm(() => {
        chkSubmitted = true;
      });
      const chkToken = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: chkForm,
      });
      const rememberBox = new StubHTMLInputElement({
        type: 'checkbox',
        form: chkForm,
      });
      const hiddenField = new StubHTMLInputElement({
        type: 'hidden',
        form: chkForm,
      });
      const chkVerify = new StubHTMLButtonElement({
        type: 'submit',
        textContent: 'Verify',
        form: chkForm,
      });
      chkForm.elements = [chkToken, rememberBox, hiddenField, chkVerify];
      chkRoot.append(chkToken, rememberBox, hiddenField, chkVerify);
      const chkOutcome = fillOtp(makeDoc(chkRoot, chkToken), '482913');
      assert.deepEqual(chkOutcome, {
        filled: true,
        enter: true,
        submitted: true,
      });
      assert.equal(chkSubmitted, true);

      // 4. Non-<form> SPA card with empty sibling password field skips Confirm CTA click.
      const spaRoot = new StubElement();
      const spaCard = new StubElement();
      const spaToken = new StubHTMLInputElement({
        name: 'token',
        placeholder: 'Adicione seu código de acesso',
      });
      const spaPassword = new StubHTMLInputElement({
        type: 'password',
        placeholder: 'Adicione sua senha',
      });
      const spaConfirm = new StubHTMLButtonElement({
        type: 'button',
        textContent: 'Confirmar',
      });
      spaCard.append(spaToken, spaPassword, spaConfirm);
      spaRoot.append(spaCard);
      const spaOutcome = fillOtp(makeDoc(spaRoot, spaToken), '972044');
      assert.deepEqual(spaOutcome, {
        filled: true,
        enter: true,
        submitted: false,
      });
      assert.equal(spaConfirm.clickedCount, 0);

      // 5. Failed constraint validation: no preventDefault on click and requestSubmit does not fire submit.
      const valRoot = new StubElement();
      const valForm = makeForm();
      valForm.requestSubmit = () => {};
      const valToken = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: valForm,
      });
      const valSubmit = new StubHTMLButtonElement({
        type: 'submit',
        textContent: 'Verify',
        form: valForm,
      });
      valForm.elements = [valToken, valSubmit];
      valRoot.append(valToken, valSubmit);
      const valOutcome = fillOtp(makeDoc(valRoot, valToken), '482913');
      assert.deepEqual(valOutcome, {
        filled: true,
        enter: true,
        submitted: false,
      });
      assert.equal(valSubmit.clickedCount, 1);
    },
  );
});

test('fillOtp and fillOtpAsync ignore aria-hidden and visually-clipped submit buttons (Shopify FormP0-61 regression)', async () => {
  await withDomStubs(
    async ({
      StubElement,
      StubHTMLButtonElement,
      StubHTMLInputElement,
      makeDoc,
      makeForm,
    }) => {
      const buildShopifyForm = () => {
        const root = new StubElement();
        let nativeSubmitted = false;
        let stateCode = '';
        let enterSawCode = null;
        const form = makeForm(() => {
          nativeSubmitted = true;
        });
        form.id = 'FormP0-61';
        const input = new StubHTMLInputElement({
          type: 'text',
          inputMode: 'numeric',
          maxLength: 6,
          autocomplete: 'one-time-code',
          'aria-label': '6-digit code',
          opacity: '0',
          form,
        });
        input.on('input', () => {
          queueMicrotask(() => {
            stateCode = input.value;
          });
        });
        input.on('keydown', () => {
          enterSawCode = stateCode;
        });
        const hiddenWrap = new StubElement({
          clip: 'rect(0px, 0px, 0px, 0px)',
          overflow: 'hidden',
          width: 1,
          height: 1,
        });
        const hiddenSubmit = new StubHTMLButtonElement({
          type: 'submit',
          tabindex: '-1',
          'aria-hidden': 'true',
          textContent: 'Submit',
          form,
        });
        hiddenWrap.append(hiddenSubmit);
        form.elements = [input, hiddenSubmit];
        root.append(input, hiddenWrap);
        return {
          doc: makeDoc(root, input),
          input,
          hiddenSubmit,
          wasSubmitted: () => nativeSubmitted,
          sawCode: () => enterSawCode,
        };
      };

      const syncCase = buildShopifyForm();
      const syncOutcome = fillOtp(syncCase.doc, '482913');
      assert.equal(syncCase.input.value, '482913');
      assert.deepEqual(syncOutcome, {
        filled: true,
        enter: true,
        submitted: false,
      });
      assert.equal(syncCase.hiddenSubmit.clickedCount, 0);
      assert.equal(syncCase.wasSubmitted(), false);
      assert.equal(syncCase.sawCode(), '');

      const asyncCase = buildShopifyForm();
      const asyncOutcome = await fillOtpAsync(asyncCase.doc, '482913');
      assert.equal(asyncCase.input.value, '482913');
      assert.deepEqual(asyncOutcome, {
        filled: true,
        enter: true,
        submitted: false,
      });
      assert.equal(asyncCase.hiddenSubmit.clickedCount, 0);
      assert.equal(asyncCase.wasSubmitted(), false);
      assert.equal(asyncCase.sawCode(), '482913');

      for (const hiddenStyle of [
        { clip: 'rect(0px, 0px, 0px, 0px)' },
        { clipPath: 'inset(50%)' },
        { overflow: 'hidden', width: 1, height: 1 },
        { opacity: '0' },
      ]) {
        const rootOnlyHidden = new StubElement();
        const formOnlyHidden = makeForm(() => {
          throw new Error('visually-hidden submit button must not be clicked');
        });
        const inpOnly = new StubHTMLInputElement({
          autocomplete: 'one-time-code',
          form: formOnlyHidden,
        });
        const wrapOnly = new StubElement(hiddenStyle);
        const hiddenBtnOnly = new StubHTMLButtonElement({
          type: 'submit',
          textContent: 'Hidden Submit',
          form: formOnlyHidden,
        });
        wrapOnly.append(hiddenBtnOnly);
        formOnlyHidden.elements = [inpOnly, hiddenBtnOnly];
        rootOnlyHidden.append(inpOnly, wrapOnly);
        const onlyOutcome = await fillOtpAsync(
          makeDoc(rootOnlyHidden, inpOnly),
          '482913',
        );
        assert.deepEqual(onlyOutcome, {
          filled: true,
          enter: true,
          submitted: false,
        });
        assert.equal(hiddenBtnOnly.clickedCount, 0);

        const rootPaired = new StubElement();
        let verifyClicked = false;
        const formPaired = makeForm((submitter) => {
          verifyClicked = submitter.textContent === 'Verify';
        });
        const inpPaired = new StubHTMLInputElement({
          autocomplete: 'one-time-code',
          form: formPaired,
        });
        const wrapPaired = new StubElement(hiddenStyle);
        const hiddenBtnPaired = new StubHTMLButtonElement({
          type: 'submit',
          textContent: 'Hidden Submit',
          form: formPaired,
        });
        const verifyBtn = new StubHTMLButtonElement({
          type: 'submit',
          textContent: 'Verify',
          form: formPaired,
        });
        wrapPaired.append(hiddenBtnPaired);
        formPaired.elements = [inpPaired, hiddenBtnPaired, verifyBtn];
        rootPaired.append(inpPaired, wrapPaired, verifyBtn);
        const pairedOutcome = await fillOtpAsync(
          makeDoc(rootPaired, inpPaired),
          '482913',
        );
        assert.deepEqual(pairedOutcome, {
          filled: true,
          enter: true,
          submitted: true,
        });
        assert.equal(hiddenBtnPaired.clickedCount, 0);
        assert.equal(verifyBtn.clickedCount, 1);
        assert.equal(verifyClicked, true);
      }
    },
  );
});

test('fillOtpAsync waits for framework state flush, skips double-submit, handles digit groups, and aborts when cleared or disabled', async () => {
  await withDomStubs(
    async ({
      StubElement,
      StubHTMLButtonElement,
      StubHTMLInputElement,
      makeDoc,
      makeForm,
    }) => {
      // 1. Visible submit button starts disabled until microtask state updates.
      const spaRoot = new StubElement();
      let spaState = '';
      let spaSubmittedCode = '';
      const spaForm = makeForm();
      const spaInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        inputMode: 'numeric',
        form: spaForm,
      });
      const spaSubmit = new StubHTMLButtonElement({
        type: 'submit',
        textContent: 'Verify',
        form: spaForm,
      });
      spaSubmit.disabled = true;
      spaInput.on('input', () => {
        queueMicrotask(() => {
          spaState = spaInput.value;
          spaSubmit.disabled = spaState.length !== 6;
        });
      });
      spaSubmit.addEventListener('click', (event) => {
        event.preventDefault();
        spaSubmittedCode = spaState;
      });
      spaForm.elements = [spaInput, spaSubmit];
      spaRoot.append(spaInput, spaSubmit);
      const spaOutcome = await fillOtpAsync(
        makeDoc(spaRoot, spaInput),
        '482913',
      );
      assert.deepEqual(spaOutcome, {
        filled: true,
        enter: true,
        submitted: true,
      });
      assert.equal(spaSubmit.clickedCount, 1);
      assert.equal(spaSubmittedCode, '482913');

      // 2a. Auto-submit during synchronous input skips advance().
      const autoSyncRoot = new StubElement();
      const autoSyncForm = makeForm();
      const autoSyncInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: autoSyncForm,
      });
      const autoSyncSubmit = new StubHTMLButtonElement({
        type: 'submit',
        textContent: 'Verify',
        form: autoSyncForm,
      });
      autoSyncInput.on('input', () => {
        autoSyncForm.fireSubmit();
      });
      autoSyncForm.elements = [autoSyncInput, autoSyncSubmit];
      autoSyncRoot.append(autoSyncInput, autoSyncSubmit);
      const autoSyncOutcome = await fillOtpAsync(
        makeDoc(autoSyncRoot, autoSyncInput),
        '482913',
      );
      assert.deepEqual(autoSyncOutcome, {
        filled: true,
        enter: false,
        submitted: true,
      });
      assert.equal(autoSyncSubmit.clickedCount, 0);
      assert.equal(autoSyncInput.events.includes('keydown'), false);

      // 2b. Auto-submit during microtask settle skips advance().
      const autoAsyncRoot = new StubElement();
      const autoAsyncForm = makeForm();
      const autoAsyncInput = new StubHTMLInputElement({
        autocomplete: 'one-time-code',
        form: autoAsyncForm,
      });
      const autoAsyncSubmit = new StubHTMLButtonElement({
        type: 'submit',
        textContent: 'Verify',
        form: autoAsyncForm,
      });
      autoAsyncInput.on('input', () => {
        queueMicrotask(() => {
          autoAsyncForm.fireSubmit();
        });
      });
      autoAsyncForm.elements = [autoAsyncInput, autoAsyncSubmit];
      autoAsyncRoot.append(autoAsyncInput, autoAsyncSubmit);
      const autoAsyncOutcome = await fillOtpAsync(
        makeDoc(autoAsyncRoot, autoAsyncInput),
        '482913',
      );
      assert.deepEqual(autoAsyncOutcome, {
        filled: true,
        enter: false,
        submitted: true,
      });
      assert.equal(autoAsyncSubmit.clickedCount, 0);
      assert.equal(autoAsyncInput.events.includes('keydown'), false);

      // 3. Multi-box digit group with async state flush.
      const grpRoot = new StubElement();
      const grpContainer = new StubElement();
      const grpForm = makeForm();
      const digits = ['', '', '', '', '', ''];
      let grpSubmittedCode = '';
      const grpSubmit = new StubHTMLButtonElement({
        type: 'submit',
        textContent: 'Confirm',
        form: grpForm,
      });
      grpSubmit.disabled = true;
      const grpBoxes = digits.map((_, index) => {
        const box = new StubHTMLInputElement({
          type: 'tel',
          inputMode: 'numeric',
          maxLength: 1,
          width: 44,
          form: grpForm,
        });
        box.on('input', () => {
          queueMicrotask(() => {
            digits[index] = box.value;
            grpSubmit.disabled = digits.join('').length !== 6;
          });
        });
        return box;
      });
      grpSubmit.addEventListener('click', (event) => {
        event.preventDefault();
        grpSubmittedCode = digits.join('');
      });
      grpContainer.append(...grpBoxes);
      grpForm.elements = [...grpBoxes, grpSubmit];
      grpRoot.append(grpContainer, grpSubmit);
      const grpOutcome = await fillOtpAsync(
        makeDoc(grpRoot, grpBoxes[0]),
        '908172',
      );
      assert.deepEqual(grpOutcome, {
        filled: true,
        enter: true,
        submitted: true,
      });
      assert.equal(grpSubmit.clickedCount, 1);
      assert.equal(grpSubmittedCode, '908172');

      // 4. Input disabled or cleared during settle skips advance().
      for (const mutate of [
        (el) => {
          el.disabled = true;
        },
        (el) => {
          el.value = '';
        },
      ]) {
        const abortRoot = new StubElement();
        const abortForm = makeForm();
        const abortInput = new StubHTMLInputElement({
          autocomplete: 'one-time-code',
          form: abortForm,
        });
        const abortSubmit = new StubHTMLButtonElement({
          type: 'submit',
          textContent: 'Verify',
          form: abortForm,
        });
        abortInput.on('input', () => {
          queueMicrotask(() => {
            mutate(abortInput);
          });
        });
        abortForm.elements = [abortInput, abortSubmit];
        abortRoot.append(abortInput, abortSubmit);
        const abortOutcome = await fillOtpAsync(
          makeDoc(abortRoot, abortInput),
          '482913',
        );
        assert.deepEqual(abortOutcome, {
          filled: true,
          enter: false,
          submitted: false,
        });
        assert.equal(abortSubmit.clickedCount, 0);
        assert.equal(abortInput.events.includes('keydown'), false);
      }
    },
  );
});
