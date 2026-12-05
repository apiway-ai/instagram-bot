/**
 * The bot's runtime: an update from any channel → the subscriber, the owner's own actions, the
 * scenario engine, the assistant — and what they decided gets sent, saved and told to the owner.
 * Channels only parse their updates into `Incoming` (Telegram below; Instagram in the kit's webhook).
 */
import { createHash } from "node:crypto";

import { apiway } from "@/apiway-kit/sdk";
import { hooks } from "@/bot/hooks";
import { scenario } from "@/bot/scenario";
import { respond } from "@/lib/ai-responder/respond";
import { closeHandoff, decide, getAnswer, openHandoff, pause, proposeFact, touchConversation } from "@/lib/ai-responder/store";

import { deliver, sendAsOwner } from "./deliver";
import { mainMenu, run, startRequestFlow, valueText, words, type Effect, type Input, type Result } from "./engine";
import type { Channel, IncomingMessage } from "./hook-types";
import { draftButtons, notifyOwner, refreshRequestNote, replaceNoteButtons, requestButtons } from "./notify";
import { getRequest, history, logMessage, ownerChat, ownerLink, saveFlow, saveRequest, setRequestStatus, setSetting, setSubscriberStatus, touchSubscriber, type Subscriber } from "./store";
import { t } from "./t";
import { asksForContacts, wantsToOrder } from "./contacts";

import { onTestBot, tgRaw } from "./telegram";

export type Incoming = {
  channel: Channel;
  chat: string;
  input: Input;
  from: { name: string; username: string; language: string };
  /** t.me/<bot>?start=<label> — the ad label, or owner_<code>. */
  startParam?: string;
  /** Telegram: the id of the message this one replies to (the owner answering a notification). */
  replyTo?: number;
  /** Telegram: the pressed button's message (to change its buttons after the press). */
  messageId?: number;
};

/** What to show on a pressed button (Telegram answerCallbackQuery). */
export type Ack = { text?: string; alert?: boolean };

/** The code in the owner's link — derived from the app's key, so nobody guesses it. */
export function ownerCode(): string {
  const key = process.env.APIWAY_APP_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "";
  return key ? createHash("sha256").update("bot-owner:" + key).digest("hex").slice(0, 20) : "";
}

function describeInput(i: Input): string {
  if (i.contact) return `📱 ${i.contact}`;
  if (i.photo) return `📷 ${i.text ?? ""}`.trim();
  if (i.data?.startsWith("b:")) return `🔘 ${scenario.buttons.find((b) => b.id === i.data!.slice(2))?.label ?? i.data}`;
  if (i.data) return i.text || `🔘 ${i.data}`;
  return i.text ?? "";
}

export async function handleIncoming(inc: Incoming): Promise<Ack> {
  if (inc.channel === "telegram") {
    const owner = await ownerAction(inc);
    if (owner) return owner;
  }
  const label = inc.startParam && /^[\w-]{1,64}$/.test(inc.startParam) ? inc.startParam : "";
  const sub = await touchSubscriber({ channel: inc.channel, chat: inc.chat, ...inc.from, source: label, inbound: true });
  await logMessage({ channel: inc.channel, chat: inc.chat, direction: "in", text: describeInput(inc.input), fromName: inc.from.name || inc.from.username });
  await touchConversation(inc.channel, inc.chat);
  const msg: IncomingMessage = { channel: inc.channel, chat: inc.chat, text: inc.input.text ?? "", name: sub.name, username: sub.username };

  if (!sub.flow && inc.input.text && !inc.input.text.startsWith("/") && hooks.onMessage) {
    const own = await hooks.onMessage(msg);
    if (own) {
      await deliver(inc.channel, inc.chat, { text: own, keyboard: "main" });
      return {};
    }
  }
  // A client who plainly says they want to order gets the order form at once, without the AI: the AI sometimes
  // handed such a client to a person or promised «I'll start a request» without starting it (2026-11-27).
  if (!sub.flow && !inc.input.data && inc.input.text && scenario.requests.length === 1 && wantsToOrder(inc.input.text)) {
    const flow = startRequestFlow(scenario, scenario.requests[0].id);
    if (flow) {
      await apply(sub, flow, msg);
      return {};
    }
  }
  const r = await run(scenario, sub.flow, inc.input);
  await apply(sub, r, msg);
  return {};
}

async function apply(sub: Subscriber, r: Result, msg: IncomingMessage): Promise<void> {
  if (JSON.stringify(r.flow) !== JSON.stringify(sub.flow ?? null)) await saveFlow(sub.id, r.flow);
  for (const out of r.out) await deliver(sub.channel, sub.chat, out);
  for (const e of r.effects) await effect(sub, e, msg).catch((err) => apiway.reportError(err, { path: `/bot/${e.type}` }));
}

