-- Admin roles and the lead-admin approval flow.
-- Roles: user (default), admin, lead_admin.
-- The lead admin bootstraps by running one SQL update after signing up.
-- A second admin is requested by the lead admin and approved after (or before)
-- the second person signs up.

alter table public.profiles
  add column if not exists role text not null default 'user'
  check (role in ('user', 'admin', 'lead_admin'));

create table if not exists public.admin_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null
);

create unique index if not exists admin_requests_one_pending
  on public.admin_requests (lower(email))
  where status = 'pending';

revoke all on public.admin_requests from anon, authenticated;
grant select on public.admin_requests to authenticated;

alter table public.admin_requests enable row level security;

-- helper: is the caller the lead admin?
create or replace function public.is_lead_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'lead_admin'
  );
$$;

-- the lead admin can read every request
drop policy if exists admin_requests_lead_read on public.admin_requests;
create policy admin_requests_lead_read on public.admin_requests
  for select to authenticated
  using (public.is_lead_admin());

-- a signed-in person can see a request addressed to their own email
drop policy if exists admin_requests_own_read on public.admin_requests;
create policy admin_requests_own_read on public.admin_requests
  for select to authenticated
  using (
    lower(email) = lower((
      select email from public.profiles where id = auth.uid()
    ))
  );

-- lead admin can read every profile (for the approval screen)
drop policy if exists profiles_lead_read on public.profiles;
create policy profiles_lead_read on public.profiles
  for select to authenticated
  using (public.is_lead_admin());

-- request a second admin (lead admin only)
create or replace function public.request_admin(p_email text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_lead_admin() then
    raise exception 'only the lead admin can request an admin'
      using errcode = '42501';
  end if;

  if p_email is null or trim(p_email) = '' then
    raise exception 'email is required' using errcode = '22023';
  end if;

  insert into public.admin_requests (email, requested_by)
  values (lower(trim(p_email)), auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

-- approve a pending request (lead admin only)
create or replace function public.approve_admin(p_request uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_email text;
begin
  if not public.is_lead_admin() then
    raise exception 'only the lead admin can approve an admin'
      using errcode = '42501';
  end if;

  select lower(email) into v_email
  from public.admin_requests
  where id = p_request and status = 'pending'
  for update;

  if v_email is null then
    raise exception 'request not found or already decided'
      using errcode = 'P0002';
  end if;

  -- promote if the person already has a profile
  update public.profiles
  set role = 'admin'
  where lower(email) = v_email
    and role = 'user';

  update public.admin_requests
  set status = 'approved',
      decided_at = now(),
      decided_by = auth.uid()
  where id = p_request;
end;
$$;

-- reject a pending request (lead admin only)
create or replace function public.reject_admin(p_request uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_lead_admin() then
    raise exception 'only the lead admin can reject an admin'
      using errcode = '42501';
  end if;

  update public.admin_requests
  set status = 'rejected',
      decided_at = now(),
      decided_by = auth.uid()
  where id = p_request and status = 'pending';

  if not found then
    raise exception 'request not found or already decided'
      using errcode = 'P0002';
  end if;
end;
$$;

-- New sign-ups: apply an already-approved request so approval can happen
-- before the person creates their account.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict do nothing;

  update public.profiles
  set role = 'admin'
  where id = new.id
    and role = 'user'
    and exists (
      select 1 from public.admin_requests r
      where lower(r.email) = lower(new.email)
        and r.status = 'approved'
    );

  return new;
end;
$$;

grant execute on function public.is_lead_admin() to authenticated;
grant execute on function public.request_admin(text) to authenticated;
grant execute on function public.approve_admin(uuid) to authenticated;
grant execute on function public.reject_admin(uuid) to authenticated;