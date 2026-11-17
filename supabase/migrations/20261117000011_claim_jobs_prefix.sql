-- 0011: claim_jobs can be limited to a key prefix. Production passes null (all jobs); integration tests use
-- it so parallel test files never run each other's jobs.
drop function claim_jobs(int, timestamptz, interval);

create function claim_jobs(
  p_limit int,
  p_now timestamptz default now(),
  p_stale interval default interval '10 minutes',
  p_key_prefix text default null
)
returns setof jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with picked as (
    select id from jobs
     where ((status in ('queued','retry') and run_after <= p_now)
        or (status = 'running' and locked_at < p_now - p_stale))
       and (p_key_prefix is null or starts_with(key, p_key_prefix))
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

revoke execute on function claim_jobs(int, timestamptz, interval, text) from public, anon, authenticated;
grant execute on function claim_jobs(int, timestamptz, interval, text) to service_role;
