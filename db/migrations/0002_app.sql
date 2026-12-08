-- What the web app needs on top of 0001: a private working copy, a safe public read, and photo storage.

-- The editor saves here. `listing` stays what visitors see, and only changes when the agent presses Publish.
alter table public.tours add column draft jsonb;
grant insert (draft) on public.tours to authenticated;
grant update (draft) on public.tours to authenticated;

-- 0001 let anyone read whole published rows (owner id included, and now the draft). Visitors get only the listing.
drop policy tours_public_read on public.tours;
revoke select on public.tours from anon;

create function public.public_tour(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select listing from public.tours where slug = p_slug and status = 'published'
$$;
revoke all on function public.public_tour(text) from public;
grant execute on function public.public_tour(text) to anon, authenticated;
