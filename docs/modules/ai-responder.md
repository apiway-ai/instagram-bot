# AI assistant (for the Telegram and Instagram bots)

CORE — never edit `lib/ai-responder/*`, its components or pages; Apiway updates them. The CONFIG is
`bot/assistant.ts` (name, tone, answer mode, handoff, special instructions, daily limit) and
`bot/knowledge.ts` (the starting facts from the brand and the brief), both filled by Apiway before you
start. The owner changes the assistant on `/assistant` (saved over the file's values) and the facts on
`/knowledge`.

## How an answer is made (`respond.ts`)
1. The chat is not paused (the owner answering) and today's answers are under `dailyLimit` — else the
   bot runs the classic scenario.
2. Facts (`knowledge`, active) + `extraFacts` from `bot/hooks.ts` → the layered prompt (`prompt.ts`):
   who you are · voice · goal (≤1 call to action) · facts with ids · conduct (copied from Apiway's own
   assistant by `scripts/code-apps/sync-bot-conduct.mjs` → `conduct.generated.ts`) · boundaries (no
   price, discount, deadline or number outside the facts) · handoff · safety · the owner's special
   instructions (a separate layer that never overrides the rules) · JSON output.
3. `apiway.ai.text` — Apiway's AI, billed to the owner's credits. No provider key in the app. The AI has
   no tools: it replies, hands off, or suggests one of the scenario's requests.
4. `check.ts` — valid JSON, existing fact ids, every number of the reply present in the cited facts (or
   the client's own message), the facts allowed to be answered by itself. Anything else → a DRAFT for the
   owner ([Send] [Edit] [I'll answer]); the client gets "I will answer shortly".
   Since 2026-11-26: a range "3-5" / "3–5" is two numbers, not one; one field off the agreed shape no
   longer drops the reply (it is cleaned); an unusable answer is written to the log; the "I will check"
   line is not repeated twice in a row.
5. Orders: the prompt tells the AI to start the request form instead of asking for a name or a phone in
   words. If it asks anyway (`asksForContacts`, bot-core `contacts.ts`), or its reply is held as a draft,
   the bot still starts the order form, so a request is never lost behind "I will check".

## Modes
`auto` — "by itself, only from your data" (default). `review` — "shows me first": every answer is a
draft, except topics the owner let go after "18 of 20 sent unchanged" (`autoTopics`). 👎 on an answer
turns its topic back to drafts. The owner's own answer to a question the facts did not cover becomes a
proposed fact ("The bot learned something new").

## Pages
`/knowledge` (FIRST: counters, topics, source, "AI answers by itself", New, learned, add, price list,
refresh from the site, "Test the bot" with the used facts lit up), `/answers` (drafts, handoffs, the
feed with 👍/👎, autonomy offers), `/assistant` (how it behaves).

## Tables (`db/migrations/160_ai_responder.sql`)
`knowledge` (replaces `bot_facts`, copied), `knowledge_files`, `conversations`, `ai_answers`, `handoffs`.

## Needs
SDK `ai.text`, `notify`. Delivery to the client comes from `lib/bot-core/deliver.ts` (bot-core).
