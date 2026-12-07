# envoyer-slack-relay

Posts Envoyer deploy results (success **and** failure) to Slack, without the Envoyer Slack app
(which free Slack workspaces can no longer install).

Envoyer can send its deploy notification in Discord's webhook format to any URL. This tiny
Vercel function receives that, rewrites it into a Slack message (green for success, red for
failure) and posts it to a Slack incoming webhook.

## Setup

1. Deploy to Vercel and set two environment variables:
   - `SLACK_WEBHOOK_URL` — the Slack incoming webhook for the target channel
   - `RELAY_TOKEN` — a long random string (`openssl rand -hex 24`)
2. In each Envoyer project: **Notifications → Add → Discord**, webhook URL:
   `https://<your-app>.vercel.app/api/envoyer?token=<RELAY_TOKEN>`

Envoyer sends no signature, so the token in the URL is the only protection — treat the full URL
as a secret. Wrong or missing token returns 404 and posts nothing.

## What Envoyer sends

```json
{ "content": "Your project has deployed successfully.\n\n**Project:** [Name](https://envoyer.io/projects/1)\n**Commit:** [abc1234](https://github.com/...)\n**Committer:** Jane\n**Branch:** main\n",
  "embeds": [], "username": "Envoyer" }
```

A failure is identical except the first line reads "Your project has failed to deploy."
Anything else Envoyer sends is passed through as a grey "Envoyer notice".

## Develop

```bash
npm test   # node:test, no dependencies
```
