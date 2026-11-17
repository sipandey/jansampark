-- 0002_calendar: occasions (docs/09-calendar.md)
create type occasion_status as enum ('draft','verified','held','retired');
create type occasion_category as enum ('festival','national','commemoration','local','condolence','congratulation');

create table occasions (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  category occasion_category not null,
  name_hi text not null, name_en text not null,
  observed_on date not null,
  scope_state_codes text[],
  scope_region_ids text[],
  sources jsonb not null default '[]',
  status occasion_status not null default 'draft',
  hold_reason text,
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  rule_version int not null default 1,
  tone text not null default 'celebratory',
  caption_facts jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (slug, observed_on)
);
create index occasions_date on occasions(observed_on);

create table profile_occasion_overrides (
  profile_id uuid references profiles(id) on delete cascade,
  occasion_id uuid references occasions(id) on delete cascade,
  include boolean not null,
  primary key (profile_id, occasion_id)
);
