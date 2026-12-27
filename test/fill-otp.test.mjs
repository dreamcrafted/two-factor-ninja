import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  fillOtp,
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
