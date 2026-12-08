-- From Supabase's security advisor: pin search_path, and the sign-up trigger is not something to call directly.
alter function public.listing_key_of(jsonb) set search_path = public;
alter function public.tours_before_write() set search_path = public;
revoke all on function public.handle_new_user() from public, anon, authenticated;
