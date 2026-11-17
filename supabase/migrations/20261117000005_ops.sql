-- 0005_ops: jobs, AI usage, recaps, compliance
create table jobs (
  id bigserial primary key,
  type text not null,
  key text not null unique,
  payload jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued','running','retry','done','failed')),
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
  task text not null,
  model text not null,
  input_tokens int, output_tokens int,
  est_cost_paise int not null,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index ai_usage_profile_month on ai_usage(profile_id, created_at);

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
  event text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index compliance_events_rev on compliance_events(revision_id);
