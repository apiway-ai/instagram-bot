/**
 * Sending to a client on any channel — the only place that knows how each channel draws the engine's
 * messages. Telegram: keyboards and inline buttons (telegram.ts). Instagram: through Apiway's gateway,
 * at most 3 buttons, no keyboards, only within 24 hours of the client's last message.
 */
import { apiway } from "@/apiway-kit/sdk";
import { scenario } from "@/bot/scenario";

import type { Out } from "./engine";
import type { Channel } from "./hook-types";
import { logMessage } from "./store";
import { sendOut } from "./telegram";

/** An engine message as Instagram can show it: ≤3 buttons, the rest as a numbered list. Pure. */
export function instagramMessage(out: Out, buttons = scenario.buttons): { text: string; buttons?: { title: string; url?: string; payload?: string }[] } {
  const flat = (out.inline ?? []).flat();
  if (flat.length > 3) {
    const list = flat.filter((b) => !b.url).map((b, i) => `${i + 1}. ${b.text}`);
    return { text: `${out.text}\n\n${list.join("\n")}` };
  }
  if (flat.length) return { text: out.text, buttons: flat.map((b) => (b.url ? { title: b.text.slice(0, 20), url: b.url } : { title: b.text.slice(0, 20), payload: b.data ?? "" })) };
  if (out.keyboard === "main") return { text: out.text, buttons: buttons.slice(0, 3).map((b) => ({ title: b.label.slice(0, 20), payload: `b:${b.id}` })) };
  return { text: out.text };
}

/** Sends and logs. Returns the channel's message id where there is one (Telegram). */
export async function deliver(channel: Channel, chat: string, out: Out, opts: { byOwner?: boolean } = {}): Promise<number | null> {
  let id: number | null = null;
  if (channel === "telegram") id = await sendOut(chat, out);
  else await apiway.instagram.send({ to: chat, ...instagramMessage(out) });
  await logMessage({ channel, chat, direction: "out", text: out.text, byOwner: opts.byOwner });
  return id;
}

/** The owner writes to a client (the card's "Write", an approved draft, a reply to a notification). */
export async function sendAsOwner(channel: Channel, chat: string, text: string): Promise<void> {
  await deliver(channel, chat, { text }, { byOwner: true });
}
