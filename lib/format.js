// Turns an Envoyer notification (sent in Discord's webhook format) into a Slack message.
//
// Envoyer's body looks like:
//   { "content": "Your project has deployed successfully.\n\n**Project:** [Name](url)\n...",
//     "embeds": [], "username": "Envoyer" }
// The status is only ever in the first line of `content`.

const STATUSES = [
  { match: /deployed successfully/i, label: 'Deploy succeeded', emoji: ':white_check_mark:', color: '#2eb886' },
  { match: /failed to deploy/i, label: 'Deploy FAILED', emoji: ':x:', color: '#d40e0d' },
];
const OTHER = { label: 'Envoyer notice', emoji: ':information_source:', color: '#8b8b8b' };

// Slack requires &, < and > to be escaped in message text.
const escapeSlack = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Discord markdown -> Slack mrkdwn: [text](url) -> <url|text>, **bold** -> *bold*.
export function discordToSlack(markdown) {
  return escapeSlack(markdown)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, text, url) => `<${url}|${text}>`)
    .replace(/\*\*(.+?)\*\*/g, '*$1*');
}

// Pulls "**Project:** [Name](url)" -> "Name" for the headline.
function projectName(content) {
  const m = content.match(/\*\*Project:\*\*\s*(?:\[([^\]]+)\]|(.+))/);
  return m ? (m[1] || m[2]).trim() : null;
}

/**
 * @param {unknown} payload parsed JSON body from Envoyer
 * @returns {object|null} Slack webhook body, or null if the payload is not usable
 */
export function toSlackMessage(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const content = typeof payload.content === 'string' ? payload.content.trim() : '';
  if (!content) return null;

  const [firstLine, ...rest] = content.split('\n');
  const status = STATUSES.find((s) => s.match.test(firstLine)) || OTHER;
  const project = projectName(content);
  const headline = `${status.emoji} *${status.label}*${project ? ` — ${escapeSlack(project)}` : ''}`;
  const details = discordToSlack(rest.join('\n').trim() || firstLine);

  return {
    text: headline, // used by notifications / clients without attachment support
    attachments: [{ color: status.color, text: details, mrkdwn_in: ['text'] }],
  };
}
