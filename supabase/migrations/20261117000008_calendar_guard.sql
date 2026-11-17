-- 0008_calendar_guard: FR2 / AC4 made structural. Only a verified occasion can have an active post.

alter table occasions add constraint occasions_held_needs_reason
  check (status <> 'held' or hold_reason is not null);
alter table occasions add constraint occasions_verified_is_stamped
  check (status <> 'verified' or verified_at is not null);

create or replace function posts_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and (new.profile_id <> old.profile_id or new.kind <> old.kind
       or new.occasion_id is distinct from old.occasion_id) then
    raise exception 'post identity is immutable' using errcode = '23514';
  end if;

  -- FR2, AC4: an occasion post may only enter draft/approved/shared/published while its occasion is verified.
  if new.kind = 'occasion'
     and new.status in ('draft','approved','shared','published')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    if not exists (select 1 from occasions where id = new.occasion_id and status = 'verified') then
      raise exception 'occasion is not verified; no drafts or approvals allowed' using errcode = '23514';
    end if;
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
