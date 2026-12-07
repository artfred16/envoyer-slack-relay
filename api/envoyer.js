// POST /api/envoyer?token=<RELAY_TOKEN>
//
// Point an Envoyer project's notification (type: Discord) at this URL. Envoyer sends no
// signature, so the shared token in the URL is the only thing stopping strangers from
// posting fake deploy alerts. Keep the full URL secret.
//
// Env:
//   SLACK_WEBHOOK_URL  Slack incoming webhook for the target channel
//   RELAY_TOKEN        long random string; must match ?token=

import { timingSafeEqual } from 'node:crypto';
import { toSlackMessage } from '../lib/format.js';

function tokenMatches(given, expected) {
  if (typeof given !== 'string' || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body; // Vercel pre-parses JSON
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  const { SLACK_WEBHOOK_URL, RELAY_TOKEN } = process.env;

  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  if (!SLACK_WEBHOOK_URL || !RELAY_TOKEN) return res.status(500).json({ error: 'relay not configured' });

  const token = new URL(req.url, 'http://x').searchParams.get('token');
  if (!tokenMatches(token, RELAY_TOKEN)) return res.status(404).json({ error: 'not found' });

  let payload;
  try {
    payload = await readJson(req);
  } catch {
    return res.status(400).json({ error: 'invalid json' });
  }

  const message = toSlackMessage(payload);
  if (!message) return res.status(400).json({ error: 'unrecognised payload' });

  const slack = await fetch(SLACK_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(8000),
  }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));

  if (!slack.ok) {
    // Never log the webhook URL itself — it is a credential.
    console.error('slack post failed', slack.status, (await slack.text()).slice(0, 200));
    return res.status(502).json({ error: 'slack rejected the message', status: slack.status });
  }
  return res.status(200).json({ ok: true });
}
