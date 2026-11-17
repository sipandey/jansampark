# 03 — Data model

Postgres on Supabase. Split into migrations in this order: `0001_core`, `0002_calendar`,
`0003_content`, `0004_channels`, `0005_ops`, `0006_rls`, `0007_storage`. Generate TS types after each.

Conventions: `uuid` PKs (`gen_random_uuid()`), `created_at timestamptz default now()`, UTC times,
local dates as `date` computed in `Asia/Kolkata`. Enums as Postgres enums.

## 0001_core — orgs, people, profiles

```sql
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

create table regions (                    -- districts/cities used for calendar matching
  id text primary key,                    -- e.g. 'IN-UP-LKO' (state code + district code)
  name_hi text not null, name_en text not null,
  state_code text not null                -- e.g. 'UP'
);

create table profiles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  name_hi text not null, name_en text not null,
  designation_hi text, designation_en text,
  constituency_hi text, constituency_en text,
  primary_lang lang not null default 'hi',
  caption_langs lang[] not null default '{hi}',
  region_ids text[] not null,             -- references regions.id (validated in app)
  whatsapp_e164 text,                     -- '+91XXXXXXXXXX'
  brief_time time not null default '06:30',   -- local IST
  occasion_categories text[] not null default '{festival,national,commemoration,local}',
  election_mode_from date, election_mode_to date,
  style_profile jsonb not null default '{}',  -- AI5 output (06-ai-gemini.md)
  ai_budget_paise int not null default 15000,
  active boolean not null default true,
  onboarding_step text not null default 'basics',  -- FR1 resumable
  created_at timestamptz not null default now()
);

create table profile_members (
  profile_id uuid not null references profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role profile_role not null,
  can_approve boolean not null default false,  -- delegated approval for editors
  created_at timestamptz not null default now(),
  primary key (profile_id, user_id)
);
```

## 0002_calendar — occasions (see 09-calendar.md)

```sql
create type occasion_status as enum ('draft','verified','held','retired');
create type occasion_category as enum ('festival','national','commemoration','local','condolence','congratulation');

create table occasions (
  id uuid primary key default gen_random_uuid(),
  slug text not null,                     -- 'diwali', 'republic-day', 'lucknow-mahotsav'
  category occasion_category not null,
  name_hi text not null, name_en text not null,
  observed_on date not null,              -- local date
  scope_state_codes text[],               -- null = all India
  scope_region_ids text[],                -- null = whole state(s); set for local events
  sources jsonb not null default '[]',    -- [{name, url, observed_on, checked_at}]
  status occasion_status not null default 'draft',
  hold_reason text,
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  rule_version int not null default 1,
  tone text not null default 'celebratory', -- celebratory | solemn | respectful
  caption_facts jsonb not null default '{}',-- verified facts the AI may use
  created_at timestamptz not null default now(),
  unique (slug, observed_on)
);

create table profile_occasion_overrides ( -- per-profile include/exclude
  profile_id uuid references profiles(id) on delete cascade,
  occasion_id uuid references occasions(id) on delete cascade,
  include boolean not null,
  primary key (profile_id, occasion_id)
);
```

## 0003_content — photos, templates, posts, revisions, approvals, exports

```sql
create type photo_status as enum ('pending','approved','retired');
create type photo_source as enum ('console','pwa','whatsapp');
create type post_kind as enum ('occasion','recap','request');  -- 'request' reserved for ad-hoc posts (Phase 2); don't build UI for it yet
create type post_status as enum ('draft','approved','shared','skipped','published');
create type revision_source as enum ('template','ai','user');
create type channel as enum ('pwa','whatsapp','console','system');
create type export_kind as enum ('share_sheet','download','copy_caption','wa_forward_copy','user_marked_shared');

create table photos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  storage_path text not null,             -- bucket 'photos'
  width int, height int, sha256 text not null,
  status photo_status not null default 'pending',
  source photo_source not null,
  tags jsonb not null default '{}',       -- AI4 output
  quality real,                           -- 0..1
  approved_by uuid references auth.users(id), approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (profile_id, sha256)
);

create table templates (
  id text primary key,                    -- 'festival-diya-01'
  version int not null default 1,
  categories occasion_category[] not null,
  occasion_slugs text[],                  -- optional narrow match
  tone text not null,
  formats text[] not null default '{square,story}',
  spec jsonb not null,                    -- layout spec (07-poster-rendering.md)
  background_ai_generated boolean not null default false,
  active boolean not null default true
);

create table posts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  kind post_kind not null,
  occasion_id uuid references occasions(id),
  recap_id uuid,                          -- fk added in 0005
  local_date date not null,
  status post_status not null default 'draft',
  current_revision_id uuid,               -- fk added below
  rank real,                              -- AI1 score for brief ordering
  created_at timestamptz not null default now()
);
create unique index posts_one_per_occasion on posts(profile_id, occasion_id) where kind = 'occasion';  -- FR4

create table revisions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  n int not null,                         -- 1,2,3...
  headline text,                          -- short line on poster
  caption text not null,
  lang lang not null,
  template_id text not null references templates(id),
  template_version int not null,
  photo_id uuid references photos(id),
  poster_paths jsonb,                     -- {"square": "...png", "story": "...png"} bucket 'posters'
  render_status text not null default 'pending', -- pending|done|failed
  render_inputs_hash text,                -- hash(template_id,version,photo_id,headline,name,designation,label)
  source revision_source not null,
  parent_revision_id uuid references revisions(id),
  created_by uuid references auth.users(id),
  ai_meta jsonb not null default '{}',    -- models, prompt version, request text
  label_ai_generated boolean not null default false, -- FR12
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
  unique (revision_id)                    -- one approval per revision; re-approve is a no-op
);

create table export_events (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  revision_id uuid not null references revisions(id),
  kind export_kind not null,
  channel channel not null,
  ok boolean not null,
  error text,
  client_event_id text,                   -- idempotency from client
  user_id uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (client_event_id)
);

create table change_requests (           -- AI2 inputs
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  base_revision_id uuid not null references revisions(id),
  channel channel not null,
  text text,                              -- typed or transcribed
  audio_path text,                        -- bucket 'audio', deleted after transcription
  status text not null default 'queued',  -- queued|applied|rejected|failed
  result_revision_id uuid references revisions(id),
  interpretation jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table publications (              -- Phase 2 (Meta). Create table, do not use yet.
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references revisions(id),
  destination text not null, provider_post_id text, status text not null, created_at timestamptz default now()
);
```

