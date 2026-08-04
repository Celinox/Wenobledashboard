-- ============================================================
-- 0002_backfill_profiles.sql
-- Synchronise les utilisateurs déjà existants (créés avant 0001) vers public.profiles.
-- À exécuter une seule fois dans le SQL Editor du dashboard Supabase.
-- ============================================================
insert into public.profiles (id, full_name, avatar_url, email)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'full_name', u.email),
  u.raw_user_meta_data->>'avatar_url',
  u.email
from auth.users u
on conflict (id) do update set email = excluded.email;
