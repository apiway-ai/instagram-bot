/**
 * Broadcasts — Telegram only (Instagram forbids them). A broadcast is a row, its recipients are rows,
 * and the worker (published app only) sends them at ~25/s, honours 429 `retry_after`, marks 403 as
 * "blocked the bot", and picks up where it stopped after a restart. Each message carries an
 * "Unsubscribe" button; /stop does the same.
 */
import { createHash } from "node:crypto";

import { scenario } from "@/bot/scenario";

import { sendBatch, type Outcome, type Recipient, type SendAnswer } from "./queue";
import { row, rows } from "./rows";
import { ownerChat, setSubscriberStatus, subscriberWhere, type SubscriberFilter } from "./store";
import { inlineMarkup, tgRaw } from "./telegram";
import { words } from "./engine";

export type Broadcast = {
  id: number;
  text: string;
  photo_mime: string;
  photo_file_id: string;
  has_photo: boolean;
  button_text: string;
  button_url: string;
  audience: SubscriberFilter;
  status: "sending" | "done" | "cancelled";
  total: number;
  created_at: string;
  finished_at: string | null;
  is_example: boolean;
};

export type BroadcastStats = { pending: number; delivered: number; blocked: number; failed: number; unsubscribed: number };

export type BroadcastInput = { text: string; buttonText: string; buttonUrl: string; audience: SubscriberFilter; photo: { bytes: Buffer; mime: string } | null };

/** The audience of a broadcast: active Telegram subscribers matching the filter, examples never. */
export function audienceFilter(f: SubscriberFilter): SubscriberFilter {
  return { ...f, channel: "telegram", status: "active", q: undefined };
}

export function validate(b: BroadcastInput): string | null {
  const text = b.text.trim();
  if (!text) return "Write the text of the broadcast.";
  if (text.length > (b.photo ? 1024 : 4096)) return b.photo ? "With a photo the text fits 1024 characters." : "The text fits 4096 characters.";
  if (!!b.buttonText.trim() !== !!b.buttonUrl.trim()) return "A button needs both its text and its link.";
  if (b.buttonUrl.trim() && !/^https:\/\/\S+$/.test(b.buttonUrl.trim())) return "The button's link must start with https://";
  if (b.photo && b.photo.bytes.length > 900 * 1024) return "The photo is over 900 KB — make it smaller.";
  return null;
}

function keyOf(b: BroadcastInput): string {
  return createHash("sha256")
    .update(JSON.stringify([b.text.trim(), b.buttonText.trim(), b.buttonUrl.trim(), audienceFilter(b.audience), b.photo ? createHash("sha256").update(b.photo.bytes).digest("hex") : ""]))
    .digest("hex");
}

/**
 * Queues a broadcast for its audience. The same broadcast within 10 minutes (a double click, two tabs)
 * is not queued twice — the first one's id comes back.
 */
