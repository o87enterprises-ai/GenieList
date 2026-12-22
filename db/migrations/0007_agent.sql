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

-- the record holds at most 200 rows a person a day; the lock makes that hold for requests sent at once
create function public.agent_log_cap() returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if (select count(*) from public.agent_log where user_id = new.user_id and created_at > now() - interval '1 day') >= 200 then
    return null;   -- dropped without an error: the action itself already ran
  end if;
  return new;
end $$;
create trigger agent_log_cap before insert on public.agent_log for each row execute function public.agent_log_cap();

revoke all on public.agent_keys, public.agent_looks, public.agent_log from anon, authenticated;
-- named here so the Worker does not depend on the project's default grants
grant select, insert, update, delete on public.agent_keys, public.agent_looks, public.agent_log to service_role;
alter table public.agent_keys  enable row level security;   -- no policies: server only
alter table public.agent_looks enable row level security;
alter table public.agent_log   enable row level security;
