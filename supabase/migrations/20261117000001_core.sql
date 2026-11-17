-- 0001_core: orgs, people, profiles (docs/03-data-model.md)
create type member_role as enum ('org_admin','editor','approver','support');
create type profile_role as enum ('owner','editor','approver');
create type lang as enum ('hi','en');

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table org_members (
  org_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role member_role not null,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user on org_members(user_id);

create table regions (
  id text primary key,
  name_hi text not null, name_en text not null,
  state_code text not null
);

create table profiles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name_hi text not null, name_en text not null,
  designation_hi text, designation_en text,
  constituency_hi text, constituency_en text,
  primary_lang lang not null default 'hi',
  caption_langs lang[] not null default '{hi}',
  region_ids text[] not null,
  whatsapp_e164 text check (whatsapp_e164 is null or whatsapp_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  brief_time time not null default '06:30',
  occasion_categories text[] not null default '{festival,national,commemoration,local}',
  election_mode_from date, election_mode_to date,
  style_profile jsonb not null default '{}',
  ai_budget_paise int not null default 15000 check (ai_budget_paise >= 0),
  active boolean not null default true,
  onboarding_step text not null default 'basics',
  created_at timestamptz not null default now()
);
create index profiles_org on profiles(org_id);

create table profile_members (
  profile_id uuid not null references profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role profile_role not null,
  can_approve boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (profile_id, user_id)
);
create index profile_members_user on profile_members(user_id);