async function effect(sub: Subscriber, e: Effect, msg: IncomingMessage): Promise<void> {
  const w = words(scenario.language);
  switch (e.type) {
    case "request": {
      const saved = await saveRequest({ channel: sub.channel, chat: sub.chat, kind: e.request.id, title: e.request.title, steps: e.request.steps, values: e.values, subscriber: sub });
      if (scenario.notify !== "page") {
        const who = [saved.name, sub.username ? `@${sub.username}` : "", sub.channel === "telegram" ? "Telegram" : "Instagram", saved.source ? t("from “{label}”", { label: saved.source }) : ""].filter(Boolean).join(" · ");
        await notifyOwner({
          kind: "request",
          refId: saved.id,
          channel: sub.channel,
          chat: sub.chat,
          title: t("📝 New request #{n} — {title}", { n: saved.id, title: saved.title }),
          text: [...e.request.steps.filter((s) => e.values[s.id] !== undefined).map((s) => `${s.name}: ${valueText(e.values[s.id], w)}`), "", who].join("\n"),
          buttons: requestButtons(saved.id, "new"),
          photos: sub.channel === "telegram" ? Object.values(e.values).flatMap((v) => (typeof v === "object" && "photo" in v ? [v.photo] : [])) : [],
          path: "/requests",
        });
      }
      await hooks.onRequest?.(saved);
      return;
    }
    case "ai":
      return aiAnswer(sub, e.text, msg);
    case "handoff": {
      const id = await openHandoff({ channel: sub.channel, chat: sub.chat, reason: "button", question: e.text });
      await notifyOwner({ kind: "handoff", refId: id, channel: sub.channel, chat: sub.chat, title: t("🙋 {name} asks for a person", { name: sub.name || t("A client") }), text: e.text, buttons: [[{ text: t("✅ Closed"), data: `ho:${id}:close` }]], path: "/answers" });
      return;
    }
    case "custom": {
      const fn = hooks.customButtons?.[e.button];
      await deliver(sub.channel, sub.chat, fn ? { text: await fn(msg), keyboard: "main" } : mainMenu(scenario, scenario.fallback));
      return;
    }
    case "email_code":
      await apiway.email.send({ to: e.email, subject: t("Confirmation code {code}", { code: e.code }), text: t("Your confirmation code: {code}", { code: e.code }) });
      return;
    case "unsubscribe":
      return setSubscriberStatus(sub.channel, sub.chat, "unsubscribed", e.broadcast);
    case "resubscribe":
      return setSubscriberStatus(sub.channel, sub.chat, "active");
  }
}

