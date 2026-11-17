-- 0006_rls: helper functions, integrity triggers, row level security (docs/03-data-model.md)
-- Profile isolation is enforced here and again in route handlers (CLAUDE.md hard rules).

-- ---------- helper functions (security definer, so policies never recurse) ----------
create function org_role_of(p_org uuid) returns member_role
language sql stable security definer set search_path = public as $$
  select role from org_members where org_id = p_org and user_id = auth.uid()
$$;

create function is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members where org_id = p_org and user_id = auth.uid())
$$;

create function profile_org(p_profile uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select org_id from profiles where id = p_profile
$$;

create function post_profile(p_post uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select profile_id from posts where id = p_post
$$;

create function revision_profile(p_revision uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select p.profile_id from revisions r join posts p on p.id = r.post_id where r.id = p_revision
$$;

-- Profile membership wins; otherwise org-level roles map: org_admin/editor -> editor, approver -> approver.
-- 'support' maps to null: support users never see profile content (docs/01 roles table).
create function profile_access(p_profile uuid) returns profile_role
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select pm.role from profile_members pm where pm.profile_id = p_profile and pm.user_id = auth.uid()),
    (select (case om.role
               when 'org_admin' then 'editor'
               when 'editor' then 'editor'
               when 'approver' then 'approver'
             end)::profile_role
       from profiles p
       join org_members om on om.org_id = p.org_id and om.user_id = auth.uid()
      where p.id = p_profile)
  )
$$;

-- Owner, approver, or an editor delegated with can_approve (docs/01: "approves on behalf where delegated").
create function can_approve(p_profile uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profile_members pm
     where pm.profile_id = p_profile and pm.user_id = auth.uid()
       and (pm.role in ('owner','approver') or (pm.role = 'editor' and pm.can_approve))
  ) or exists (
    select 1 from profiles p join org_members om on om.org_id = p.org_id and om.user_id = auth.uid()
     where p.id = p_profile and om.role = 'approver'
  )
$$;

-- For /api/me: every profile the caller can access, with their effective role.
create function my_profiles() returns table (id uuid, name_hi text, name_en text, role profile_role)
language sql stable security definer set search_path = public as $$
  select p.id, p.name_hi, p.name_en, profile_access(p.id)
    from profiles p
   where profile_access(p.id) is not null
   order by p.created_at
$$;

-- ---------- integrity triggers (apply to every role, including service role) ----------
-- Nothing is shared without an approval on the exact current revision (CLAUDE.md hard rule, CH4).
create function posts_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and (new.profile_id <> old.profile_id or new.kind <> old.kind
       or new.occasion_id is distinct from old.occasion_id) then
    raise exception 'post identity is immutable' using errcode = '23514';
  end if;
  if new.status in ('approved','shared','published') then
    if new.current_revision_id is null
       or not exists (select 1 from approvals where revision_id = new.current_revision_id) then
      raise exception 'post cannot be % without an approval on its current revision', new.status
        using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger posts_guard before insert or update on posts
  for each row execute function posts_guard();

-- Approval only on the post's current revision (stale approvals rejected).
create function approvals_guard() returns trigger language plpgsql as $$
begin
  if not exists (
    select 1 from revisions r join posts p on p.id = r.post_id
     where r.id = new.revision_id and p.current_revision_id = new.revision_id
  ) then
    raise exception 'stale revision: approval must target the current revision' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger approvals_guard before insert on approvals
  for each row execute function approvals_guard();

-- Approved content must not change underneath an approval: edits create a new revision (FR6).
create function revisions_immutable() returns trigger language plpgsql as $$
begin
  if new.post_id <> old.post_id or new.n <> old.n
     or new.headline is distinct from old.headline or new.caption <> old.caption
     or new.lang <> old.lang or new.template_id <> old.template_id
     or new.template_version <> old.template_version or new.photo_id is distinct from old.photo_id then
    raise exception 'revision content is immutable; create a new revision' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger revisions_immutable before update on revisions
  for each row execute function revisions_immutable();

create function profiles_org_immutable() returns trigger language plpgsql as $$
begin
  if new.org_id <> old.org_id then
    raise exception 'profile org is immutable' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger profiles_org_immutable before update on profiles
  for each row execute function profiles_org_immutable();

-- ---------- enable RLS everywhere ----------
alter table organizations enable row level security;
alter table org_members enable row level security;
alter table regions enable row level security;
alter table profiles enable row level security;
alter table profile_members enable row level security;
alter table occasions enable row level security;
alter table profile_occasion_overrides enable row level security;
alter table photos enable row level security;
alter table templates enable row level security;
alter table posts enable row level security;
alter table revisions enable row level security;
alter table approvals enable row level security;
alter table export_events enable row level security;
alter table change_requests enable row level security;
alter table publications enable row level security;
alter table wa_contacts enable row level security;
alter table wa_messages enable row level security;
alter table push_subscriptions enable row level security;
alter table device_links enable row level security;
alter table jobs enable row level security;
alter table ai_usage enable row level security;
alter table recaps enable row level security;
alter table compliance_events enable row level security;

-- ---------- policies (all `to authenticated`; anon gets nothing) ----------
create policy organizations_select on organizations for select to authenticated using (is_org_member(id));
create policy organizations_update on organizations for update to authenticated
  using (org_role_of(id) = 'org_admin') with check (org_role_of(id) = 'org_admin');

create policy org_members_select on org_members for select to authenticated using (is_org_member(org_id));
create policy org_members_write on org_members for all to authenticated
  using (org_role_of(org_id) = 'org_admin') with check (org_role_of(org_id) = 'org_admin');

-- reference data: readable by any signed-in user; written only via service role
create policy regions_select on regions for select to authenticated using (true);
create policy templates_select on templates for select to authenticated using (true);
create policy occasions_select on occasions for select to authenticated using (true);

create policy profiles_select on profiles for select to authenticated using (profile_access(id) is not null);
create policy profiles_insert on profiles for insert to authenticated
  with check (org_role_of(org_id) in ('org_admin','editor'));
create policy profiles_update on profiles for update to authenticated
  using (profile_access(id) = 'editor') with check (profile_access(id) = 'editor');
create policy profiles_delete on profiles for delete to authenticated using (org_role_of(org_id) = 'org_admin');

create policy profile_members_select on profile_members for select to authenticated
  using (user_id = auth.uid() or profile_access(profile_id) = 'editor');
create policy profile_members_write on profile_members for all to authenticated
  using (org_role_of(profile_org(profile_id)) = 'org_admin')
  with check (org_role_of(profile_org(profile_id)) = 'org_admin');

create policy overrides_select on profile_occasion_overrides for select to authenticated
  using (profile_access(profile_id) is not null);
create policy overrides_write on profile_occasion_overrides for all to authenticated
  using (profile_access(profile_id) = 'editor') with check (profile_access(profile_id) = 'editor');

create policy photos_select on photos for select to authenticated using (profile_access(profile_id) is not null);
create policy photos_insert on photos for insert to authenticated
  with check (profile_access(profile_id) in ('owner','editor'));
create policy photos_update on photos for update to authenticated
  using (profile_access(profile_id) in ('owner','editor'))
  with check (profile_access(profile_id) in ('owner','editor'));
create policy photos_delete on photos for delete to authenticated using (profile_access(profile_id) = 'editor');

create policy posts_select on posts for select to authenticated using (profile_access(profile_id) is not null);
create policy posts_insert on posts for insert to authenticated with check (profile_access(profile_id) = 'editor');
create policy posts_update on posts for update to authenticated
  using (profile_access(profile_id) in ('owner','editor','approver'))
  with check (profile_access(profile_id) in ('owner','editor','approver'));

create policy revisions_select on revisions for select to authenticated
  using (profile_access(post_profile(post_id)) is not null);
create policy revisions_insert on revisions for insert to authenticated
  with check (profile_access(post_profile(post_id)) in ('owner','editor'));

create policy approvals_select on approvals for select to authenticated
  using (profile_access(revision_profile(revision_id)) is not null);
create policy approvals_insert on approvals for insert to authenticated
  with check (user_id = auth.uid() and can_approve(revision_profile(revision_id)));

create policy export_events_select on export_events for select to authenticated
  using (profile_access(post_profile(post_id)) is not null);
create policy export_events_insert on export_events for insert to authenticated
  with check (
    user_id = auth.uid()
    and profile_access(post_profile(post_id)) is not null
    and revision_profile(revision_id) = post_profile(post_id)
  );

create policy change_requests_select on change_requests for select to authenticated
  using (profile_access(post_profile(post_id)) is not null);
create policy change_requests_insert on change_requests for insert to authenticated
  with check (created_by = auth.uid() and profile_access(post_profile(post_id)) in ('owner','editor'));

create policy recaps_select on recaps for select to authenticated using (profile_access(profile_id) is not null);
create policy recaps_insert on recaps for insert to authenticated
  with check (profile_access(profile_id) in ('owner','editor'));
create policy recaps_update on recaps for update to authenticated
  using (profile_access(profile_id) = 'editor') with check (profile_access(profile_id) = 'editor');

create policy compliance_select on compliance_events for select to authenticated
  using (profile_access(revision_profile(revision_id)) = 'editor');

create policy push_own on push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Server-only tables (RLS on, no policies) and no table privileges for client roles at all.
revoke all on jobs, ai_usage, wa_contacts, wa_messages, device_links, publications from anon, authenticated;

-- ---------- privileges ----------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke execute on functions from public, anon;
-- trigger functions are never called directly
revoke execute on function posts_guard(), approvals_guard(), revisions_immutable(), profiles_org_immutable()
  from authenticated;
grant execute on function org_role_of(uuid), is_org_member(uuid), profile_org(uuid), post_profile(uuid),
  revision_profile(uuid), profile_access(uuid), can_approve(uuid), my_profiles() to authenticated;
