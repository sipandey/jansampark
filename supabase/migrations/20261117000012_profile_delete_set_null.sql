-- 0012: offboarding a profile must not be blocked by cost or message records, and those records
-- should survive it (accounting, audit). Detach them instead of blocking or cascading.
alter table ai_usage drop constraint ai_usage_profile_id_fkey;
alter table ai_usage add constraint ai_usage_profile_id_fkey foreign key (profile_id) references profiles(id) on delete set null;
alter table wa_messages drop constraint wa_messages_profile_id_fkey;
alter table wa_messages add constraint wa_messages_profile_id_fkey foreign key (profile_id) references profiles(id) on delete set null;
