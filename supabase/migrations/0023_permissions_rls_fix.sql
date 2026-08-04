-- ============================================================
-- 0023_permissions_rls_fix.sql
-- Correctif : 0022 a oublié d'activer RLS + la policy permissive sur la
-- table `permissions` (contrairement à toutes les autres tables RBAC).
-- Ce projet active RLS par défaut sur les nouvelles tables ; sans policy
-- explicite, PostgREST refuse silencieusement toute lecture (même pour un
-- propriétaire de workspace) — d'où "PERMISSION_NOT_GRANTED" pour tout le
-- monde alors que workspace_role_permissions était correctement peuplée.
-- ============================================================

alter table public.permissions enable row level security;

drop policy if exists "permissions_all_authenticated" on public.permissions;
create policy "permissions_all_authenticated" on public.permissions
  for all to authenticated using (true) with check (true);
