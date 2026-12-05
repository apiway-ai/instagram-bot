# Bot core (Telegram and Instagram)

The CORE of a bot app: never edit `lib/bot-core/*`, `components/bot-core/*` or these pages — Apiway
updates them. The bot is configured in `bot/scenario.ts` (CONFIG, approved by the person) and extended
in `bot/hooks.ts` and `app/custom/` (OWN).

## Three layers
- `bot/scenario.ts` — mode (`classic` | `ai`), greeting, menu buttons (≤6, ≤3 on Instagram, the main
  action first), requests and their typed steps (≤4), tone, country for phone numbers, where requests go.
  Validated by `lib/bot-core/scenario-schema.ts` (zod) at start — a broken scenario stops the app with
  the reason. The ONLY place the menu lives.
- `bot/hooks.ts` — `onRequest`, `onMessage`, `customButtons` (buttons of kind `custom`), `extraFacts`.
- `app/custom/` — your own pages.

## How it works
- `engine.ts` — pure state machine: message/button + remembered step → messages + effects. Back / Main
  menu / Cancel, summary → Send, email typo fix (Yes/No), email code, /stop.
- `fields.ts` — phone (libphonenumber-js → E.164, the scenario's country, `tel:`), email (format, MX,
  typo fix), text, photo, choice. Never a regex of your own for these.
- `runtime.ts` — subscriber, owner actions, engine, assistant (`lib/ai-responder`), notifications.
- `telegram.ts` — Bot API through `tg()` (own token, or the Apiway test bot's relay in the preview),
  webhook on the server, long polling on a laptop, `allowed_updates` message + callback_query +
  my_chat_member; commands (ru/en) and the description from the scenario.
- `deliver.ts` — sends on either channel (Instagram through `apiway.instagram.send`, ≤3 buttons, 24 h).
- `notify.ts` — the owner: in the bot with buttons (status new → in progress → done; a reply goes to
  the client) once they linked their Telegram on `/bot`, else `apiway.notify`.
- `broadcasts.ts` + `queue.ts` — Telegram only; DB queue at ~25/s, 429 `retry_after`, 403 → blocked,
  resumes after a restart, duplicate protection (same broadcast within 10 min), "Unsubscribe" button.
  Sent only from the published app with the bot's own token.

## Pages
`/requests` (status filter, status per row), `/subscribers` (search, status/source filters, CSV at
`/subscribers/export`), `/subscribers/[id]` (conversation, "Write", requests, note, "Delete data"),
`/subscribers/links` (ad links `t.me/<bot>?start=<label>` + QR + stats), `/subscribers/broadcasts`,
`/bot` (connection, owner notifications, the menu), `/requests/photo?file=` (a request's photo).

## Tables (`db/migrations/150_bot_core.sql`)
`bot_subscribers`, `bot_messages`, `bot_requests` (the kit's, extended), `bot_links`, `bot_broadcasts`,
`bot_broadcast_recipients`, `bot_owner_links`. Example rows (`is_example`) are added on the first start
of an empty app (`lib/bot-core/examples.ts`).

## Needs
Module `ai-responder` (the assistant). SDK: `notify`, `email.send` (email codes), `instagram.dm`
(Instagram kit). Env: `TELEGRAM_BOT_TOKEN` (Telegram kit; connected in Apiway, never in a chat).

## Without its keys

No `TELEGRAM_BOT_TOKEN` → the preview answers on the Apiway test bot; broadcasts say "Connect your own bot first".
