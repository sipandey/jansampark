-- 0009_deferred_fks: deleting a profile or org must work even when revisions reference photos, other
-- revisions or posts. Cascades fire in no guaranteed order, so these references are checked at commit
-- instead of mid-cascade. Direct deletes of a referenced row are still rejected at commit.
alter table revisions alter constraint revisions_photo_id_fkey deferrable initially deferred;
alter table revisions alter constraint revisions_parent_revision_id_fkey deferrable initially deferred;
alter table posts alter constraint posts_current_rev_fk deferrable initially deferred;
alter table export_events alter constraint export_events_revision_id_fkey deferrable initially deferred;
alter table change_requests alter constraint change_requests_base_revision_id_fkey deferrable initially deferred;
alter table change_requests alter constraint change_requests_result_revision_id_fkey deferrable initially deferred;
alter table publications alter constraint publications_revision_id_fkey deferrable initially deferred;
alter table wa_messages alter constraint wa_messages_ref_revision_id_fkey deferrable initially deferred;
