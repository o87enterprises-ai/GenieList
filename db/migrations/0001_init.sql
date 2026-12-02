-- GenieList: accounts, tours, usage and the publish rules.
-- Target: Supabase (Postgres 15+, auth.users, auth.uid(), roles anon / authenticated / service_role).
--
-- The rules live HERE, not in the browser: a client can be tampered with, a database function cannot.
--   * A tour is paid for once, when it is first published (free use, a prepaid credit, or a subscription slot).
--   * Re-publishing the same tour is free; changing its address after publishing is blocked.
--   * One free use per person AND one per listing address.
--   * A free trial is a time-boxed subscription, once per person.
-- Prices and plan numbers are NOT here. They are rows in billing_config / subscriptions, set later.

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  created_at  timestamptz not null default now()
);

create table public.billing_config (
  key    text primary key,
  value  jsonb,
  note   text
);
insert into public.billing_config (key, value, note) values
  ('trial_days',  null, 'Length of the free trial in days. NULL = trials are switched off.'),
  ('trial_tours', null, 'Tours allowed during a trial. NULL = no cap inside the trial window.');

create table public.tours (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users (id) on delete cascade,
  title         text,
  listing       jsonb not null,                      -- the listing.json the template plays
  status        text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  slug          text unique,                         -- public address of the tour, set on first publish
  listing_key   text not null,                       -- normalised address + zip (abuse guard)
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index tours_owner_idx on public.tours (owner_id);

create table public.subscriptions (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete cascade,
  plan                  text not null,               -- 'trial', or a plan name from the payment provider
  status                text not null check (status in ('trialing', 'active', 'past_due', 'canceled')),
  trial_ends_at         timestamptz,
  current_period_start  timestamptz,
  current_period_end    timestamptz,
  tours_included        int,                         -- per period; NULL = unlimited
  provider              text not null default 'internal',
  provider_id           text unique,                 -- e.g. the payment provider's subscription id
  created_at            timestamptz not null default now()
);
create index subscriptions_user_idx on public.subscriptions (user_id);
create unique index one_trial_per_user on public.subscriptions (user_id) where plan = 'trial';

-- Append-only ledger. Credit balance = sum(amount) over credit_purchase + credit_use.
create table public.usage_events (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references auth.users (id) on delete cascade,
  tour_id          uuid references public.tours (id) on delete set null,
  subscription_id  uuid references public.subscriptions (id) on delete set null,
  kind             text not null check (kind in ('free_use', 'credit_purchase', 'credit_use', 'sub_use')),
  amount           int not null default 0,
  listing_key      text,
  idempotency_key  text,
  meta             jsonb,
  created_at       timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index usage_events_user_idx on public.usage_events (user_id, kind);
create unique index one_free_use_per_user    on public.usage_events (user_id)     where kind = 'free_use';
create unique index one_free_use_per_listing on public.usage_events (listing_key) where kind = 'free_use';
create unique index one_charge_per_tour      on public.usage_events (tour_id)
  where kind in ('free_use', 'credit_use', 'sub_use') and tour_id is not null;

-- ------------------------------------------------------------------ helpers
create function public.listing_key_of(l jsonb) returns text
language sql immutable as $$
  select lower(regexp_replace(
    coalesce(l #>> '{property,address}', '') || coalesce(l #>> '{property,zip}', ''), '[^a-zA-Z0-9]', '', 'g'))
$$;

create function public.tours_before_write() returns trigger
language plpgsql as $$
begin
  new.listing_key := public.listing_key_of(new.listing);
  if new.listing_key = '' then
    raise exception 'listing_incomplete: the listing needs a property address' using errcode = '22023';
  end if;
  new.updated_at := now();
  if tg_op = 'UPDATE' and old.published_at is not null and new.listing_key <> old.listing_key then
    raise exception 'address_locked: a published tour cannot be switched to a different property' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tours_before_write before insert or update on public.tours
  for each row execute function public.tours_before_write();

-- The one place a tour becomes published. Returns jsonb, never throws for "not allowed".
create function public.publish_now(t public.tours, src text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  s := coalesce(t.slug,
    nullif(trim(both '-' from lower(regexp_replace(coalesce(t.listing #>> '{property,address}', ''), '[^a-zA-Z0-9]+', '-', 'g'))), '')
    || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6));
  update public.tours set status = 'published', slug = s, published_at = coalesce(published_at, now()) where id = t.id;
  return jsonb_build_object('allowed', true, 'source', src, 'slug', s);
end $$;

-- ------------------------------------------------------------------ the publish rule
create function public.consume_publish(p_tour_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid   uuid := auth.uid();
  t     public.tours%rowtype;
  sub   public.subscriptions%rowtype;
  cap   int;
  used  int;
  bal   int;
  have_sub boolean := false;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));            -- one decision at a time per person
  select * into t from public.tours where id = p_tour_id and owner_id = uid for update;
  if not found then raise exception 'tour_not_found' using errcode = 'P0002'; end if;

  -- already paid for (or free-used): publishing again costs nothing
  if exists (select 1 from public.usage_events
              where tour_id = p_tour_id and kind in ('free_use', 'credit_use', 'sub_use')) then
    return public.publish_now(t, 'already_paid');
  end if;

  -- 1) a live subscription (or trial) with room left
  select * into sub from public.subscriptions s
   where s.user_id = uid and s.status in ('active', 'trialing')
     and (s.current_period_end is null or s.current_period_end > now())
     and (s.status <> 'trialing' or s.trial_ends_at > now())
   order by s.created_at desc limit 1;
  if found then
    have_sub := true;
    if sub.status = 'trialing' then
      select (value #>> '{}')::int into cap from public.billing_config where key = 'trial_tours';
      select count(*) into used from public.usage_events
       where user_id = uid and kind = 'sub_use' and subscription_id = sub.id;
    else
      cap := sub.tours_included;
      select count(*) into used from public.usage_events
       where user_id = uid and kind = 'sub_use' and subscription_id = sub.id
         and created_at >= coalesce(sub.current_period_start, '-infinity');
    end if;
    if cap is null or used < cap then
      insert into public.usage_events (user_id, tour_id, subscription_id, kind, amount, listing_key)
      values (uid, t.id, sub.id, 'sub_use', 0, t.listing_key);
      return public.publish_now(t, case when sub.status = 'trialing' then 'trial' else 'subscription' end);
    end if;
  end if;

  -- 2) a prepaid credit
  select coalesce(sum(amount), 0) into bal from public.usage_events
   where user_id = uid and kind in ('credit_purchase', 'credit_use');
  if bal > 0 then
    insert into public.usage_events (user_id, tour_id, kind, amount, listing_key)
    values (uid, t.id, 'credit_use', -1, t.listing_key);
    return public.publish_now(t, 'credit');
  end if;

  -- 3) the one free use (per person, and per listing address)
  begin
    insert into public.usage_events (user_id, tour_id, kind, amount, listing_key)
    values (uid, t.id, 'free_use', 0, t.listing_key);
    return public.publish_now(t, 'free_use');
  exception when unique_violation then
    return jsonb_build_object('allowed', false, 'had_subscription', have_sub,
      'reason', case when exists (select 1 from public.usage_events where user_id = uid and kind = 'free_use')
                     then 'payment_required' else 'free_use_listing_taken' end);
  end;
end $$;

create function public.unpublish_tour(p_tour_id uuid) returns void
language sql security definer set search_path = public as $$
  update public.tours set status = 'archived' where id = p_tour_id and owner_id = auth.uid() and status = 'published';
$$;

create function public.start_trial() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); days int;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select (value #>> '{}')::int into days from public.billing_config where key = 'trial_days';
  if days is null then return jsonb_build_object('started', false, 'reason', 'trial_not_configured'); end if;
  begin
    insert into public.subscriptions (user_id, plan, status, trial_ends_at)
    values (uid, 'trial', 'trialing', now() + make_interval(days => days));
  exception when unique_violation then
    return jsonb_build_object('started', false, 'reason', 'trial_already_used');
  end;
  return jsonb_build_object('started', true, 'days', days);
end $$;

-- What the account page / paywall needs to know. Read-only.
create function public.entitlement_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); sub public.subscriptions%rowtype; bal int; days int;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select coalesce(sum(amount), 0) into bal from public.usage_events where user_id = uid and kind in ('credit_purchase', 'credit_use');
  select * into sub from public.subscriptions where user_id = uid and status in ('active', 'trialing')
   and (current_period_end is null or current_period_end > now()) and (status <> 'trialing' or trial_ends_at > now())
   order by created_at desc limit 1;
  select (value #>> '{}')::int into days from public.billing_config where key = 'trial_days';
  return jsonb_build_object(
    'free_use_available', not exists (select 1 from public.usage_events where user_id = uid and kind = 'free_use'),
    'credits', bal,
    'trial_available', days is not null and not exists (select 1 from public.subscriptions where user_id = uid and plan = 'trial'),
    'subscription', case when sub.id is null then null else jsonb_build_object(
        'plan', sub.plan, 'status', sub.status, 'trial_ends_at', sub.trial_ends_at,
        'current_period_end', sub.current_period_end, 'tours_included', sub.tours_included) end);
end $$;

-- Called by the payment webhook (service role only): add prepaid credits. Safe to retry with the same ref.
create function public.grant_credits(p_user uuid, p_amount int, p_ref text) returns int
language plpgsql security definer set search_path = public as $$
declare bal int;
begin
  if p_amount <= 0 then raise exception 'amount must be positive'; end if;
  insert into public.usage_events (user_id, kind, amount, idempotency_key)
  values (p_user, 'credit_purchase', p_amount, 'purchase:' || p_ref) on conflict (user_id, idempotency_key) do nothing;
  select coalesce(sum(amount), 0) into bal from public.usage_events where user_id = p_user and kind in ('credit_purchase', 'credit_use');
  return bal;
end $$;

-- New sign-ups get a profile row.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------ privileges + row level security
-- Supabase grants new public tables to anon/authenticated by default; start from nothing and add back only what is needed.
revoke all on public.profiles, public.billing_config, public.tours, public.subscriptions, public.usage_events from anon, authenticated;
revoke all on function public.publish_now(public.tours, text), public.consume_publish(uuid), public.unpublish_tour(uuid),
  public.start_trial(), public.entitlement_status(), public.grant_credits(uuid, int, text) from public, anon, authenticated;

grant select on public.profiles to authenticated;
grant select on public.subscriptions, public.usage_events to authenticated;          -- own rows only (policies below)
grant select on public.tours to anon, authenticated;
grant insert (owner_id, title, listing) on public.tours to authenticated;            -- never status / slug
grant update (title, listing) on public.tours to authenticated;
grant delete on public.tours to authenticated;

grant execute on function public.consume_publish(uuid), public.unpublish_tour(uuid), public.start_trial(),
  public.entitlement_status() to authenticated;
grant execute on function public.grant_credits(uuid, int, text) to service_role;

alter table public.profiles       enable row level security;
alter table public.billing_config enable row level security;                          -- no policies: server only
alter table public.tours          enable row level security;
alter table public.subscriptions  enable row level security;
alter table public.usage_events   enable row level security;

create policy profiles_own        on public.profiles      for select to authenticated using (id = auth.uid());
create policy subscriptions_own   on public.subscriptions for select to authenticated using (user_id = auth.uid());
create policy usage_own           on public.usage_events  for select to authenticated using (user_id = auth.uid());
create policy tours_public_read   on public.tours for select to anon, authenticated using (status = 'published');
create policy tours_owner_read    on public.tours for select to authenticated using (owner_id = auth.uid());
create policy tours_owner_insert  on public.tours for insert to authenticated with check (owner_id = auth.uid());
create policy tours_owner_update  on public.tours for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy tours_owner_delete  on public.tours for delete to authenticated using (owner_id = auth.uid() and status = 'draft');
