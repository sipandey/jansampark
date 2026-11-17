-- 0010: job claiming (FOR UPDATE SKIP LOCKED, docs/02) and a user-parameterised approval check.

-- Claims up to p_limit ready jobs. Also reclaims jobs stuck in 'running' (crashed worker) after p_stale.
create function claim_jobs(p_limit int, p_now timestamptz default now(), p_stale interval default interval '10 minutes')
returns setof jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with picked as (
    select id from jobs
     where (status in ('queued','retry') and run_after <= p_now)
        or (status = 'running' and locked_at < p_now - p_stale)
     order by run_after, id
     limit p_limit
     for update skip locked
  )
  update jobs j
     set status = 'running', locked_at = p_now, attempts = j.attempts + 1
    from picked
   where j.id = picked.id
  returning j.*;
end $$;

revoke execute on function claim_jobs(int, timestamptz, interval) from public, anon, authenticated;
grant execute on function claim_jobs(int, timestamptz, interval) to service_role;

-- Same rule as can_approve(), for a given user. Lets the server approve on behalf of a user who is not
-- holding a session (WhatsApp, CH4) with exactly the RLS rule: owner, approver, or delegated editor.
create function can_approve_as(p_user uuid, p_profile uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profile_members pm
     where pm.profile_id = p_profile and pm.user_id = p_user
       and (pm.role in ('owner','approver') or (pm.role = 'editor' and pm.can_approve))
  ) or exists (
    select 1 from profiles p join org_members om on om.org_id = p.org_id and om.user_id = p_user
     where p.id = p_profile and om.role = 'approver'
  )
$$;
revoke execute on function can_approve_as(uuid, uuid) from public, anon, authenticated;
grant execute on function can_approve_as(uuid, uuid) to service_role;

create or replace function can_approve(p_profile uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_approve_as(auth.uid(), p_profile)
$$;
