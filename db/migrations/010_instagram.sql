-- The Instagram bot's messages (kit range 010–099; files are applied in name order). `psid` is the
-- person's Instagram id for this account — the only address a reply can go to.
create table if not exists ig_messages (
  id bigserial primary key,
  psid text not null,
  from_name text not null default '',
  direction text not null check (direction in ('in', 'out')),
  text text not null,
  is_example boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists ig_messages_created_idx on ig_messages (created_at desc);
create index if not exists ig_messages_psid_idx on ig_messages (psid, created_at desc);
