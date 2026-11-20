-- D-027: Clerk signs people in; each Clerk user is linked to one Supabase auth user, which keeps every existing
-- user-id column, RLS policy and audit row unchanged. Service role only: no policies, RLS on.
create table clerk_identities (
  clerk_user_id text primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table clerk_identities enable row level security;
revoke all on clerk_identities from anon, authenticated;

-- Find an existing Supabase user (staff invited by email, owners given an email) when a Clerk user first signs in.
create function auth_user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1
$$;
revoke all on function auth_user_id_by_email(text) from public, anon, authenticated;
grant execute on function auth_user_id_by_email(text) to service_role;