export async function createBroadcast(b: BroadcastInput, by: string): Promise<{ id: number; total: number; duplicate: boolean }> {
  const key = keyOf(b);
  const dup = await row<{ id: number; total: number }>("select id, total from bot_broadcasts where dedupe_key = $1 and created_at > now() - interval '10 minutes' and status <> 'cancelled'", [key]);
  if (dup) return { ...dup, duplicate: true };
  const created = await row<{ id: number }>(
    `insert into bot_broadcasts (text, photo, photo_mime, button_text, button_url, audience, dedupe_key, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [b.text.trim(), b.photo?.bytes ?? null, b.photo?.mime ?? "", b.buttonText.trim(), b.buttonUrl.trim(), JSON.stringify(audienceFilter(b.audience)), key, by],
  );
  const id = created!.id;
  const w = subscriberWhere({ ...audienceFilter(b.audience) });
  await rows(`insert into bot_broadcast_recipients (broadcast_id, chat) select ${id}, s.chat from bot_subscribers s ${w.sql} ${w.sql ? "and" : "where"} not s.is_example on conflict do nothing`, w.params);
  const total = (await row<{ n: number }>("select count(*)::int as n from bot_broadcast_recipients where broadcast_id = $1", [id]))?.n ?? 0;
  await rows("update bot_broadcasts set total = $2, status = case when $2::int = 0 then 'done' else 'sending' end where id = $1", [id, total]);
  return { id, total, duplicate: false };
}

export async function listBroadcasts(): Promise<(Broadcast & BroadcastStats)[]> {
  return rows(
    `select b.id, b.text, b.photo_mime, b.photo_file_id, b.photo is not null as has_photo, b.button_text, b.button_url, b.audience, b.status, b.total, b.created_at, b.finished_at, b.is_example,
       (select count(*)::int from bot_broadcast_recipients r where r.broadcast_id = b.id and r.status in ('pending', 'sending')) as pending,
       (select count(*)::int from bot_broadcast_recipients r where r.broadcast_id = b.id and r.status = 'delivered') as delivered,
       (select count(*)::int from bot_broadcast_recipients r where r.broadcast_id = b.id and r.status = 'blocked') as blocked,
       (select count(*)::int from bot_broadcast_recipients r where r.broadcast_id = b.id and r.status = 'failed') as failed,
       (select count(*)::int from bot_subscribers s where s.unsubscribed_broadcast = b.id) as unsubscribed
     from bot_broadcasts b order by b.id desc limit 100`,
  );
}

export async function cancelBroadcast(id: number): Promise<void> {
  await rows("update bot_broadcasts set status = 'cancelled', finished_at = now() where id = $1 and status = 'sending'", [id]);
}

// Sending -----------------------------------------------------------------------------------------------------------

type Content = { id: number; text: string; photo: Buffer | null; photo_mime: string; photo_file_id: string; button_text: string; button_url: string };

function markup(c: Pick<Content, "id" | "button_text" | "button_url">) {
  return inlineMarkup([...(c.button_text ? [[{ text: c.button_text, url: c.button_url }]] : []), [{ text: words(scenario.language).unsubscribe, data: `unsub:${c.id}` }]]);
}

/** One message of a broadcast to one chat. The first photo upload gives Telegram's id for the rest. */
export async function sendOne(c: Content, chat: string): Promise<SendAnswer> {
  const reply_markup = markup(c);
  let r;
  if (c.photo_file_id) r = await tgRaw("sendPhoto", { chat_id: chat, photo: c.photo_file_id, caption: c.text, reply_markup });
  else if (c.photo) {
    const form = new FormData();
    form.set("chat_id", chat);
    form.set("caption", c.text);
    form.set("reply_markup", JSON.stringify(reply_markup));
    form.set("photo", new Blob([new Uint8Array(c.photo)], { type: c.photo_mime || "image/jpeg" }), "photo");
    r = await tgRaw<{ photo?: { file_id: string }[] }>("sendPhoto", form);
    const fileId = r.ok ? r.result.photo?.at(-1)?.file_id : undefined;
    if (fileId) {
      c.photo_file_id = fileId;
      await rows("update bot_broadcasts set photo_file_id = $2 where id = $1", [c.id, fileId]);
    }
  } else r = await tgRaw("sendMessage", { chat_id: chat, text: c.text, reply_markup, link_preview_options: { is_disabled: true } });
  return r.ok ? { ok: true } : { ok: false, status: r.status, retryAfter: r.retryAfter, description: r.description };
}

/** "Send to myself": the same message to the owner's chat, now, outside the queue. */
export async function sendToSelf(b: BroadcastInput): Promise<string | null> {
  const owner = await ownerChat();
  if (!owner) return "Link your Telegram on the Bot page first — then “Send to myself” works.";
  const r = await sendOne({ id: 0, text: b.text.trim(), photo: b.photo?.bytes ?? null, photo_mime: b.photo?.mime ?? "", photo_file_id: "", button_text: b.buttonText.trim(), button_url: b.buttonUrl.trim() }, owner.chat);
  return r.ok ? null : r.description ?? "Telegram did not take it.";
}

async function record(r: Recipient & { broadcast_id?: number }, o: Outcome): Promise<void> {
  if (o.status === "pending") {
    await rows("update bot_broadcast_recipients set status = 'pending', attempts = $2, next_at = now() + make_interval(secs => $3::int), error = $4 where id = $1", [r.id, r.attempts, Math.ceil(o.retryInMs / 1000), o.error]);
    return;
  }
  await rows("update bot_broadcast_recipients set status = $2, error = $3, sent_at = now() where id = $1", [r.id, o.status, o.status === "failed" ? o.error : ""]);
  if (o.status === "blocked") await setSubscriberStatus("telegram", r.chat, "blocked");
}

const g = globalThis as unknown as { __broadcastWorker?: boolean };

/** Started once in the published app (instrumentation.ts). Resumes what a restart interrupted. */
export function startBroadcastWorker(): void {
  if (g.__broadcastWorker || !process.env.TELEGRAM_BOT_TOKEN?.trim()) return;
  g.__broadcastWorker = true;
  void (async () => {
    // ponytail: a crash mid-batch re-sends at most that batch (≤25) once; a per-message send log if that matters.
    await rows("update bot_broadcast_recipients set status = 'pending' where status = 'sending'").catch(() => undefined);
    const cache = new Map<number, Content>();
    for (;;) {
      let pauseMs = 2000;
      try {
        const batch = await rows<Recipient & { broadcast_id: number }>(
          `update bot_broadcast_recipients set status = 'sending', attempts = attempts + 1
           where id in (select r.id from bot_broadcast_recipients r join bot_broadcasts b on b.id = r.broadcast_id
                        where r.status = 'pending' and r.next_at <= now() and b.status = 'sending'
                        order by r.id limit 25 for update of r skip locked)
           returning id, chat, attempts, broadcast_id`,
        );
        if (batch.length) {
          for (const id of new Set(batch.map((b) => b.broadcast_id))) {
            if (!cache.has(id)) {
              const c = await row<Content>("select id, text, photo, photo_mime, photo_file_id, button_text, button_url from bot_broadcasts where id = $1", [id]);
              if (c) cache.set(id, { ...c, photo: c.photo ? Buffer.from(c.photo) : null });
            }
          }
          const r = await sendBatch(batch, (x) => sendOne(cache.get(x.broadcast_id)!, x.chat), record);
          pauseMs = r.pauseMs;
        } else {
          await rows(
            "update bot_broadcasts b set status = 'done', finished_at = now() where status = 'sending' and not exists (select 1 from bot_broadcast_recipients r where r.broadcast_id = b.id and r.status in ('pending', 'sending'))",
          );
        }
      } catch (e) {
        console.error("[bot] broadcast worker:", e);
        pauseMs = 10_000;
      }
      await new Promise((res) => setTimeout(res, pauseMs));
    }
  })();
}