async function aiAnswer(sub: Subscriber, text: string, msg: IncomingMessage): Promise<void> {
  const w = words(scenario.language);
  const past = (await history(sub.channel, sub.chat, 12)).slice(0, -1).map((m) => ({ from: m.direction === "in" ? ("client" as const) : ("bot" as const), text: m.text }));
  const extra = await Promise.resolve(hooks.extraFacts?.(msg) ?? []).catch(() => []);
  const r = await respond({
    channel: sub.channel,
    chat: sub.chat,
    text,
    clientName: sub.name,
    language: scenario.language,
    history: past,
    requests: scenario.requests.map((q) => ({ id: q.id, title: q.title })),
    buttons: scenario.buttons.map((b) => ({ id: b.id, label: b.label })),
    extraFacts: extra,
  });
  if (r.kind === "reply") {
    const inline = r.buttons.map((id) => [{ text: scenario.buttons.find((b) => b.id === id)!.label, data: `b:${id}` }]);
    await deliver(sub.channel, sub.chat, inline.length ? { text: r.text, inline } : { text: r.text, keyboard: "main" });
    // The model asked for contacts in words instead of starting the form: start the only request form anyway, or the
    // name and phone the client sends next are lost as chat lines (2026-11-26, a live Instagram bot).
    const requestId = r.request || (scenario.requests.length === 1 && asksForContacts(r.text) ? scenario.requests[0].id : null);
    const flow = requestId ? startRequestFlow(scenario, requestId) : null;
    if (flow) await apply(sub, flow, msg);
    return;
  }
  if (r.kind === "handoff") {
    await deliver(sub.channel, sub.chat, { text: r.text || scenario.handoffText, keyboard: "main" });
    await notifyOwner({ kind: "handoff", refId: r.handoffId, channel: sub.channel, chat: sub.chat, title: t("🙋 {name} needs a person", { name: sub.name || t("A client") }), text: text, buttons: [[{ text: t("✅ Closed"), data: `ho:${r.handoffId}:close` }]], path: "/answers" });
    return;
  }
  if (r.kind === "draft") {
    // Two questions in a row both wait for the owner: one "I will check" is enough, the second reads like a stuck bot.
    if (past.filter((m) => m.from === "bot").at(-1)?.text !== w.holding) await deliver(sub.channel, sub.chat, { text: w.holding });
    const closes = sub.channel === "instagram" ? `\n\n${t("⏳ Instagram lets you answer until {time} — 24 hours after the client's message.", { time: new Date(Date.now() + 24 * 3600_000).toISOString().slice(11, 16) + " UTC" })}` : "";
    await notifyOwner({
      kind: "draft",
      refId: r.answerId,
      channel: sub.channel,
      chat: sub.chat,
      title: t("🤖 The assistant wants to answer {name}", { name: sub.name || t("a client") }),
      text: `${t("Client")}: ${text}\n\n${t("Draft")}: ${r.text || "—"}\n${t("Why it waits for you")}: ${t(REASONS[r.reason] ?? r.reason)}${r.detail ? ` (${r.detail})` : ""}${closes}`,
      buttons: r.text ? draftButtons(r.answerId) : [[{ text: t("🙋 I'll answer"), data: `ad:${r.answerId}:self` }]],
      path: "/answers",
    });
    // The client wants to order while the answer waits for the owner: the order form starts anyway, so the request
    // is not lost behind «I will check». Only a request id the scenario has, or the only form when the draft asks
    // for contacts in words.
    const wanted = r.verdictReply?.request && scenario.requests.some((q) => q.id === r.verdictReply!.request) ? r.verdictReply.request : null;
    const requestId = wanted || (scenario.requests.length === 1 && asksForContacts(r.text) ? scenario.requests[0].id : null);
    const flow = requestId && !sub.flow ? startRequestFlow(scenario, requestId) : null;
    if (flow) await apply(sub, flow, msg);
    return;
  }
  // No AI now: the owner is answering (stay quiet), or over the limit / an error (the classic scenario).
  if (r.why !== "paused") await deliver(sub.channel, sub.chat, mainMenu(scenario, scenario.fallback));
}

export const REASONS: Record<string, string> = {
  review: "you asked to see answers first",
  numbers: "it has a number that is not in your data",
  not_allowed: "the topic is set to “you approve first”",
  unknown_fact: "it cites data that does not exist",
  bad_json: "the assistant could not answer properly",
  handoff: "the client needs a person",
};

// The owner in their own chat with the bot ---------------------------------------------------------------------------------

async function ownerAction(inc: Incoming): Promise<Ack | null> {
  const text = inc.input.text?.trim() ?? "";
  const code = ownerCode();
  const claimed = inc.startParam?.startsWith("owner_") ? inc.startParam.slice(6) : /^\/owner\s+(\S+)/.exec(text)?.[1];
  if (claimed && code && claimed === code) {
    await setSetting("bot_owner", { chat: inc.chat, name: inc.from.name });
    await deliver("telegram", inc.chat, { text: t("✅ Done — new requests and the assistant's drafts will come here. Reply to a notification to answer the client.") });
    return {};
  }
  let owner = await ownerChat();
  // On the Apiway test bot only the owner's own chats reach the preview: the first one gets the notifications.
  if (!owner && onTestBot()) {
    owner = { chat: inc.chat, name: inc.from.name };
    await setSetting("bot_owner", owner);
  }
  if (!owner || owner.chat !== inc.chat) return null;

  const data = inc.input.data ?? "";
  const m = /^(rs|ad|ho):(\d+):(\w+)$/.exec(data);
  if (m) return ownerButton(m[1], Number(m[2]), m[3], inc);
  if (data === "noop") return {};
  if (inc.replyTo && text) {
    const link = await ownerLink(inc.replyTo);
    if (link) return ownerReply(link, text, inc);
  }
  return null;
}

async function ownerButton(kind: string, id: number, action: string, inc: Incoming): Promise<Ack> {
  if (kind === "rs") {
    await setRequestStatus(id, action);
    if (inc.messageId) await refreshRequestNote(inc.chat, inc.messageId, id, action);
    return { text: t("Status changed") };
  }
  if (kind === "ho") {
    await closeHandoff(id);
    if (inc.messageId) await replaceNoteButtons(inc.chat, inc.messageId, t("✅ Closed"));
    return { text: t("Closed") };
  }
  if (action === "edit") return { text: t("Reply to this message with the right answer — the client gets it and the bot learns it."), alert: true };
  const a = await decide(id, action === "send" ? "approved" : "owner");
  if (!a) return { text: t("This draft is already decided.") };
  if (action === "send") {
    await deliver(a.channel as Channel, a.chat, { text: a.reply, keyboard: "main" });
    if (inc.messageId) await replaceNoteButtons(inc.chat, inc.messageId, t("✅ Sent"));
    return { text: t("Sent") };
  }
  await pause(a.channel, a.chat, 120);
  if (inc.messageId) await replaceNoteButtons(inc.chat, inc.messageId, t("🙋 Reply to this message to answer"));
  return { text: t("The assistant stays quiet in this chat for 2 hours.") };
}

