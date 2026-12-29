import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  confirmsRecoverableChatTrash,
  confirmsSingleMessageDelete,
} from '../dist-test/delete-sms.mjs';
import { extractCode } from '../dist-test/extract-code.mjs';
import { mailFrom } from '../dist-test/fastmail.mjs';
import { fillOtp, hasOtpField } from '../dist-test/fill-otp.mjs';
import { extractMagicLink } from '../dist-test/magic-link.mjs';
import { withDomStubs } from './helpers/dom-stub.mjs';
import { jmapEnvelope } from './helpers/jmap.mjs';

const REQUIRED_LOCALES = [
  'en',
  'pt-BR',
  'pt-PT',
  'es',
  'fr',
  'de',
  'it',
  'nl',
  'pl',
  'ru',
  'uk',
  'sv',
  'tr',
  'id',
  'vi',
  'ar',
  'hi',
  'zh-CN',
  'zh-TW',
  'ja',
  'ko',
  'th',
];

function loadFixture(name) {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'),
  );
}

const otpMessages = loadFixture('otp-messages.json');
const magicLinks = loadFixture('magic-links.json');
const otpForms = loadFixture('otp-forms.json');
const smsDialogs = loadFixture('sms-dialogs.json');

function assertCorpusInvariants(fixture, name) {
  assert.equal(typeof fixture.version, 'string', `${name}: version`);
  assert.ok(Array.isArray(fixture.cases), `${name}: cases array`);
  const ids = new Set();
  const seenLocales = new Set();
  for (const item of fixture.cases) {
    assert.ok(item.id && !ids.has(item.id), `${name}: duplicate id ${item.id}`);
    ids.add(item.id);
    seenLocales.add(item.lang);
    const serialized = JSON.stringify(item);
    assert.ok(
      !/https?:\/\/(?![^"\\]*\.example(?:\.test)?\b)/i.test(serialized),
      `${name}/${item.id}: non-example URL detected`,
    );
    assert.ok(
      !/[A-Z0-9._%+-]+@(?!([A-Z0-9-]+\.)*example\.test\b)[A-Z0-9.-]+\.[A-Z]{2,}/i.test(
        serialized,
      ),
      `${name}/${item.id}: non-example email detected`,
    );
  }
  for (const locale of REQUIRED_LOCALES) {
    assert.ok(seenLocales.has(locale), `${name}: missing locale ${locale}`);
  }
}

test('multilingual fixture corpora satisfy schema, coverage, and anonymization invariants', () => {
  assertCorpusInvariants(otpMessages, 'otp-messages.json');
  assertCorpusInvariants(magicLinks, 'magic-links.json');
  assertCorpusInvariants(otpForms, 'otp-forms.json');
  assertCorpusInvariants(smsDialogs, 'sms-dialogs.json');

  const tpOtp = otpMessages.cases.filter((c) => c.expected !== null);
  const fpOtp = otpMessages.cases.filter((c) => c.expected === null);
  assert.ok(tpOtp.length >= 65, `expected >=65 TP OTPs, got ${tpOtp.length}`);
  assert.ok(fpOtp.length >= 45, `expected >=45 FP OTPs, got ${fpOtp.length}`);
});

test('multilingual corpus: OTP SMS and email extraction + bulk filtering', () => {
  for (const item of otpMessages.cases) {
    if (item.channel === 'email' && item.html) {
      const headers = item.headers ?? {};
      const record = {
        id: item.id,
        subject: item.subject ?? '',
        preview: '',
        from: [{ name: item.sender, email: item.sender }],
        receivedAt: '2026-12-20T00:00:00Z',
        htmlBody: [{ partId: 'h1' }],
        bodyValues: { h1: { value: item.html } },
        ...(headers['List-Unsubscribe']
          ? { 'header:List-Unsubscribe': headers['List-Unsubscribe'] }
          : {}),
        ...(headers.Precedence
          ? { 'header:Precedence': headers.Precedence }
          : {}),
      };
      const [hit] = mailFrom(jmapEnvelope(record));
      if (item.expectBulk) {
        assert.equal(hit.isBulk, true, `${item.id}: expected isBulk`);
      } else {
        assert.equal(
          extractCode(hit.text),
          item.expected,
          `${item.id} (${item.lang}/${item.category})`,
        );
      }
    } else {
      assert.equal(
        extractCode(item.text),
        item.expected,
        `${item.id} (${item.lang}/${item.category})`,
      );
    }
  }
});

test('multilingual corpus: magic-link emails and localized safety filters', () => {
  for (const item of magicLinks.cases) {
    assert.equal(
      extractMagicLink(item.text, item.html),
      item.expected,
      `${item.id} (${item.lang}/${item.category})`,
    );
  }
});

test('multilingual corpus: OTP form detection, autofill, submit CTA, and rejections', () => {
  withDomStubs(
    ({ StubElement, StubHTMLButtonElement, StubHTMLInputElement, makeDoc }) => {
      for (const item of otpForms.cases) {
        const root = new StubElement();
        const card = new StubElement({ dir: item.dir ?? 'ltr' });
        if (item.heading) {
          card.append(new StubElement({ textContent: item.heading }));
        }

        if (item.kind === 'split') {
          const boxes = Array.from(
            { length: 6 },
            (_, i) =>
              new StubHTMLInputElement({
                type: 'text',
                inputMode: item.inputMode ?? 'numeric',
                maxLength: -1,
                'aria-label': `${item.label} ${String(i + 1)}`,
                width: 44,
              }),
          );
          card.append(...boxes);
          const submitBtn = item.submitLabel
            ? new StubHTMLButtonElement({
                type: 'button',
                textContent: item.submitLabel,
              })
            : null;
          if (submitBtn) card.append(submitBtn);
          root.append(card);
          const doc = makeDoc(root);

          assert.equal(hasOtpField(doc), item.shouldFill, `${item.id}: detect`);
          const outcome = fillOtp(doc, item.code);
          assert.equal(outcome.filled, item.shouldFill, `${item.id}: filled`);
          if (item.shouldFill) {
            assert.equal(
              boxes.map((b) => b.value).join(''),
              item.code,
              `${item.id}: split value`,
            );
            assert.equal(
              outcome.submitted,
              Boolean(item.shouldSubmit),
              `${item.id}: submitted`,
            );
            if (submitBtn && item.shouldSubmit) {
              assert.equal(submitBtn.clickedCount, 1, `${item.id}: clicked`);
            }
          }
          continue;
        }

        const labelEl = new StubElement({
          tagName: 'LABEL',
          textContent: item.label,
        });
        const input = new StubHTMLInputElement({
          type: item.type ?? 'text',
          inputMode: item.inputMode ?? '',
          maxLength: item.maxLength ?? -1,
          placeholder: item.placeholder ?? '',
          name: item.name ?? '',
          labels: [labelEl],
        });
        card.append(labelEl, input);
        const submitBtn = item.submitLabel
          ? new StubHTMLButtonElement({
              type: 'button',
              textContent: item.submitLabel,
            })
          : null;
        if (submitBtn) card.append(submitBtn);
        root.append(card);
        const doc = makeDoc(root, item.kind === 'reject' ? input : null);

        if (item.shouldFill) {
          assert.equal(hasOtpField(doc), true, `${item.id}: hasOtpField`);
          const outcome = fillOtp(doc, item.code);
          assert.equal(outcome.filled, true, `${item.id}: filled`);
          assert.equal(input.value, item.code, `${item.id}: value`);
          assert.equal(
            outcome.submitted,
            Boolean(item.shouldSubmit),
            `${item.id}: submitted`,
          );
          if (submitBtn && item.shouldSubmit) {
            assert.equal(submitBtn.clickedCount, 1, `${item.id}: clicked`);
          }
        } else {
          const outcome = fillOtp(doc, item.code, { autoSubmit: false });
          assert.equal(outcome.filled, false, `${item.id}: rejected`);
          assert.equal(input.value, '', `${item.id}: left empty`);
        }
      }
    },
  );
});

test('multilingual corpus: Google Messages single-delete and chat-trash dialogs', () => {
  for (const item of smsDialogs.cases) {
    if (item.mode === 'single') {
      assert.equal(
        confirmsSingleMessageDelete(item.text, item.buttonLabel),
        item.expected,
        `${item.id} (${item.lang})`,
      );
    } else {
      assert.equal(
        confirmsRecoverableChatTrash(item.text, item.buttonLabel, item.sender),
        item.expected,
        `${item.id} (${item.lang})`,
      );
    }
  }
});
