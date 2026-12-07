import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { toSlackMessage, discordToSlack } from '../lib/format.js';
import handler from '../api/envoyer.js';

// Real payloads captured from Envoyer on 2026-12-08 (staging project).
const SUCCESS = {
  content:
    'Your project has deployed successfully.\n\n**Project:** [SE- Staging-NEW](https://envoyer.io/projects/92770)\n**Commit:** [6139666](https://github.com/SimplyEarth/simplyearth/commit/613966623119b06f2188598dea92bb7791e1b3e1)\n**Committer:** Artfred Dela Cruz\n**Branch:** qa\n',
  embeds: [],
  username: 'Envoyer',
};
const FAILED = { ...SUCCESS, content: SUCCESS.content.replace('has deployed successfully.', 'has failed to deploy.') };

test('success payload -> green, headline names the project', () => {
  const m = toSlackMessage(SUCCESS);
  assert.equal(m.text, ':white_check_mark: *Deploy succeeded* — SE- Staging-NEW');
  assert.equal(m.attachments[0].color, '#2eb886');
  assert.match(m.attachments[0].text, /\*Project:\* <https:\/\/envoyer\.io\/projects\/92770\|SE- Staging-NEW>/);
  assert.match(m.attachments[0].text, /\*Branch:\* qa/);
});

test('failed payload -> red', () => {
  const m = toSlackMessage(FAILED);
  assert.equal(m.text, ':x: *Deploy FAILED* — SE- Staging-NEW');
  assert.equal(m.attachments[0].color, '#d40e0d');
});

test('unknown notice is passed through, not dropped', () => {
  const m = toSlackMessage({ content: 'Heartbeat missed for queue worker.' });
  assert.match(m.text, /Envoyer notice/);
  assert.equal(m.attachments[0].text, 'Heartbeat missed for queue worker.');
});

test('rejects unusable payloads', () => {
  for (const p of [null, 'x', {}, { content: '' }, { content: 42 }]) assert.equal(toSlackMessage(p), null);
});

test('escapes Slack control characters but keeps links', () => {
  assert.equal(discordToSlack('a <b> & [x](https://e.com/?a=1&b=2)'), 'a &lt;b&gt; &amp; <https://e.com/?a=1&amp;b=2|x>');
});

// --- handler ---------------------------------------------------------------
function fakeRes() {
  return {
    code: 0,
    body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
  };
}
const req = (over = {}) => ({ method: 'POST', url: '/api/envoyer?token=secret', body: SUCCESS, ...over });

let posted, realFetch;
beforeEach(() => {
  process.env.SLACK_WEBHOOK_URL = 'https://hooks.slack.test/x';
  process.env.RELAY_TOKEN = 'secret';
  posted = [];
  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => { posted.push({ url, body: JSON.parse(opts.body) }); return { ok: true, status: 200, text: async () => 'ok' }; };
});
afterEach(() => { globalThis.fetch = realFetch; });

test('handler: good token posts to Slack', async () => {
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.code, 200);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].url, 'https://hooks.slack.test/x');
  assert.match(posted[0].body.text, /Deploy succeeded/);
});

test('handler: wrong / missing token is 404 and posts nothing', async () => {
  for (const url of ['/api/envoyer?token=nope', '/api/envoyer', '/api/envoyer?token=secretX']) {
    const res = fakeRes();
    await handler(req({ url }), res);
    assert.equal(res.code, 404, url);
  }
  assert.equal(posted.length, 0);
});

test('handler: GET is 405', async () => {
  const res = fakeRes();
  await handler(req({ method: 'GET' }), res);
  assert.equal(res.code, 405);
});

test('handler: unconfigured relay is 500, never posts', async () => {
  delete process.env.RELAY_TOKEN;
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.code, 500);
  assert.equal(posted.length, 0);
});

test('handler: Slack failure surfaces as 502', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => 'no_service' });
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.code, 502);
});

test('handler: bad payload is 400', async () => {
  const res = fakeRes();
  await handler(req({ body: { embeds: [] } }), res);
  assert.equal(res.code, 400);
});