async function ownerReply(link: { kind: string; ref_id: number | null; channel: Channel; chat: string }, text: string, inc: Incoming): Promise<Ack> {
  if (link.kind === "draft" && link.ref_id) {
    const a = await getAnswer(link.ref_id);
    if (a?.status === "draft") await decide(a.id, "edited", text);
    if (a) await proposeFact(a.question, text, a.topic);
  }
  if (link.kind === "handoff" && link.ref_id) {
    await closeHandoff(link.ref_id);
    const q = (await history(link.channel, link.chat, 20)).filter((m) => m.direction === "in").at(-1)?.text ?? "";
    await proposeFact(q, text, "");
  }
  try {
    await sendAsOwner(link.channel, link.chat, text);
  } catch (e) {
    const closed = /window_closed|not_a_conversation/.test(String(e));
    await deliver("telegram", inc.chat, { text: closed ? t("Instagram does not let you answer this client any more — more than 24 hours passed.") : t("Could not send: {error}", { error: String(e).slice(0, 200) }) });
    return {};
  }
  await pause(link.channel, link.chat, 30);
  if (link.kind === "request" && link.ref_id) {
    const req = await getRequest(link.ref_id);
    if (req?.status === "new") await setRequestStatus(req.id, "in_progress");
  }
  await deliver("telegram", inc.chat, { text: t("✅ Sent to the client.") });
  return {};
}

// Telegram updates ------------------------------------------------------------------------------------------------------

type TgUser = { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string };
type TgMessage = {
  message_id: number;
  chat: { id: number; type?: string };
  from?: TgUser;
  text?: string;
  caption?: string;
  contact?: { phone_number: string };
  photo?: { file_id: string }[];
  reply_to_message?: { message_id: number };
};
type TgUpdate = {
  message?: TgMessage;
  callback_query?: { id: string; from: TgUser; data?: string; message?: { message_id: number; chat: { id: number; type?: string } } };
  my_chat_member?: { chat: { id: number; type?: string }; new_chat_member?: { status?: string } };
};

const nameOf = (u?: TgUser) => [u?.first_name, u?.last_name].filter(Boolean).join(" ");

/** One update from Telegram (the webhook or long polling). */
export async function handleTelegramUpdate(raw: unknown): Promise<void> {
  const u = raw as TgUpdate;
  if (u.my_chat_member) {
    const st = u.my_chat_member.new_chat_member?.status;
    if (u.my_chat_member.chat.type === "private" && (st === "kicked" || st === "member")) await setSubscriberStatus("telegram", String(u.my_chat_member.chat.id), st === "kicked" ? "blocked" : "active");
    return;
  }
  const cb = u.callback_query;
  if (cb) {
    const chat = cb.message?.chat;
    if (!chat || chat.type !== "private") return void (await tgRaw("answerCallbackQuery", { callback_query_id: cb.id }));
    let ack: Ack = {};
    try {
      ack = await handleIncoming({ channel: "telegram", chat: String(chat.id), input: { data: cb.data ?? "" }, from: { name: nameOf(cb.from), username: cb.from.username ?? "", language: cb.from.language_code ?? "" }, messageId: cb.message?.message_id });
    } finally {
      await tgRaw("answerCallbackQuery", { callback_query_id: cb.id, ...(ack.text ? { text: ack.text.slice(0, 200), show_alert: !!ack.alert } : {}) });
    }
    return;
  }
  const m = u.message;
  // Private chats only: a bot added to a group would otherwise answer the whole room.
  if (!m || m.chat.type !== "private") return;
  const text = m.text ?? m.caption ?? "";
  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?/.exec(text);
  await handleIncoming({
    channel: "telegram",
    chat: String(m.chat.id),
    input: { text, contact: m.contact?.phone_number, photo: m.photo?.at(-1)?.file_id },
    from: { name: nameOf(m.from), username: m.from?.username ?? "", language: m.from?.language_code ?? "" },
    startParam: start?.[1],
    replyTo: m.reply_to_message?.message_id,
  });
}
