# Bot Pond

A private web app with four floating helpers. Tap a bot for a one-to-one chat, or open the group chat and hear each of them answer.

## Helpers

- **Mira** — calm planner
- **Bolt** — practical fixer
- **Pip** — short blunt friend
- **Lumen** — curious explainer

## Run locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Chats are stored in Postgres when `DATABASE_URL` is set, and in a local PGlite folder otherwise.

## Replies

Bots reply through a model API. Set `XAI_API_KEY` or `OPENAI_API_KEY` as an app secret. Do not put keys in the repo. Without a key, the app still opens and saves chats, and it shows a note that replies need a key.
