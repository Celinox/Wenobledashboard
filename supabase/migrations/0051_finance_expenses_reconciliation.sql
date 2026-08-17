-- ============================================================
-- 0051_finance_expenses_reconciliation.sql
-- Correction structurelle Finance (Phase C2) : finance_expenses n'est plus
-- "la liste des charges" mais la liste des échéances/factures ATTENDUES,
-- pas encore rapprochées d'un mouvement bancaire réel. La colonne
-- transaction_id existait déjà (migration 0030) mais n'était jamais
-- utilisée — reconciled_at rend explicite le moment où le rapprochement a
-- eu lieu (une échéance avec transaction_id renseigné mais reconciled_at
-- nul n'est pas censé exister ; les deux sont posés ensemble par le code).
-- ============================================================

alter table public.finance_expenses
  add column if not exists reconciled_at timestamptz;

create index if not exists idx_finance_expenses_unreconciled
  on public.finance_expenses(workspace_id, due_date)
  where reconciled_at is null;
