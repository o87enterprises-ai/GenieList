-- Lead follow-up: where each one stands, private notes, and when to get back to them.
alter table public.tour_leads
  add column status    text not null default 'new' check (status in ('new', 'contacted', 'touring', 'offer', 'closed', 'lost')),
  add column notes     text check (length(notes) <= 2000),
  add column follow_up date;

create policy tour_leads_update on public.tour_leads for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- what a visitor typed stays as they typed it: only the follow-up columns can change
revoke update on public.tour_leads from authenticated, anon;
grant update (status, notes, follow_up) on public.tour_leads to authenticated;
