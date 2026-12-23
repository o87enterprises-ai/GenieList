-- Client portals: an agent adds a buyer or seller, and the client opens one page by a secret link (/c/<token>).
-- No client accounts. Anyone with the link can see the page, so it holds no documents or money details.

create table public.clients (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token       text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  kind        text not null check (kind in ('buyer', 'seller')),
  name        text not null check (length(name) between 1 and 120),
  contact     text check (length(contact) <= 200),
  agent_name  text check (length(agent_name) <= 120),
  agent_phone text check (length(agent_phone) <= 40),
  stage       int not null default 0 check (stage between 0 and 4),
  note        text check (length(note) <= 1000),
  tour_ids    uuid[] not null default '{}' check (cardinality(tour_ids) <= 50),
  links       jsonb not null default '[]' check (length(links::text) <= 10000),
  showings    jsonb not null default '[]' check (length(showings::text) <= 10000),
  -- written only by the client, through the functions below
  done        text[] not null default '{}',
  answers     jsonb not null default '{}',
  -- the thread, added to only by the functions below so neither side can rewrite it
  messages    jsonb not null default '[]',
  created_at  timestamptz not null default now()
);
create index clients_owner_idx on public.clients (owner_id, created_at desc);

revoke all on public.clients from anon, authenticated;
grant select, delete on public.clients to authenticated;
grant insert (kind, name, contact, agent_name, agent_phone, stage, note, tour_ids, links, showings) on public.clients to authenticated;
grant update (name, contact, agent_name, agent_phone, stage, note, tour_ids, links, showings) on public.clients to authenticated;
alter table public.clients enable row level security;
create policy clients_own on public.clients for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Only the agent's own published homes. View and inquiry counts are the seller's business, never a buyer's.
create function public.public_portal(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('kind', c.kind, 'name', c.name, 'agent', c.agent_name, 'phone', c.agent_phone,
    'stage', c.stage, 'note', c.note, 'links', c.links, 'showings', c.showings, 'done', to_jsonb(c.done), 'answers', c.answers, 'messages', c.messages,
    'tours', coalesce((
      select jsonb_agg(jsonb_build_object('title', coalesce(nullif(t.listing #>> '{property,address}', ''), t.title, 'A home'), 'slug', t.slug)
        || case when c.kind = 'seller' then jsonb_build_object(
             'views', (select coalesce(sum(v.n), 0) from public.tour_visits v where v.tour_id = t.id and v.hour > now() - interval '14 days'),
             'inquiries', (select count(*) from public.tour_leads l where l.tour_id = t.id))
           else '{}'::jsonb end order by array_position(c.tour_ids, t.id))
      from public.tours t where t.id = any (c.tour_ids) and t.owner_id = c.owner_id and t.status = 'published'), '[]'::jsonb))
  from public.clients c where c.token = p_token
$$;

create function public.public_portal_tick(p_token text, p_key text, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_key !~ '^[a-z0-9-]{1,30}$' then return false; end if;
  update public.clients set done = case when p_on and cardinality(done) < 60 then array_append(array_remove(done, p_key), p_key)
    else array_remove(done, p_key) end where token = p_token;
  return found;
end $$;

create function public.public_portal_answer(p_token text, p_showing text, p_answer text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_answer not in ('yes', 'move') then return false; end if;
  update public.clients set answers = answers || jsonb_build_object(p_showing, p_answer)
    where token = p_token and showings @> jsonb_build_array(jsonb_build_object('id', p_showing));
  return found;
end $$;

-- One message added to a client's thread; the newest 200 are kept.
create function public.portal_append(p_id uuid, p_from text, p_text text) returns void
language sql security definer set search_path = public as $$
  update public.clients set messages = (
    select jsonb_agg(m order by n) from (
      select m, n from jsonb_array_elements(messages || jsonb_build_object('from', p_from, 'text', left(trim(p_text), 2000), 'at', now()))
        with ordinality as t(m, n) order by n desc limit 200) newest
  ) where id = p_id
$$;
revoke all on function public.portal_append(uuid, text, text) from public, anon, authenticated;

-- A message or showing request from the client. The first one since the agent last wrote also shows on the Leads screen.
create function public.public_portal_ask(p_token text, p_message text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.clients;
begin
  select * into c from public.clients where token = p_token for update;
  if not found or coalesce(trim(p_message), '') = '' then return false; end if;
  if (select count(*) from jsonb_array_elements(c.messages) m
      where m ->> 'from' = 'client' and (m ->> 'at')::timestamptz > now() - interval '1 day') >= 30 then return false; end if;
  perform public.portal_append(c.id, 'client', p_message);
  if coalesce(c.messages -> -1 ->> 'from', '') <> 'client' then
    insert into public.tour_leads (owner_id, source, name, reach, message)
    values (c.owner_id, initcap(c.kind) || ' portal', c.name, coalesce(nullif(c.contact, ''), 'your client'), left(trim(p_message), 2000));
  end if;
  return true;
end $$;

create function public.portal_reply(p_id uuid, p_text text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_text), '') = '' or not exists (select 1 from public.clients where id = p_id and owner_id = auth.uid()) then return false; end if;
  perform public.portal_append(p_id, 'agent', p_text);
  return true;
end $$;
revoke all on function public.portal_reply(uuid, text) from public, anon;
grant execute on function public.portal_reply(uuid, text) to authenticated;

revoke all on function public.public_portal(text), public.public_portal_tick(text, text, boolean),
  public.public_portal_answer(text, text, text), public.public_portal_ask(text, text) from public;
grant execute on function public.public_portal(text), public.public_portal_tick(text, text, boolean),
  public.public_portal_answer(text, text, text), public.public_portal_ask(text, text) to anon, authenticated;
