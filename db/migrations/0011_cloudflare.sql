-- Self-hosted web pages: an account that connected its own Cloudflare publishes there, free or paid. The connection
-- is the server's business only (the Worker uses the service role). Our own /s/ hosting stays paid.

-- refresh_token is sealed by the Worker and is null once disconnected. The row stays, so that on reconnecting we
-- still know the site in that account is one we made.
create table public.cf_connections (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  account_id      text not null,
  account_name    text not null default '',
  subdomain       text,
  refresh_token   text,
  published       boolean not null default false,
  photos          jsonb not null default '{}',   -- what was sent before, {id: {hash, size}}
  last_publish_at timestamptz,
  updated_at      timestamptz not null default now()
);

create table public.cf_states (
  state       text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  verifier    text not null,
  created_at  timestamptz not null default now()
);

revoke all on public.cf_connections, public.cf_states from anon, authenticated;
grant select, insert, update, delete on public.cf_connections, public.cf_states to service_role;
alter table public.cf_connections enable row level security;   -- no policies: server only
alter table public.cf_states      enable row level security;

-- Where the page lives when it is not ours to serve. Only the server says so: a browser that could set it would
-- turn our /s/ link into a redirect to anywhere.
alter table public.sites add column external_url text check (external_url like 'https://%');
revoke insert, update on public.sites from authenticated;
grant insert (id, owner_id, slug, look, palette, title, data, updated_at),
      update (id, owner_id, slug, look, palette, title, data, updated_at) on public.sites to authenticated;
grant select, update (external_url) on public.sites to service_role;

create function public.cf_connected(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cf_connections where user_id = uid and refresh_token is not null)
$$;
create function public.can_save_pages() returns boolean
language sql stable security definer set search_path = public as $$
  select public.pages_allowed(auth.uid()) or public.cf_connected(auth.uid())
$$;
revoke all on function public.cf_connected(uuid), public.can_save_pages() from public, anon, authenticated;
grant execute on function public.can_save_pages() to authenticated;

-- A page saved while not connected is ours to serve again, so it stops pointing at the old address.
create function public.sites_back_home() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.external_url is not distinct from old.external_url and not public.cf_connected(new.owner_id) then
    new.external_url := null;
  end if;
  return new;
end $$;
create trigger sites_back_home before update on public.sites for each row execute function public.sites_back_home();

-- Self-hosting is free, so the number of pages one account can keep is bounded.
create function public.sites_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.sites where id = new.id) and (select count(*) from public.sites where owner_id = new.owner_id) >= 100 then
    raise exception 'That is the most pages one account can have.';
  end if;
  return new;
end $$;
create trigger sites_cap before insert on public.sites for each row execute function public.sites_cap();

drop policy sites_insert on public.sites;
drop policy sites_update on public.sites;
create policy sites_insert on public.sites for insert to authenticated with check (owner_id = auth.uid() and public.can_save_pages());
create policy sites_update on public.sites for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.can_save_pages());

create or replace function public.public_site(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('look', s.look, 'palette', s.palette, 'title', s.title, 'url', s.external_url, 'data',
    case when s.look = 'showcase' then s.data else s.data || jsonb_build_object('listings', coalesce((
      select jsonb_agg(jsonb_build_object('data', '/api/s/' || h.slug || '/data', 'page', '/s/' || h.slug) order by h.updated_at desc)
      from public.sites h where h.owner_id = s.owner_id and h.look = 'showcase'), '[]'::jsonb)) end)
  from public.sites s where s.slug = p_slug and public.pages_allowed(s.owner_id)
$$;

-- A page takes messages and visits while we host it, or while it is out in the owner's own account: a page they
-- published keeps its contact form even if they disconnect or stop paying.
create or replace function public.public_lead(p_slug text, p_name text, p_reach text, p_message text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_tour uuid; v_source text;
begin
  select owner_id, id, coalesce(nullif(listing #>> '{property,address}', ''), title, 'A tour') into v_owner, v_tour, v_source
    from public.tours where slug = p_slug and status = 'published';
  if v_owner is null then
    select owner_id, title into v_owner, v_source from public.sites
      where slug = p_slug and (external_url is not null or public.pages_allowed(owner_id) or public.cf_connected(owner_id));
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

create or replace function public.public_site_visit(p_slug text) returns void
language sql security definer set search_path = public as $$
  insert into public.site_visits (owner_id, site_id, source, hour)
  select owner_id, id, title, date_trunc('hour', now()) from public.sites
    where slug = p_slug and (external_url is not null or public.pages_allowed(owner_id) or public.cf_connected(owner_id))
  on conflict (site_id, hour) do update set n = least(site_visits.n + 1, 500)
$$;
