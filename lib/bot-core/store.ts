/** bot-core's tables: subscribers, messages, requests, ad links, the owner's chat. Server only. */
import { row as one, rows as query } from "./rows";

import type { FieldValue, Flow } from "./engine";
import type { Channel, RequestField, SavedRequest } from "./hook-types";

export type Subscriber = {
  id: number;
  channel: Channel;
  chat: string;
  name: string;
  username: string;
  phone: string;
  email: string;
  language: string;
  source: string;
  status: "active" | "unsubscribed" | "blocked";
  note: string;
  flow: Flow | null;
  first_seen_at: string;
  last_seen_at: string;
  last_in_at: string | null;
  is_example: boolean;
};

export type Message = { id: number; channel: Channel; chat: string; from_name: string; direction: "in" | "out"; text: string; by_owner: boolean; created_at: string; is_example: boolean };

export type RequestRow = SavedRequest & { status: "new" | "in_progress" | "done"; text: string; created_at: string; is_example: boolean; subscriber_id: number | null };

export const REQUEST_STATUSES = ["new", "in_progress", "done"] as const;

// Settings ---------------------------------------------------------------------------------------------------

export async function getSetting<T>(key: string): Promise<T | null> {
  return (await one<{ value: T }>("select value from app_settings where key = $1", [key]))?.value ?? null;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await query(
    "insert into app_settings (key, value, updated_at) values ($1, $2, now()) on conflict (key) do update set value = excluded.value, updated_at = now()",
    [key, JSON.stringify(value)],
  );
}

/** The owner's own chat with the bot (Telegram): notifications with buttons go there. */
export async function ownerChat(): Promise<{ chat: string; name: string } | null> {
  return getSetting<{ chat: string; name: string }>("bot_owner");
}

// Subscribers ---------------------------------------------------------------------------------------------

/** Remembers who wrote. A new chat takes the ad label it came with; a blocked one is back to active. */
export async function touchSubscriber(p: { channel: Channel; chat: string; name: string; username: string; language: string; source?: string; inbound: boolean }): Promise<Subscriber> {
  const row = await one<Subscriber>(
    `insert into bot_subscribers (channel, chat, name, username, language, source, last_in_at)
     values ($1, $2, $3, $4, $5, $6, case when $7::boolean then now() end)
     on conflict (channel, chat) do update set
       name = case when excluded.name <> '' then excluded.name else bot_subscribers.name end,
       username = case when excluded.username <> '' then excluded.username else bot_subscribers.username end,
       language = case when excluded.language <> '' then excluded.language else bot_subscribers.language end,
       source = case when bot_subscribers.source = '' then excluded.source else bot_subscribers.source end,
       status = case when bot_subscribers.status = 'blocked' then 'active' else bot_subscribers.status end,
       last_seen_at = now(),
       last_in_at = case when $7::boolean then now() else bot_subscribers.last_in_at end
     returning *`,
    [p.channel, p.chat, p.name.slice(0, 120), p.username.slice(0, 64), p.language.slice(0, 8), (p.source ?? "").slice(0, 64), p.inbound],
  );
  return row!;
}

export async function getSubscriber(channel: Channel, chat: string): Promise<Subscriber | null> {
  return one<Subscriber>("select * from bot_subscribers where channel = $1 and chat = $2", [channel, chat]);
}

export async function saveFlow(id: number, flow: Flow | null): Promise<void> {
  await query("update bot_subscribers set flow = $2 where id = $1", [id, flow ? JSON.stringify(flow) : null]);
}

export async function setSubscriberStatus(channel: Channel, chat: string, status: Subscriber["status"], broadcast: number | null = null): Promise<void> {
  await query("update bot_subscribers set status = $3::text, unsubscribed_broadcast = case when $3::text = 'unsubscribed' then $4::bigint else unsubscribed_broadcast end where channel = $1 and chat = $2", [
    channel,
    chat,
    status,
    broadcast,
  ]);
}

export type SubscriberFilter = { q?: string; status?: string; source?: string; withPhone?: boolean; withRequest?: boolean; activeDays?: number; channel?: Channel };

/** WHERE for a subscriber filter — the same filter drives the table, the CSV and a broadcast's audience. */
export function subscriberWhere(f: SubscriberFilter): { sql: string; params: unknown[] } {
  const params: unknown[] = [];
  const and: string[] = [];
  const p = (v: unknown) => (params.push(v), `$${params.length}`);
  if (f.channel) and.push(`s.channel = ${p(f.channel)}`);
  if (f.status) and.push(`s.status = ${p(f.status)}`);
  if (f.source) and.push(`s.source = ${p(f.source)}`);
  if (f.withPhone) and.push(`s.phone <> ''`);
  if (f.withRequest) and.push(`exists (select 1 from bot_requests r where r.channel = s.channel and r.chat = s.chat)`);
  if (f.activeDays) and.push(`s.last_in_at > now() - make_interval(days => ${p(Math.round(f.activeDays))}::int)`);
  if (f.q?.trim()) {
    const like = p(`%${f.q.trim().toLowerCase()}%`);
    and.push(`(lower(s.name) like ${like} or lower(s.username) like ${like} or s.phone like ${like} or lower(s.email) like ${like} or lower(s.note) like ${like})`);
  }
  return { sql: and.length ? `where ${and.join(" and ")}` : "", params };
}

export async function listSubscribers(f: SubscriberFilter, limit = 200): Promise<(Subscriber & { requests: number })[]> {
  const w = subscriberWhere(f);
  return query(
    `select s.*, (select count(*)::int from bot_requests r where r.channel = s.channel and r.chat = s.chat) as requests
     from bot_subscribers s ${w.sql} order by s.last_seen_at desc limit ${Math.min(limit, 5000)}`,
    w.params,
  );
}

