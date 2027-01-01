import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/contact.js';

const resendPayloads = [];
let turnstileHostname = 'primebuild.website';
let resendStatus = 200;
globalThis.fetch = async (url, options) => {
  if (String(url).includes('siteverify')) {
    return Response.json({ success: true, hostname: turnstileHostname });
  }

  if (url === 'https://api.resend.com/emails') {
    resendPayloads.push(JSON.parse(options.body));
    return Response.json({ id: `email-${resendPayloads.length}` }, { status: resendStatus });
  }

  throw new Error(`Unexpected request: ${url}`);
};

const env = {
  ALLOWED_ORIGINS: 'https://primebuild.website',
  TURNSTILE_SECRET_KEY: 'test-secret',
  RESEND_API_KEY: 're_test',
  QUALIFICATION_FORM_URL: 'https://docs.google.com/forms/d/e/test/viewform',
  MAIL_TO: 'internal@example.com',
  MAIL_FROM: 'preventivi@primebuild.website',
  MAIL_REPLY_TO: 'preventivi@primebuild.website',
  EMAIL_STRICT: '1',
};

const request = new Request('https://primebuild.website/contact', {
  method: 'POST',
  headers: {
    Origin: 'https://primebuild.website',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    name: 'Lorenzo & Co',
    email: 'cliente@example.com',
    requestType: 'build',
    subject: 'Nuovo PC',
    message: 'Budget 1500 euro',
    turnstileToken: 'valid-token',
  }),
});

const response = await onRequestPost({ request, env });
const result = await response.json();
assert.equal(response.status, 200);
assert.equal(result.confirmationSent, true);
assert.equal(resendPayloads.length, 2);
assert.deepEqual(resendPayloads[0].to, ['internal@example.com']);
assert.equal(resendPayloads[0].reply_to, 'cliente@example.com');
assert.match(resendPayloads[0].subject, /^\[PRIMO CONTATTO\]/);
assert.deepEqual(resendPayloads[1].to, ['cliente@example.com']);
assert.equal(resendPayloads[1].reply_to, 'preventivi@primebuild.website');
assert.doesNotMatch(resendPayloads[1].html + resendPayloads[1].text, /Lorenzo/, 'Auto-reply must not echo the submitted name');
assert.match(resendPayloads[1].html, /Completa il questionario/);
assert.match(resendPayloads[1].text, /PREVENTIVO COMPLETO — €25/);
assert.match(resendPayloads[1].text, /Include la stessa analisi/);
assert.match(resendPayloads[1].text, /sottratti dal costo della manodopera/);
assert.match(resendPayloads[1].text, /Il mercato dei componenti può cambiare rapidamente/);
assert.match(resendPayloads[1].text, /https:\/\/docs\.google\.com\/forms/);

for (const [body, expected] of [['null',400], ['[]',400], ['{"name":{}}',400], ['invalid',400], ['x'.repeat(16385),413]]) {
  const invalid = new Request('https://primebuild.website/contact', {method:'POST',headers:{Origin:'https://primebuild.website'},body});
  assert.equal((await onRequestPost({request:invalid,env})).status,expected);
}
assert.equal(resendPayloads.length,2,'Invalid input must not send email');

const send = (fields, url = 'https://primebuild.website/contact', testEnv = env) => onRequestPost({ env: testEnv, request: new Request(url, {
  method: 'POST',
  headers: { Origin: 'https://primebuild.website' },
  body: JSON.stringify({ name: 'Test', email: 'cliente@example.com', subject: 'PC', message: 'riga 1\nriga 2', turnstileToken: 'valid-token', ...fields }),
}) });
assert.equal((await send({ subject: 'PC\r\nBcc: a@example.com\u2028X: 1\u0085Y: 2' })).status, 200);
assert.equal(resendPayloads[2].subject, '[PRIMO CONTATTO] PC Bcc: a@example.com X: 1 Y: 2');
assert.match(resendPayloads[2].text, /riga 1\nriga 2/);
for (const email of ['a\u0000b@example.com', 'a\u0085b@example.com', 'x<a@example.com', 'a,b@example.com']) {
  assert.equal((await send({ email })).status, 400);
}
assert.equal((await send({}, 'https://website-6al.pages.dev/contact')).status, 403);
turnstileHostname = 'evil.example';
assert.equal((await send({})).status, 400);
turnstileHostname = 'primebuild.website';
assert.equal(resendPayloads.length, 4, 'Rejected requests must not send email');
resendStatus = 500;
const originalError = console.error;
console.error = () => {};
assert.equal((await send({}, undefined, { ...env, EMAIL_STRICT: undefined })).status, 502, 'A lost message must not report success');
console.error = originalError;
resendStatus = 200;
for (const requestType of ['support', 'other', 'toString', undefined]) {
  const sent = resendPayloads.length;
  assert.equal((await send({ requestType })).status, 200);
  assert.doesNotMatch(resendPayloads[sent + 1].text + resendPayloads[sent + 1].html, /questionario|docs\.google|Ciao Test/);
}
console.log('Contact email flow, JSON types and body limit checks passed.');
