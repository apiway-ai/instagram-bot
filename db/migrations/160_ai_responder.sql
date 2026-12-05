-- ai-responder (module range 160–169): what the bot knows and what its AI answered. Only adds.

-- What the bot knows. Replaces the Telegram kit's bot_facts (copied below, the old table stays).
create table if not exists knowledge (
  id bigserial primary key,
  topic text not null default '',
  question text not null default '',
  answer text not null,
  -- brand | site | file | owner | brief | learned
  source text not null default 'owner',
  source_ref text not null default '',
  -- The assistant may answer from this fact by itself; off → answers that use it go to the owner first.
  ai_may_answer boolean not null default true,
  -- active | proposed ("The bot learned something new" — waits for the owner's ✓)
  status text not null default 'active',
  -- bot/knowledge.ts row it came from: inserted once, never over the owner's edits.
  seed_key text unique,
  seen boolean not null default false,
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists knowledge_topic_idx on knowledge (topic, id);

do $$
begin
  if to_regclass('bot_facts') is not null then
    insert into knowledge (topic, question, answer, source, seed_key, seen, created_at)
    select case when from_site then 'From the website' else 'General' end, question, answer,
           case when from_site then 'site' else 'owner' end, 'bot_facts:' || id, true, created_at
    from bot_facts
    on conflict (seed_key) do nothing;
  end if;
end $$;

-- Files the owner gave the bot (a price list): the text read from them, and how many facts came out.
create table if not exists knowledge_files (
  id bigserial primary key,
  name text not null,
  mime text not null default '',
  size integer not null default 0,
  text text not null default '',
  facts integer not null default 0,
  created_at timestamptz not null default now()
);

-- The AI's state per chat: a handoff pauses it until the owner answers.
create table if not exists conversations (
  id bigserial primary key,
  channel text not null,
  chat text not null,
  paused_until timestamptz,
  last_in_at timestamptz,
  created_at timestamptz not null default now(),
  unique (channel, chat)
);

-- Everything the AI answered or drafted.
create table if not exists ai_answers (
  id bigserial primary key,
  channel text not null,
  chat text not null default '',
  question text not null,
  reply text not null default '',
  fact_ids bigint[] not null default '{}',
  topic text not null default '',
  -- sent (by itself) | draft (waits for the owner) | approved (sent after the owner's OK) | edited (the owner changed it)
  -- | owner (the owner answered himself) | dropped | test
  status text not null,
  -- Why it became a draft: review | numbers | not_allowed | unknown_fact | bad_json | handoff
  reason text not null default '',
  detail text not null default '',
  -- 1 👍, -1 👎, null — not rated.
  rating smallint,
  -- Apiway bills AI calls to the owner's credits; the SDK does not return the price yet.
  cost numeric,
  request_kind text not null default '',
  buttons text[] not null default '{}',
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  -- Instagram: the owner was reminded that the 24-hour window of this draft is closing.
  reminded_at timestamptz
);
create index if not exists ai_answers_status_idx on ai_answers (status, id desc);
create index if not exists ai_answers_day_idx on ai_answers (created_at);

-- A person was asked for: a complaint, a refund, "call a manager", or a question the facts do not cover.
create table if not exists handoffs (
  id bigserial primary key,
  channel text not null,
  chat text not null,
  reason text not null default '',
  question text not null default '',
  -- open | closed
  status text not null default 'open',
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists handoffs_status_idx on handoffs (status, id desc);
