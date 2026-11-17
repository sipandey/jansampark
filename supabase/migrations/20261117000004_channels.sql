-- 0004_channels: WhatsApp, push, device links
create table wa_contacts (
  e164 text primary key,
  profile_id uuid references profiles(id) on delete set null,
  user_id uuid references auth.users(id),
  last_inbound_at timestamptz,
  state text not null default 'idle',
  state_context jsonb not null default '{}',
  state_expires_at timestamptz,
  opted_in_at timestamptz
);

create table wa_messages (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('in','out')),
  wamid text unique,
  e164 text not null,
  profile_id uuid references profiles(id),
  type text not null,
  purpose text,
  ref_revision_id uuid references revisions(id),
  payload jsonb not null,
  status text,
  error jsonb,
  created_at timestamptz not null default now()
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  device_label text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);

-- CH5: hashed one-time tokens for owner device sign-in
create table device_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
