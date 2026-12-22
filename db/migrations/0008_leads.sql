-- Messages and visits from public tour pages. Visitors write only through the two functions below; a tour's owner
-- reads (and may delete messages). No cookies, addresses or anything else about the visitor is kept.

create table public.tour_leads (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  tour_id     uuid references public.tours (id) on delete set null,
  source      text not null,
  name        text not null,
  reach       text not null,
  message     text,
  created_at  timestamptz not null default now()
);
create index tour_leads_owner_idx on public.tour_leads (owner_id, created_at desc);

create table public.tour_visits (
  owner_id  uuid not null references auth.users (id) on delete cascade,
  tour_id   uuid not null references public.tours (id) on delete cascade,
  source    text not null,
  hour      timestamptz not null,
  n         int not null default 1,
  primary key (tour_id, hour)
);
create index tour_visits_owner_idx on public.tour_visits (owner_id, hour desc);

revoke all on public.tour_leads, public.tour_visits from anon, authenticated;
grant select, delete on public.tour_leads to authenticated;
grant select on public.tour_visits to authenticated;
alter table public.tour_leads  enable row level security;
alter table public.tour_visits enable row level security;
create policy tour_leads_read   on public.tour_leads  for select to authenticated using (owner_id = auth.uid());
create policy tour_leads_delete on public.tour_leads  for delete to authenticated using (owner_id = auth.uid());
create policy tour_visits_read  on public.tour_visits for select to authenticated using (owner_id = auth.uid());

create function public.public_lead(p_slug text, p_name text, p_reach text, p_message text) returns boolean
language plpgsql security definer set search_path = public as $$
declare t public.tours;
begin
  select * into t from public.tours where slug = p_slug and status = 'published';
  if not found or coalesce(trim(p_name), '') = '' or coalesce(trim(p_reach), '') = '' then return false; end if;
  -- spam guard: the form is open to anyone
  if (select count(*) from public.tour_leads where tour_id = t.id and created_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.tour_leads where owner_id = t.owner_id and created_at > now() - interval '1 day') >= 200 then
    return false;
  end if;
  insert into public.tour_leads (owner_id, tour_id, source, name, reach, message)
  values (t.owner_id, t.id, left(coalesce(nullif(t.listing #>> '{property,address}', ''), t.title, 'A tour'), 200),
          left(trim(p_name), 120), left(trim(p_reach), 200), left(trim(p_message), 2000));
  return true;
end $$;

create function public.public_visit(p_slug text) returns void
language sql security definer set search_path = public as $$
  insert into public.tour_visits (owner_id, tour_id, source, hour)
  select owner_id, id, left(coalesce(nullif(listing #>> '{property,address}', ''), title, 'A tour'), 200), date_trunc('hour', now())
  from public.tours where slug = p_slug and status = 'published'
  on conflict (tour_id, hour) do update set n = least(tour_visits.n + 1, 500)
$$;

revoke all on function public.public_lead(text, text, text, text), public.public_visit(text) from public;
grant execute on function public.public_lead(text, text, text, text), public.public_visit(text) to anon, authenticated;
