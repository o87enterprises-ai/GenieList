-- Public web pages made on the Site screen. The owner manages their own rows; visitors read one page by its link
-- through public_site, and write only through public_lead and public_visit. Nothing about a visitor is kept.

create table public.sites (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug        text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  look        text not null check (look in ('director', 'editorial', 'showcase')),
  palette     text check (length(palette) <= 30),
  title       text not null check (length(title) <= 200),
  data        jsonb not null check (length(data::text) <= 200000),
  updated_at  timestamptz not null default now()
);
create index sites_owner_idx on public.sites (owner_id);

create table public.site_visits (
  owner_id  uuid not null references auth.users (id) on delete cascade,
  site_id   uuid not null references public.sites (id) on delete cascade,
  source    text not null,
  hour      timestamptz not null,
  n         int not null default 1,
  primary key (site_id, hour)
);
create index site_visits_owner_idx on public.site_visits (owner_id, hour desc);

revoke all on public.sites, public.site_visits from anon, authenticated;
grant select, insert, update, delete on public.sites to authenticated;
grant select on public.site_visits to authenticated;
alter table public.sites       enable row level security;
alter table public.site_visits enable row level security;
-- Web pages are part of the paid plans (admins too, to run and test the product). The database enforces it: a free
-- account can neither publish nor change a page, and a page goes offline while its owner is not paying.
create function public.pages_allowed(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.plan_of(uid) <> 'free' or exists (select 1 from public.profiles where id = uid and role in ('admin', 'lead_admin'))
$$;
create function public.can_publish_pages() returns boolean
language sql stable security definer set search_path = public as $$ select public.pages_allowed(auth.uid()) $$;
revoke all on function public.pages_allowed(uuid), public.can_publish_pages() from public, anon, authenticated;
grant execute on function public.can_publish_pages() to authenticated;

create policy sites_read   on public.sites for select to authenticated using (owner_id = auth.uid());
create policy sites_delete on public.sites for delete to authenticated using (owner_id = auth.uid());
create policy sites_insert on public.sites for insert to authenticated with check (owner_id = auth.uid() and public.can_publish_pages());
create policy sites_update on public.sites for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.can_publish_pages());
create policy site_visits_read on public.site_visits for select to authenticated using (owner_id = auth.uid());

-- An agent's own pages (director, editorial) list their one-home pages as they are now.
create function public.public_site(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('look', s.look, 'palette', s.palette, 'title', s.title, 'data',
    case when s.look = 'showcase' then s.data else s.data || jsonb_build_object('listings', coalesce((
      select jsonb_agg(jsonb_build_object('data', '/api/s/' || h.slug || '/data', 'page', '/s/' || h.slug) order by h.updated_at desc)
      from public.sites h where h.owner_id = s.owner_id and h.look = 'showcase'), '[]'::jsonb)) end)
  from public.sites s where s.slug = p_slug and public.pages_allowed(s.owner_id)
$$;

-- Messages and visits now come from pages as well as tours.
create or replace function public.public_lead(p_slug text, p_name text, p_reach text, p_message text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_tour uuid; v_source text;
begin
  select owner_id, id, coalesce(nullif(listing #>> '{property,address}', ''), title, 'A tour') into v_owner, v_tour, v_source
    from public.tours where slug = p_slug and status = 'published';
  if v_owner is null then
    select owner_id, title into v_owner, v_source from public.sites where slug = p_slug and public.pages_allowed(owner_id);
  end if;
  if v_owner is null or coalesce(trim(p_name), '') = '' or coalesce(trim(p_reach), '') = '' then return false; end if;
  -- spam guard: the form is open to anyone
  if (select count(*) from public.tour_leads where owner_id = v_owner and created_at > now() - interval '1 hour') >= 40
     or (select count(*) from public.tour_leads where owner_id = v_owner and created_at > now() - interval '1 day') >= 200 then
    return false;
  end if;
  insert into public.tour_leads (owner_id, tour_id, source, name, reach, message)
  values (v_owner, v_tour, left(v_source, 200), left(trim(p_name), 120), left(trim(p_reach), 200), left(trim(p_message), 2000));
  return true;
end $$;

create function public.public_site_visit(p_slug text) returns void
language sql security definer set search_path = public as $$
  insert into public.site_visits (owner_id, site_id, source, hour)
  select owner_id, id, title, date_trunc('hour', now()) from public.sites where slug = p_slug and public.pages_allowed(owner_id)
  on conflict (site_id, hour) do update set n = least(site_visits.n + 1, 500)
$$;

revoke all on function public.public_site(text), public.public_site_visit(text) from public;
grant execute on function public.public_site(text), public.public_site_visit(text) to anon, authenticated;
