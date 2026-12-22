-- Plan limits: how often each plan may use each feature, over a rolling window. Change the numbers here.
create table public.plan_limits (plan text primary key, uses int not null, every interval not null);
insert into public.plan_limits values
  ('free', 1, '30 days'), ('pro', 1, '7 days'), ('premium', 3, '7 days'), ('platinum', 1, '1 day');

create table public.feature_uses (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  feature     text not null check (feature in ('ads', 'post', 'mail', 'site')),
  item        text not null,
  created_at  timestamptz not null default now()
);
create index feature_uses_idx on public.feature_uses (user_id, feature, created_at);

revoke all on public.plan_limits, public.feature_uses from anon, authenticated;
alter table public.plan_limits  enable row level security;   -- no policies: server only
alter table public.feature_uses enable row level security;

-- the free tour now comes back every window (still once per listing address)
drop index public.one_free_use_per_user;

create function public.plan_of(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select s.plan from public.subscriptions s join public.plan_limits l on l.plan = s.plan
    where s.user_id = uid and s.status in ('active', 'trialing')
      and (s.current_period_end is null or s.current_period_end > now())
    order by s.created_at desc limit 1), 'free')
$$;

-- Using the same item again inside the window costs nothing.
create function public.use_feature(p_feature text, p_item text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); lim public.plan_limits%rowtype; used int; first_at timestamptz;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select * into lim from public.plan_limits where plan = public.plan_of(uid);
  select count(*), min(created_at) into used, first_at from public.feature_uses
   where user_id = uid and feature = p_feature and created_at > now() - lim.every;
  if exists (select 1 from public.feature_uses where user_id = uid and feature = p_feature
              and item = left(p_item, 200) and created_at > now() - lim.every) then
    return jsonb_build_object('allowed', true);
  end if;
  if used >= lim.uses then
    return jsonb_build_object('allowed', false, 'plan', lim.plan, 'next_at', first_at + lim.every);
  end if;
  insert into public.feature_uses (user_id, feature, item) values (uid, p_feature, left(p_item, 200));
  return jsonb_build_object('allowed', true);
end $$;

create or replace function public.consume_publish(p_tour_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t   public.tours%rowtype;
  lim public.plan_limits%rowtype;
  k   text;
  used int;
  bal  int;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select * into t from public.tours where id = p_tour_id and owner_id = uid for update;
  if not found then raise exception 'tour_not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.usage_events where tour_id = p_tour_id and kind in ('free_use', 'credit_use', 'sub_use')) then
    return public.publish_now(t, 'already_paid');
  end if;

  select * into lim from public.plan_limits where plan = public.plan_of(uid);
  k := case when lim.plan = 'free' then 'free_use' else 'sub_use' end;
  select count(*) into used from public.usage_events where user_id = uid and kind = k and created_at > now() - lim.every;
  if lim.plan <> 'free' and used < lim.uses then
    insert into public.usage_events (user_id, tour_id, kind, amount, listing_key) values (uid, t.id, k, 0, t.listing_key);
    return public.publish_now(t, 'subscription');
  end if;

  select coalesce(sum(amount), 0) into bal from public.usage_events where user_id = uid and kind in ('credit_purchase', 'credit_use');
  if bal > 0 then
    insert into public.usage_events (user_id, tour_id, kind, amount, listing_key) values (uid, t.id, 'credit_use', -1, t.listing_key);
    return public.publish_now(t, 'credit');
  end if;

  if lim.plan <> 'free' then return jsonb_build_object('allowed', false, 'reason', 'limit_reached'); end if;
  if used >= lim.uses then return jsonb_build_object('allowed', false, 'reason', 'payment_required'); end if;
  begin
    insert into public.usage_events (user_id, tour_id, kind, amount, listing_key) values (uid, t.id, 'free_use', 0, t.listing_key);
  exception when unique_violation then
    return jsonb_build_object('allowed', false, 'reason', 'free_use_listing_taken');
  end;
  return public.publish_now(t, 'free_use');
end $$;

create or replace function public.entitlement_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); lim public.plan_limits%rowtype; bal int;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into lim from public.plan_limits where plan = public.plan_of(uid);
  select coalesce(sum(amount), 0) into bal from public.usage_events where user_id = uid and kind in ('credit_purchase', 'credit_use');
  return jsonb_build_object(
    'free_use_available', lim.plan = 'free' and (select count(*) from public.usage_events
       where user_id = uid and kind = 'free_use' and created_at > now() - lim.every) < lim.uses,
    'credits', bal,
    'trial_available', false,
    'subscription', case when lim.plan = 'free' then null else jsonb_build_object('plan', lim.plan, 'status', 'active') end);
end $$;

revoke all on function public.plan_of(uuid), public.use_feature(text, text) from public, anon, authenticated;
grant execute on function public.use_feature(text, text) to authenticated;
