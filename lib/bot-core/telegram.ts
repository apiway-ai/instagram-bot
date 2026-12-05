/**
 * Telegram for the bot. One handler for every way Telegram can deliver an update:
 *  - on Apiway's server: a webhook at /webhooks/telegram (open path), checked with a secret token;
 *  - on a laptop (APIWAY_ENV=local, no public address): long polling;
 *  - in `npm run dev`: long polling only while no webhook is set — never takes the published bot's.
 * Both ask for `message`, `callback_query` (inline buttons) and `my_chat_member` (blocked / unblocked).
 * The token comes from the TELEGRAM_BOT_TOKEN secret (the person connects the bot in Apiway).
 *
 * No token yet? The PREVIEW runs on the shared Apiway test bot: Apiway forwards the messages of chats
 * the owner linked with "Test in Telegram", and every Bot API call goes through Apiway's relay
 * (APIWAY_TELEGRAM_RELAY, or `<APIWAY_API_URL>/api/code-apps/test-bot/relay`) with this app's key —
 * the test bot's token never reaches the app. Every Bot API call goes through `tg()`, so both work.
 */
import { createHash, timingSafeEqual } from "node:crypto";

import { scenario } from "@/bot/scenario";

import { menuRows, words, type InlineButton, type Out } from "./engine";

export const ALLOWED_UPDATES = ["message", "callback_query", "my_chat_member"];

const token = () => process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";

/** The relay base while the preview has no bot of its own; "" otherwise. */
function relay(): string {
  if (token() || process.env.APIWAY_SLOT !== "preview" || !process.env.APIWAY_APP_TOKEN) return "";
  const set = process.env.APIWAY_TELEGRAM_RELAY?.trim();
  if (set) return set.replace(/\/+$/, "");
  const api = process.env.APIWAY_API_URL?.replace(/\/+$/, "");
  return api ? `${api}/api/code-apps/test-bot/relay` : "";
}

/** True when the bot can answer: its own token, or the Apiway test bot in the preview. */
export function hasToken(): boolean {
  return token() !== "" || relay() !== "";
}

/** True while the preview answers through the Apiway test bot. */
export function onTestBot(): boolean {
  return relay() !== "";
}

/** Webhook secret derived from the token, so there is nothing extra to configure (Apiway's connect-bot derives it the same way). */
function webhookSecret(): string {
  return createHash("sha256").update("webhook:" + token()).digest("hex").slice(0, 48);
}

/** The X-Telegram-Bot-Api-Secret-Token header is ours. Never true without a token: the secret would be a public constant. */
export function isTelegramCall(header: string | null): boolean {
  if (!hasToken() || !header) return false;
  const got = Buffer.from(header);
  // On the test bot Apiway forwards the update and signs it with a secret derived from this app's key.
  const want = Buffer.from(
    relay() ? createHash("sha256").update(`apiway-channel:telegram:${process.env.APIWAY_APP_TOKEN}`).digest("hex").slice(0, 48) : webhookSecret(),
  );
  return got.length === want.length && timingSafeEqual(got, want);
}

export type TgAnswer<T> = { ok: true; result: T } | { ok: false; status: number; description: string; retryAfter?: number };

