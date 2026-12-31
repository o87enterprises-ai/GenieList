-- The shared AI key: GenieList pays for the assistant, so each plan gets so much of it every 30 days.
-- Change the numbers here. `ceiling` is the most one person may cost, in millionths of a dollar.
create table public.ai_limits (
  plan     text primary key references public.plan_limits (plan),
  chats    int not null,
  tours    int not null,
  ceiling  bigint not null
);
insert into public.ai_limits values
  ('free', 15, 1, 350000), ('pro', 100, 6, 3000000), ('premium', 250, 18, 7000000), ('platinum', 1000, 40, 30000000);

create table public.ai_usage (
  id          bigint generated always as identity primary key,
  user_id     uuid references auth.users (id) on delete set null,   -- the money stays spent when an account goes
  kind        text not null check (kind in ('chat', 'plan', 'photos')),
  cost        bigint not null,   -- set aside first, then corrected by the Worker to what was charged
  created_at  timestamptz not null default now()
);
create index ai_usage_user_idx on public.ai_usage (user_id, created_at);
create index ai_usage_time_idx on public.ai_usage (created_at);

-- Sets the cost aside before anything is asked. The one lock keeps requests sent at once inside every limit.
create function public.use_ai(p_user uuid, p_kind text, p_reserve bigint, p_total bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare lim public.ai_limits%rowtype; since timestamptz := now() - interval '30 days';
  chats int; tours int; spent bigint; first_at timestamptz; why text; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('use_ai', 0));
  select * into lim from public.ai_limits where plan = public.plan_of(p_user);
  select count(*) filter (where kind = 'chat'), count(*) filter (where kind = 'plan'), coalesce(sum(cost), 0),
         min(created_at) filter (where p_kind = 'photos' or kind = p_kind)
    into chats, tours, spent, first_at
    from public.ai_usage where user_id = p_user and created_at > since;
  why := case
    when p_kind = 'chat' and chats >= lim.chats then 'chats'
    when p_kind = 'plan' and tours >= lim.tours then 'tours'
    when spent + p_reserve > lim.ceiling then 'ceiling'
    when (select coalesce(sum(cost), 0) from public.ai_usage where created_at > since) + p_reserve > p_total then 'total'
  end;
  if why is not null then
    return jsonb_build_object('allowed', false, 'why', why, 'plan', lim.plan, 'chats', lim.chats, 'tours', lim.tours,
      'next_at', coalesce(first_at, now()) + interval '30 days');
  end if;
  insert into public.ai_usage (user_id, kind, cost) values (p_user, p_kind, p_reserve) returning id into new_id;
  return jsonb_build_object('allowed', true, 'id', new_id);
end $$;

revoke all on public.ai_limits, public.ai_usage from anon, authenticated;
grant select, update, delete on public.ai_usage to service_role;
alter table public.ai_limits enable row level security;   -- no policies: server only
alter table public.ai_usage  enable row level security;
revoke all on function public.use_ai(uuid, text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.use_ai(uuid, text, bigint, bigint) to service_role;
