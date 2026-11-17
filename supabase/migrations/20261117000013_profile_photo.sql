-- M10: the owner's chosen profile picture (set from WhatsApp or the app). Additive and nullable. The photo must still be
-- `approved` before any poster uses it (hard rule), which is enforced where posters are built, not here.
alter table profiles add column profile_photo_id uuid references photos(id) on delete set null;