/** A Bot API call that never throws: the broadcast queue needs the status and `retry_after`. */
export async function tgRaw<T = unknown>(method: string, body: Record<string, unknown> | FormData = {}): Promise<TgAnswer<T>> {
  const via = relay();
  const form = body instanceof FormData;
  if (via && form) return { ok: false, status: 400, description: "Files are not sent through the Apiway test bot." };
  try {
    const res = await fetch(via ? `${via}/${method}` : `https://api.telegram.org/bot${token()}/${method}`, {
      method: "POST",
      headers: { ...(form ? {} : { "Content-Type": "application/json" }), ...(via ? { Authorization: `Bearer ${process.env.APIWAY_APP_TOKEN}` } : {}) },
      body: form ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(method === "getUpdates" ? 40_000 : 15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string; error_code?: number; parameters?: { retry_after?: number } };
    if (json.ok) return { ok: true, result: json.result as T };
    return { ok: false, status: json.error_code ?? res.status, description: json.description ?? String(res.status), retryAfter: json.parameters?.retry_after };
  } catch (e) {
    return { ok: false, status: 0, description: e instanceof Error ? e.message : "Telegram is not reachable" };
  }
}

export async function tg<T = unknown>(method: string, body: Record<string, unknown> | FormData = {}): Promise<T> {
  const r = await tgRaw<T>(method, body);
  if (!r.ok) throw new Error(`Telegram ${method}: ${r.description}`);
  return r.result;
}

// Rendering ------------------------------------------------------------------------------------------------------

export function inlineMarkup(rows: InlineButton[][]) {
  return { inline_keyboard: rows.map((r) => r.map((b) => (b.url ? { text: b.text, url: b.url } : { text: b.text, callback_data: (b.data ?? "").slice(0, 64) }))) };
}

/** An engine message → reply_markup: inline buttons, or one of the three keyboards. */
export function markupFor(out: Out): Record<string, unknown> | undefined {
  if (out.inline?.length) return inlineMarkup(out.inline);
  const w = words(scenario.language);
  const nav = [{ text: w.back }, { text: w.menu }];
  if (out.keyboard === "main") {
    return {
      keyboard: menuRows(scenario).map((r) => r.map((text) => ({ text }))),
      is_persistent: true,
      resize_keyboard: true,
      ...(scenario.placeholder ? { input_field_placeholder: scenario.placeholder } : {}),
    };
  }
  if (out.keyboard === "flow") return { keyboard: [nav], is_persistent: true, resize_keyboard: true };
  if (out.keyboard === "contact") return { keyboard: [[{ text: w.sharePhone, request_contact: true }], nav], is_persistent: true, resize_keyboard: true };
  return undefined;
}

/** Sends one engine message. Returns Telegram's message id. */
export async function sendOut(chat: string, out: Out): Promise<number | null> {
  const markup = markupFor(out);
  const r = await tgRaw<{ message_id: number }>("sendMessage", { chat_id: chat, text: out.text.slice(0, 4096), link_preview_options: { is_disabled: true }, ...(markup ? { reply_markup: markup } : {}) });
  if (!r.ok) throw new Error(`Telegram sendMessage: ${r.description}`);
  return r.result.message_id;
}

export async function botInfo(): Promise<{ username: string } | null> {
  if (!hasToken()) return null;
  const r = await tgRaw<{ username: string }>("getMe");
  return r.ok ? r.result : null;
}

// Menu, commands, description ------------------------------------------------------------------------------------

const BUILTIN: Record<string, { start: string; menu: string; stop: string }> = {
  en: { start: "Start", menu: "Main menu", stop: "Unsubscribe from newsletters" },
  ru: { start: "Начать", menu: "Главное меню", stop: "Отписаться от рассылки" },
};

/** The burger menu: /start, the scenario's buttons as commands, /menu, /stop — in Russian for ru clients, in English for the rest. */
export function commandsFor(lang: "en" | "ru") {
  const b = BUILTIN[lang];
  const clean = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, "").trim().slice(0, 256) || s;
  return [
    { command: "start", description: b.start },
    ...scenario.buttons.map((x) => ({ command: x.id, description: clean(x.label) })),
    { command: "menu", description: b.menu },
    ...(scenario.channel === "telegram" && scenario.broadcasts ? [{ command: "stop", description: b.stop }] : []),
  ].slice(0, 100);
}

/** Sets commands and the description once per scenario change (Telegram limits how often). Own bot only. */
async function setupProfile(): Promise<void> {
  if (!token()) return;
  const { getSetting, setSetting } = await import("./store");
  const want = createHash("sha256").update(JSON.stringify([commandsFor("en"), commandsFor("ru"), scenario.description ?? null, token().split(":")[0]])).digest("hex");
  if ((await getSetting<string>("bot_profile_hash")) === want) return;
  await tg("setMyCommands", { commands: commandsFor("en") });
  await tg("setMyCommands", { commands: commandsFor("ru"), language_code: "ru" });
  if (scenario.description) {
    await tg("setMyDescription", { description: scenario.description.full });
    await tg("setMyShortDescription", { short_description: scenario.description.short });
  }
  await tg("setChatMenuButton", { menu_button: { type: "commands" } });
  await setSetting("bot_profile_hash", want);
}

// Start ----------------------------------------------------------------------------------------------------------

const g = globalThis as unknown as { __botStarted?: boolean };

/** Called once on server start (instrumentation.ts), only where runsBackgroundWork(). */
export async function startBot(onUpdate: (u: unknown) => Promise<void>): Promise<void> {
  if (g.__botStarted || !token()) {
    if (!token()) console.log("[bot] TELEGRAM_BOT_TOKEN is not set — the bot is off");
    return;
  }
  g.__botStarted = true;
  await setupProfile().catch((e) => console.error("[bot] commands/description:", e));
  if (!process.env.APIWAY_SLOT) {
    // `npm run dev` on a laptop. The token is the published bot's: taking its webhook away would silence
    // it until the published app restarts. Poll only while no webhook is set, and stop if someone else polls.
    const hook = await tg<{ url: string }>("getWebhookInfo");
    if (hook.url) {
      console.log("[bot] the published app answers this bot — not polling here. To try the bot on this laptop, use a separate test bot's token.");
      return;
    }
    console.log("[bot] polling (npm run dev)");
    void poll(onUpdate, true);
    return;
  }
  if (process.env.APIWAY_ENV === "local" || !process.env.APP_URL?.startsWith("https://")) {
    await tg("deleteWebhook");
    console.log("[bot] polling (no public https address)");
    void poll(onUpdate);
    return;
  }
  await pointWebhook();
}

/**
 * Points the webhook at this copy. Telegram may answer «Too Many Requests» or nothing at all for minutes (a fresh
 * bot, owner 2026-11-24) — one failed try used to leave the bot deaf until the next restart, so it tries again:
 * after Telegram's retry_after, or 30 s, doubling up to 10 min.
 */
async function pointWebhook(delay = 30_000): Promise<void> {
  const url = `${process.env.APP_URL}/webhooks/telegram`;
  try {
    // The preview and the published app run with the same token: a preview restart must not take the
    // published bot's webhook. The preview takes it only while nobody else has one.
    if (process.env.APIWAY_SLOT === "preview") {
      const hook = await tg<{ url: string }>("getWebhookInfo");
      if (hook.url && hook.url !== url) {
        console.log("[bot] the published app answers this bot — the preview does not take its webhook.");
        return;
      }
    }
    await tg("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ALLOWED_UPDATES });
    console.log(`[bot] webhook set: ${url}`);
    void setupProfile().catch(() => null);
  } catch (e) {
    const wait = Math.max(delay, (Number(/retry after (\d+)/i.exec(String(e))?.[1]) || 0) * 1000);
    console.error(`[bot] could not set the webhook, trying again in ${Math.round(wait / 1000)} s:`, e instanceof Error ? e.message : e);
    setTimeout(() => void pointWebhook(Math.min(delay * 2, 600_000)), wait).unref?.();
  }
}

async function poll(onUpdate: (u: unknown) => Promise<void>, dev = false): Promise<void> {
  let offset = 0;
  for (;;) {
    const r = await tgRaw<{ update_id: number }[]>("getUpdates", { offset, timeout: 25, allowed_updates: ALLOWED_UPDATES });
    if (r.ok) {
      for (const u of r.result) {
        offset = u.update_id + 1;
        await onUpdate(u).catch((e) => console.error("[bot] update failed:", e));
      }
      continue;
    }
    // Telegram answers "Conflict" when a webhook was set or another copy polls: on a laptop, give way.
    if (dev && /conflict/i.test(r.description)) {
      console.log("[bot] another copy of the bot is running (the published app?) — stopped polling here.");
      return;
    }
    console.error("[bot] polling error:", r.description);
    await new Promise((res) => setTimeout(res, 5000));
  }
}
