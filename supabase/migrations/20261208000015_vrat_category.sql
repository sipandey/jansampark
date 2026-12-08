-- D-032: tithi observances (Ekadashi, Purnima, Amavasya) get their own category so owners can turn them on or off.
alter type occasion_category add value if not exists 'vrat';

-- New profiles take them by default; profiles that already take festivals get them too. Nothing is drafted until a
-- human verifies each computed date (D-008), so this changes no post by itself.
alter table profiles
  alter column occasion_categories set default '{festival,national,commemoration,local,vrat}';
update profiles
  set occasion_categories = array_append(occasion_categories, 'vrat')
  where 'festival' = any(occasion_categories) and not ('vrat' = any(occasion_categories));
