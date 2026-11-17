-- 0003_content: photos, templates, posts, revisions, approvals, exports
create type photo_status as enum ('pending','approved','retired');
create type photo_source as enum ('console','pwa','whatsapp');
create type post_kind as enum ('occasion','recap','request');
create type post_status as enum ('draft','approved','shared','skipped','published');
create type revision_source as enum ('template','ai','user');
create type channel as enum ('pwa','whatsapp','console','system');
create type export_kind as enum ('share_sheet','download','copy_caption','wa_forward_copy','user_marked_shared');

create table photos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  storage_path text not null,
  width int, height int, sha256 text not null,
  status photo_status not null default 'pending',
  source photo_source not null,
  tags jsonb not null default '{}',
  quality real check (quality is null or (quality >= 0 and quality <= 1)),
  approved_by uuid references auth.users(id), approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (profile_id, sha256)
);

create table templates (
  id text primary key,
  version int not null default 1,
  categories occasion_category[] not null,
  occasion_slugs text[],
  tone text not null,
  formats text[] not null default '{square,story}',
  spec jsonb not null,
  background_ai_generated boolean not null default false,
  active boolean not null default true
);

create table posts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  kind post_kind not null,
  occasion_id uuid references occasions(id),
  recap_id uuid,
  local_date date not null,
  status post_status not null default 'draft',
  current_revision_id uuid,
  rank real,
  created_at timestamptz not null default now()
);
-- FR4: one post per occasion per profile
create unique index posts_one_per_occasion on posts(profile_id, occasion_id) where kind = 'occasion';
create index posts_profile_date on posts(profile_id, local_date);

create table revisions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  n int not null,
  headline text,
  caption text not null,
  lang lang not null,
  template_id text not null references templates(id),
  template_version int not null,
  photo_id uuid references photos(id),
  poster_paths jsonb,
  render_status text not null default 'pending' check (render_status in ('pending','done','failed')),
  render_inputs_hash text,
  source revision_source not null,
  parent_revision_id uuid references revisions(id),
  created_by uuid references auth.users(id),
  ai_meta jsonb not null default '{}',
  label_ai_generated boolean not null default false,
  created_at timestamptz not null default now(),
  unique (post_id, n)
);
alter table posts add constraint posts_current_rev_fk foreign key (current_revision_id) references revisions(id);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references revisions(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  channel channel not null,
  on_behalf boolean not null default false,
  created_at timestamptz not null default now(),
  unique (revision_id)
);

create table export_events (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  revision_id uuid not null references revisions(id),
  kind export_kind not null,
  channel channel not null,
  ok boolean not null,
  error text,
  client_event_id text,
  user_id uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (client_event_id)
);

create table change_requests (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  base_revision_id uuid not null references revisions(id),
  channel channel not null,
  text text,
  audio_path text,
  status text not null default 'queued' check (status in ('queued','applied','rejected','failed')),
  result_revision_id uuid references revisions(id),
  interpretation jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- Phase 2 (Meta). Table only; not used yet.
create table publications (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references revisions(id),
  destination text not null, provider_post_id text, status text not null, created_at timestamptz default now()
);
