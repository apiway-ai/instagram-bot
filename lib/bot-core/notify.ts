/**
 * Telling the owner: a new request, a draft to approve, a client asking for a person. With the owner's
 * Telegram linked to the bot (Bot page → "Get notifications here") it comes from the bot itself with
 * buttons, and a REPLY to it goes to the client. Without it — a plain message from Apiway
 * (`apiway.notify`) with a link to the page.
 */
import { apiway } from "@/apiway-kit/sdk";
import { scenario } from "@/bot/scenario";
import { publishedUrl } from "@/lib/app-url";

import type { InlineButton } from "./engine";
import type { Channel } from "./hook-types";
import { linkOwnerMessage, ownerChat } from "./store";
import { hasToken, inlineMarkup, tgRaw } from "./telegram";
import { t } from "./t";

export type OwnerNote = {
  kind: "request" | "draft" | "handoff";
  refId: number;
  channel: Channel;
  chat: string;
  title: string;
  text: string;
  buttons?: InlineButton[][];
  /** Telegram photo ids of the request, sent right after the note. */
  photos?: string[];
  /** The page of the app the plain notification links to. */
  path: string;
};

export function requestButtons(id: number, status: string): InlineButton[][] {
  const mark = (s: string, label: string) => (status === s ? `• ${label}` : label);
  return [[
    { text: mark("new", t("🆕 New")), data: `rs:${id}:new` },
    { text: mark("in_progress", t("🟡 In progress")), data: `rs:${id}:in_progress` },
    { text: mark("done", t("✅ Done")), data: `rs:${id}:done` },
  ]];
}

export function draftButtons(id: number): InlineButton[][] {
  return [[{ text: t("✅ Send"), data: `ad:${id}:send` }], [{ text: t("✏️ Edit"), data: `ad:${id}:edit` }, { text: t("🙋 I'll answer"), data: `ad:${id}:self` }]];
}

/** Sends the note; returns true when it reached the owner one way or the other. */
export async function notifyOwner(n: OwnerNote): Promise<boolean> {
  const owner = await ownerChat();
  if (owner && hasToken()) {
    const hint = scenario.replyFromNotification ? `\n\n${t("↩️ Reply to this message — the client gets your answer.")}` : "";
    const r = await tgRaw<{ message_id: number }>("sendMessage", {
      chat_id: owner.chat,
      text: `${n.title}\n\n${n.text}${hint}`.slice(0, 4096),
      link_preview_options: { is_disabled: true },
      ...(n.buttons?.length ? { reply_markup: inlineMarkup(n.buttons) } : {}),
    });
    if (r.ok) {
      await linkOwnerMessage(r.result.message_id, n.kind, n.refId, n.channel, n.chat);
      for (const photo of n.photos ?? []) {
        const p = await tgRaw<{ message_id: number }>("sendPhoto", { chat_id: owner.chat, photo, reply_parameters: { message_id: r.result.message_id } });
        if (p.ok) await linkOwnerMessage(p.result.message_id, n.kind, n.refId, n.channel, n.chat);
      }
      return true;
    }
    console.error("[bot] could not notify the owner in the bot:", r.description);
  }
  if (!(await apiway.available("notify").catch(() => false))) return false;
  const base = publishedUrl();
  const r = await apiway.notify({ title: n.title, text: n.text.slice(0, 3000), ...(base ? { url: `${base}${n.path}` } : {}) }).catch(() => ({ delivered: false }));
  return r.delivered;
}

/** The status buttons of a request note, after a press (Telegram only). */
export async function refreshRequestNote(chat: string, messageId: number, id: number, status: string): Promise<void> {
  await tgRaw("editMessageReplyMarkup", { chat_id: chat, message_id: messageId, reply_markup: inlineMarkup(requestButtons(id, status)) });
}

export async function replaceNoteButtons(chat: string, messageId: number, label: string): Promise<void> {
  await tgRaw("editMessageReplyMarkup", { chat_id: chat, message_id: messageId, reply_markup: inlineMarkup([[{ text: label, data: "noop" }]]) });
}