Status rules (enforced in `core/`, tested):
- New revision → post status `draft` (approval is per revision).
- Approval of the **current** revision → post `approved`. Approval of a non-current revision is rejected.
- Successful `share_sheet`/`wa_forward_copy`/`user_marked_shared` on an approved current revision → `shared`.
  `download`/`copy_caption` record events but do not change status (AC3).
- `skipped` only by explicit user action; can be undone back to `draft`.

## 0004_channels — WhatsApp, push, device links

```sql
create table wa_contacts (
  e164 text primary key,
  profile_id uuid references profiles(id) on delete set null,
  user_id uuid references auth.users(id),
  last_inbound_at timestamptz,            -- 24h customer service window
  state text not null default 'idle',     -- conversation state (05-whatsapp.md)
  state_context jsonb not null default '{}',
  state_expires_at timestamptz,
  opted_in_at timestamptz
);

create table wa_messages (
  id uuid primary key default gen_random_uuid(),
  direction text not null,                -- in|out
  wamid text unique,
  e164 text not null,
  profile_id uuid references profiles(id),
  type text not null,
  purpose text,                           -- brief_notice, draft_card, final_poster, prompt, error
  ref_revision_id uuid references revisions(id),
  payload jsonb not null,                 -- redact nothing here but never log it
  status text,                            -- sent|delivered|read|failed (from status webhooks)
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

create table device_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,        -- sha256(token)
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
```

## 0005_ops — jobs, AI usage, recaps, compliance

```sql
create table jobs (
  id bigserial primary key,
  type text not null,
  key text not null unique,
  payload jsonb not null default '{}',
  status text not null default 'queued',  -- queued|running|retry|done|failed
  attempts int not null default 0,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index jobs_ready on jobs(status, run_after);

create table ai_usage (
  id bigserial primary key,
  profile_id uuid references profiles(id),
  task text not null,                     -- rank|caption|interpret|transcribe|tag|recap|compliance|style
  model text not null,
  input_tokens int, output_tokens int,
  est_cost_paise int not null,
  ok boolean not null,
  created_at timestamptz not null default now()
);

create table recaps (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  title text,
  photo_ids uuid[] not null,
  selected_photo_ids uuid[],
  press_note text,
  status text not null default 'queued',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table posts add constraint posts_recap_fk foreign key (recap_id) references recaps(id);

create table compliance_events (
  id bigserial primary key,
  revision_id uuid not null references revisions(id) on delete cascade,
  event text not null,                    -- rendered|ai_caption|ai_check|label_applied|approved|exported
  details jsonb not null default '{}',    -- template, models, flags, approver
  created_at timestamptz not null default now()
);
```

## 0006_rls

Enable RLS on every table above. Helper functions (`security definer`, `stable`, `search_path = public`):

```sql
create function is_org_member(p_org uuid) returns boolean ...;           -- any role in org_members
create function profile_access(p_profile uuid) returns profile_role ...; -- owner/editor/approver or
                                                                         -- 'editor' for org_admin/editor of the org
create function can_approve(p_profile uuid) returns boolean ...;         -- owner, approver, or editor with can_approve
```

Policies (summary — write them explicitly):
- `organizations`, `org_members`: select if member; write only `org_admin`.
- `profiles`: select if `profile_access(id) is not null`; update if editor/org_admin.
- `photos`, `posts`, `revisions`, `change_requests`, `export_events`, `recaps`: select if access to
  the profile; insert/update per role. `approvals`: insert only if `can_approve`.
- `occasions`, `regions`, `templates`: select for any authenticated user; write only via service role.
- `jobs`, `ai_usage`, `wa_*`, `device_links`, `compliance_events`: no client access (service role only),
  except `compliance_events` select for profile editors.
- `support` role users have **no** access to photos, revisions, captions or storage objects (FR, pilot support rule).

Write RLS tests (integration, against local Supabase) for: other-org editor, owner of another profile,
support user, anonymous.

## 0007_storage

Private buckets: `photos`, `posters`, `audio`, `assets` (template backgrounds; readable by
authenticated). Object path convention: `{profileId}/{entityId}/{file}`. Storage policies mirror table
access by parsing the first path segment as `profile_id`. Serve files only via signed URLs with
≤ 10 min expiry, created server-side after an access check. Delete `audio` objects after transcription.
