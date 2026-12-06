# Instagram DM bot that answers clients and collects requests

A ready Instagram Direct bot for a small business: a menu, requests step by step, an AI assistant that answers only
from your data, and every client and request in one table. Change it in plain words with your AI agent.

**Run it:**

```bash
npm install && npm run dev
```

Open http://localhost:3000. No account, no keys, no database to set up — it uses a built-in database in `.data/`.
With Docker and Postgres instead: `docker compose up`.

**Put it online:**

```bash
npx -y apiway deploy
```

Publish anywhere. Easiest: the command above — hosting, a database and an address in a minute, free to start.
No account yet: `npx -y apiway deploy --anonymous`.

## What is inside

- **A menu** and a greeting you write.
- **Requests step by step** — name, phone, date, a choice — with a check of every answer.
- **An AI assistant** that answers only from your own facts and never makes up a number.
- **Clients** — everyone who wrote in Direct, their requests and the conversation, in one table.
- **Alerts** — a new request comes to you, and you answer the client from there.

## Connect Instagram

Instagram does not let a bot read Direct without an approved Meta app. This template does not need one: it
talks to Instagram through Apiway.

1. Switch your Instagram account to Professional (Business or Creator).
2. Deploy with `npx -y apiway deploy` and press **Connect Instagram** in the app.

Without Apiway you see the screens with example clients and requests, and shape the menu and the requests, but
the bot does not answer in Direct.

Before a self-hosted copy is reachable from the internet, set `APP_PASSWORD` (and `APP_USER`, default `admin`).

## Your agent and Apiway

The folder carries the Apiway MCP config for Claude Code, Cursor, VS Code / Copilot, Codex, Gemini CLI, Qwen Code,
Roo Code, Kilo Code, Kiro, Zed, Continue, OpenCode and Crush — open it and allow `apiway`. Any other agent: see
`AGENTS.md` → «Connect Apiway to your agent».

## Hosting on Apiway

Hosting, a Postgres database, an address and your own domain in one command, free to start:
https://apiway.ai/go/template/instagram-bot

## Self-hosting

- Set `DATABASE_URL` to your Postgres (required in production); migrations run by themselves on start.
- The server listens on `PORT` (3000). `Dockerfile` and `docker-compose.yml` included.
- AI, email and SMS features run through Apiway; without it they stay quietly off and the rest works the same.

License: MIT.
