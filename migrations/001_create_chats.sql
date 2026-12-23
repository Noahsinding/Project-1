create table if not exists threads (
  id uuid primary key,
  owner_key text not null,
  kind text not null check (kind in ('direct', 'group')),
  bot_id text not null default '',
  created_at timestamptz not null default now(),
  unique (owner_key, kind, bot_id)
);

create table if not exists messages (
  id uuid primary key,
  thread_id uuid not null references threads (id),
  author text not null check (author in ('user', 'bot')),
  bot_id text,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists messages_thread_created
  on messages (thread_id, created_at);
