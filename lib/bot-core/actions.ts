"use server";

import { revalidatePath } from "next/cache";

import { isPreview } from "@/lib/slot";
import { requireOwner, requireViewer } from "@/lib/viewer";

import { cancelBroadcast, createBroadcast, sendToSelf, validate, audienceFilter, type BroadcastInput } from "./broadcasts";
import { sendAsOwner } from "./deliver";
import type { Channel } from "./hook-types";
import { row, rows } from "./rows";
import { countSubscribers, setRequestStatus, type SubscriberFilter } from "./store";
import { t } from "./t";

export async function changeRequestStatus(id: number, status: string): Promise<void> {
  await requireViewer();
  await setRequestStatus(Number(id), String(status));
  revalidatePath("/requests");
}

export async function saveSubscriberNote(id: number, note: string): Promise<void> {
  await requireViewer();
  await rows("update bot_subscribers set note = $2 where id = $1", [Number(id), String(note ?? "").slice(0, 2000)]);
  revalidatePath(`/subscribers/${id}`);
}

/** The card's "Write": a message from the owner to this client, through the bot. */
export async function writeToSubscriber(id: number, text: string): Promise<{ error?: string }> {
  await requireViewer();
  const s = await row<{ channel: Channel; chat: string; is_example: boolean }>("select channel, chat, is_example from bot_subscribers where id = $1", [Number(id)]);
  const body = String(text ?? "").trim().slice(0, 4000);
  if (!s || !body) return { error: t("Write the message first.") };
  if (s.is_example) return { error: t("This is an example client — write to a real one.") };
  try {
    await sendAsOwner(s.channel, s.chat, body);
  } catch (e) {
    const m = String(e);
    if (/window_closed|not_a_conversation/.test(m)) return { error: t("Instagram lets you answer only within 24 hours of the client's last message.") };
    if (/blocked|403/.test(m)) return { error: t("This client blocked the bot.") };
    return { error: t("Could not send: {error}", { error: m.slice(0, 160) }) };
  }
  revalidatePath(`/subscribers/${id}`);
  return {};
}

/** "Delete data": the client's messages, requests and card. */
export async function deleteSubscriberData(id: number): Promise<void> {
  await requireOwner();
  const s = await row<{ channel: string; chat: string }>("select channel, chat from bot_subscribers where id = $1", [Number(id)]);
  if (!s) return;
  for (const table of ["bot_messages", "bot_requests", "ai_answers", "handoffs", "conversations"]) {
    await rows(`delete from ${table} where channel = $1 and chat = $2`, [s.channel, s.chat]);
  }
  await rows("delete from bot_broadcast_recipients where chat = $1", [s.chat]);
  await rows("delete from bot_subscribers where id = $1", [Number(id)]);
  revalidatePath("/subscribers");
}

export async function addLink(label: string): Promise<{ error?: string }> {
  await requireViewer();
  const clean = String(label ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  if (!clean) return { error: t("Give the link a name in latin letters, like instagram_ads.") };
  await rows("insert into bot_links (label) values ($1) on conflict (label) do nothing", [clean]);
  revalidatePath("/subscribers/links");
  return {};
}

export async function deleteLink(id: number): Promise<void> {
  await requireViewer();
  await rows("delete from bot_links where id = $1", [Number(id)]);
  revalidatePath("/subscribers/links");
}

function filterFrom(form: FormData): SubscriberFilter {
  const days = Number(form.get("activeDays") || 0);
  return {
    source: String(form.get("source") || "") || undefined,
    withPhone: form.get("withPhone") === "1",
    withRequest: form.get("withRequest") === "1",
    activeDays: days > 0 ? Math.min(days, 3650) : undefined,
  };
}

async function inputFrom(form: FormData): Promise<BroadcastInput> {
  const file = form.get("photo");
  const photo = file && typeof file === "object" && "arrayBuffer" in file && file.size > 0 ? { bytes: Buffer.from(await file.arrayBuffer()), mime: file.type || "image/jpeg" } : null;
  return { text: String(form.get("text") ?? ""), buttonText: String(form.get("buttonText") ?? ""), buttonUrl: String(form.get("buttonUrl") ?? ""), audience: filterFrom(form), photo };
}

export async function countAudience(form: FormData): Promise<number> {
  await requireViewer();
  return countSubscribers({ ...audienceFilter(filterFrom(form)) });
}

export async function broadcastToSelf(form: FormData): Promise<{ error?: string }> {
  await requireOwner();
  const b = await inputFrom(form);
  const bad = validate(b);
  if (bad) return { error: t(bad) };
  const err = await sendToSelf(b);
  return err ? { error: t(err) } : {};
}

export async function startBroadcast(form: FormData): Promise<{ error?: string; total?: number; duplicate?: boolean }> {
  const who = await requireOwner();
  if (isPreview()) return { error: t("Broadcasts go out only from the published app. Press “Publish” in Apiway, then send from there.") };
  if (!process.env.TELEGRAM_BOT_TOKEN) return { error: t("Connect your own bot first — the Apiway test bot does not send broadcasts.") };
  const b = await inputFrom(form);
  const bad = validate(b);
  if (bad) return { error: t(bad) };
  const r = await createBroadcast(b, who?.email ?? "");
  revalidatePath("/subscribers/broadcasts");
  return { total: r.total, duplicate: r.duplicate };
}

export async function stopBroadcast(id: number): Promise<void> {
  await requireOwner();
  await cancelBroadcast(Number(id));
  revalidatePath("/subscribers/broadcasts");
}