export async function countSubscribers(f: SubscriberFilter): Promise<number> {
  const w = subscriberWhere(f);
  return (await one<{ n: number }>(`select count(*)::int as n from bot_subscribers s ${w.sql}`, w.params))?.n ?? 0;
}

export async function sourcesInUse(): Promise<string[]> {
  return (await query<{ source: string }>("select distinct source from bot_subscribers where source <> '' order by source")).map((r) => r.source);
}

// Messages ------------------------------------------------------------------------------------------------------

export async function logMessage(m: { channel: Channel; chat: string; direction: "in" | "out"; text: string; fromName?: string; byOwner?: boolean }): Promise<void> {
  if (!m.text) return;
  await query("insert into bot_messages (channel, chat, chat_id, from_name, direction, text, by_owner) values ($1, $2, $3, $4, $5, $6, $7)", [
    m.channel,
    m.chat,
    m.channel === "telegram" && /^-?\d+$/.test(m.chat) ? m.chat : null,
    (m.fromName ?? "").slice(0, 120),
    m.direction,
    m.text.slice(0, 8000),
    !!m.byOwner,
  ]);
}

export async function history(channel: Channel, chat: string, limit = 50): Promise<Message[]> {
  const rows = await query<Message>("select * from bot_messages where channel = $1 and chat = $2 order by id desc limit $3", [channel, chat, limit]);
  return rows.reverse();
}

// Requests ------------------------------------------------------------------------------------------------------

/** Saves a finished request with every step's value; the first phone and email go to the subscriber too. */
export async function saveRequest(p: {
  channel: Channel;
  chat: string;
  kind: string;
  title: string;
  steps: { id: string; name: string; type: string }[];
  values: Record<string, FieldValue>;
  subscriber: Subscriber;
}): Promise<SavedRequest> {
  const fields: Record<string, RequestField> = {};
  let phone = "";
  let email = "";
  let name = "";
  for (const st of p.steps) {
    const v = p.values[st.id];
    if (v === undefined) continue;
    const value = typeof v === "string" ? v : "e164" in v ? v.e164 : v.photo;
    const display = typeof v === "string" ? v : "e164" in v ? v.display : "📷";
    fields[st.id] = { name: st.name, type: st.type, value, display };
    if (st.type === "phone" && !phone) phone = value;
    if (st.type === "email" && !email) email = value;
    if (st.type === "text" && !name && /name|имя/i.test(st.id + st.name)) name = value;
  }
  name ||= p.subscriber.name;
  const text = Object.values(fields)
    .filter((f) => f.type === "text" || f.type === "choice")
    .map((f) => f.display)
    .join(" · ")
    .slice(0, 2000);
  const row = await one<{ id: number }>(
    `insert into bot_requests (channel, chat, chat_id, kind, title, name, phone, email, text, fields, source)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
    [p.channel, p.chat, p.channel === "telegram" && /^-?\d+$/.test(p.chat) ? p.chat : null, p.kind, p.title, name, phone, email, text, JSON.stringify(fields), p.subscriber.source],
  );
  await query(
    "update bot_subscribers set phone = case when $3 <> '' then $3 else phone end, email = case when $4 <> '' then $4 else email end, name = case when name = '' then $5 else name end where channel = $1 and chat = $2",
    [p.channel, p.chat, phone, email, name],
  );
  return { id: row!.id, channel: p.channel, chat: p.chat, kind: p.kind, title: p.title, name, phone, email, source: p.subscriber.source, fields };
}

export async function listRequests(f: { status?: string; channel?: Channel; chat?: string } = {}, limit = 200): Promise<RequestRow[]> {
  const params: unknown[] = [];
  const and: string[] = [];
  if (f.status) and.push(`r.status = $${params.push(f.status)}`);
  if (f.channel) and.push(`r.channel = $${params.push(f.channel)}`);
  if (f.chat) and.push(`r.chat = $${params.push(f.chat)}`);
  return query<RequestRow>(
    `select r.*, s.id as subscriber_id from bot_requests r left join bot_subscribers s on s.channel = r.channel and s.chat = r.chat
     ${and.length ? "where " + and.join(" and ") : ""} order by r.id desc limit ${Math.min(limit, 5000)}`,
    params,
  );
}

export async function getRequest(id: number): Promise<RequestRow | null> {
  return one<RequestRow>("select r.*, null as subscriber_id from bot_requests r where r.id = $1", [id]);
}

export async function setRequestStatus(id: number, status: string): Promise<void> {
  if (!(REQUEST_STATUSES as readonly string[]).includes(status)) throw new Error("Unknown status");
  await query("update bot_requests set status = $2, updated_at = now() where id = $1", [id, status]);
}

// Owner notifications ---------------------------------------------------------------------------------------------

export async function linkOwnerMessage(ownerMessageId: number, kind: "request" | "draft" | "handoff" | "message", refId: number | null, channel: Channel, chat: string): Promise<void> {
  await query(
    "insert into bot_owner_links (owner_message_id, kind, ref_id, channel, chat) values ($1, $2, $3, $4, $5) on conflict (owner_message_id) do nothing",
    [ownerMessageId, kind, refId, channel, chat],
  );
}

export async function ownerLink(ownerMessageId: number): Promise<{ kind: string; ref_id: number | null; channel: Channel; chat: string } | null> {
  return one("select kind, ref_id, channel, chat from bot_owner_links where owner_message_id = $1", [ownerMessageId]);
}
