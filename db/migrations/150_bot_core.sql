-- bot-core (module range 150–159). Only adds: the kit's own 010–012 tables are kept and extended.
-- One table per thing for every channel: `channel` is telegram | instagram, `chat` is the address a
-- reply goes to (Telegram chat id / Instagram id) as text.

create table if not exists bot_messages (
  id bigserial primary key,
  chat_id bigint,
  from_name text not null default '',
  direction text not null check (direction in ('in', 'out')),
  text text not null,
  created_at timestamptz not null default now()
);
alter table bot_messages alter column chat_id drop not null;
alter table bot_messages add column if not exists is_example boolean not null default false;
alter table bot_messages add column if not exists channel text not null default 'telegram';
alter table bot_messages add column if not exists chat text;
-- Written by the owner (the card's "Write", a reply to a notification) rather than by the bot.
alter table bot_messages add column if not exists by_owner boolean not null default false;
update bot_messages set chat = chat_id::text where chat is null and chat_id is not null;
create index if not exists bot_messages_chat_idx on bot_messages (channel, chat, id desc);

-- Subscribers: everyone who wrote to the bot — the mini-CRM.
create table if not exists bot_subscribers (
  id bigserial primary key,
  channel text not null default 'telegram',
  chat text not null,
  name text not null default '',
  username text not null default '',
  phone text not null default '',
  email text not null default '',
  language text not null default '',
  -- The label of the ad link they came from (t.me/<bot>?start=<label>).
  source text not null default '',
  -- active | unsubscribed (from broadcasts) | blocked (blocked the bot)
  status text not null default 'active',
  note text not null default '',
  -- Where they are in a request (lib/bot-core/engine.ts Flow); null = main menu.
  flow jsonb,
  unsubscribed_broadcast bigint,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_in_at timestamptz,
  is_example boolean not null default false,
  unique (channel, chat)
);
create index if not exists bot_subscribers_seen_idx on bot_subscribers (last_seen_at desc);

insert into bot_subscribers (channel, chat, name, first_seen_at, last_seen_at, last_in_at, is_example)
select 'telegram', chat_id::text, max(from_name), min(created_at), max(created_at), max(created_at), bool_and(is_example)
from bot_messages where chat_id is not null and direction = 'in'
group by chat_id
on conflict (channel, chat) do nothing;

-- Requests: the kit's table, now with the scenario's fields, a status and the owner's notification.
create table if not exists bot_requests (
  id bigserial primary key,
  chat_id bigint,
  name text not null default '',
  phone text not null default '',
  text text not null default '',
  is_example boolean not null default false,
  created_at timestamptz not null default now()
);
alter table bot_requests alter column chat_id drop not null;
alter table bot_requests add column if not exists channel text not null default 'telegram';
alter table bot_requests add column if not exists chat text;
alter table bot_requests add column if not exists email text not null default '';
alter table bot_requests add column if not exists kind text not null default '';
alter table bot_requests add column if not exists title text not null default '';
-- Step id → { name, type, value, display }.
alter table bot_requests add column if not exists fields jsonb not null default '{}';
-- new | in_progress | done
alter table bot_requests add column if not exists status text not null default 'new';
alter table bot_requests add column if not exists source text not null default '';
alter table bot_requests add column if not exists updated_at timestamptz not null default now();
update bot_requests set chat = chat_id::text where chat is null and chat_id is not null;
create index if not exists bot_requests_status_idx on bot_requests (status, id desc);

-- "Link for ads": a label → t.me/<bot>?start=<label>.
create table if not exists bot_links (
  id bigserial primary key,
  label text not null unique,
  created_at timestamptz not null default now(),
  is_example boolean not null default false
);

-- Broadcasts (Telegram only) and their queue. The queue lives in the table, so a restart resumes it.
create table if not exists bot_broadcasts (
  id bigserial primary key,
  text text not null,
  photo bytea,
  photo_mime text not null default '',
  -- After the first send Telegram gives the photo an id; the rest go with it.
  photo_file_id text not null default '',
  button_text text not null default '',
  button_url text not null default '',
  audience jsonb not null default '{}',
  -- sending | done | cancelled
  status text not null default 'sending',
  total integer not null default 0,
  dedupe_key text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  is_example boolean not null default false
);
create index if not exists bot_broadcasts_dedupe_idx on bot_broadcasts (dedupe_key, created_at desc);

create table if not exists bot_broadcast_recipients (
  id bigserial primary key,
  broadcast_id bigint not null,
  chat text not null,
  -- pending | sending | delivered | blocked | failed
  status text not null default 'pending',
  attempts integer not null default 0,
  next_at timestamptz not null default now(),
  error text not null default '',
  sent_at timestamptz,
  unique (broadcast_id, chat)
);
create index if not exists bot_broadcast_recipients_queue_idx on bot_broadcast_recipients (status, next_at);

-- Messages the bot sent to the OWNER (a request, a draft, a handoff): a reply to one reaches the client.
create table if not exists bot_owner_links (
  owner_message_id bigint primary key,
  kind text not null,
  ref_id bigint,
  channel text not null default 'telegram',
  chat text not null default '',
  created_at timestamptz not null default now()
);
