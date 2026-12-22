-- The account agent: each person's own Groq key (encrypted by the Worker), their saved look, and a record of the
-- actions they approved. Server only: the Worker uses the service role, and browsers get nothing.
create table public.agent_keys (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  groq_key    text not null,            -- AES-GCM, "iv.ciphertext"; the key to it is a Worker secret
  updated_at  timestamptz not null default now()
);

create table public.agent_looks (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  look        jsonb not null default '{}',
  updated_at  timestamptz not null default now()
);

create table public.agent_log (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  action      text not null,
  args        jsonb,
  ok          boolean not null,
  created_at  timestamptz not null default now()
);
create index agent_log_user_idx on public.agent_log (user_id, created_at);

revoke all on public.agent_keys, public.agent_looks, public.agent_log from anon, authenticated;
alter table public.agent_keys  enable row level security;   -- no policies: server only
alter table public.agent_looks enable row level security;
alter table public.agent_log   enable row level security;
