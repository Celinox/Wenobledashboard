-- ============================================================
-- 0048_finance_monthly_summary.sql
-- Finance — Phase 2 du chantier cockpit : agrégation mensuelle calculée
-- côté serveur (jamais un téléchargement de toutes les transactions pour
-- recalculer côté navigateur, cf. §31 du chantier).
--
-- N'invente aucune donnée : reflète uniquement les transactions réellement
-- présentes dans finance_transactions (elles-mêmes limitées à ce que la
-- synchronisation Qonto a effectivement récupéré — voir la note sur
-- fetchQontoTransactions dans le plan de cette phase).
-- ============================================================

create or replace function public.finance_monthly_summary(p_workspace_id uuid, p_from date, p_to date)
returns table (
  month date,
  revenue numeric,
  expenses numeric,
  fixed_expenses numeric,
  variable_expenses numeric,
  ebitda numeric,
  to_review_count bigint
)
language sql
stable
as $$
  select
    date_trunc('month', t.occurred_at)::date as month,
    coalesce(sum(case when t.direction = 'credit' then t.amount else 0 end), 0) as revenue,
    coalesce(sum(case when t.direction = 'debit' then t.amount else 0 end), 0) as expenses,
    coalesce(sum(case when t.direction = 'debit' and t.charge_type = 'fixed' then t.amount else 0 end), 0) as fixed_expenses,
    coalesce(sum(case when t.direction = 'debit' and t.charge_type = 'variable' then t.amount else 0 end), 0) as variable_expenses,
    coalesce(sum(case when c.ebitda_treatment = 'included' then (case when t.direction = 'credit' then t.amount else -t.amount end) else 0 end), 0) as ebitda,
    count(*) filter (where t.needs_review) as to_review_count
  from public.finance_transactions t
  left join public.finance_categories c on c.id = t.category_id
  where t.workspace_id = p_workspace_id
    and t.occurred_at >= p_from
    and t.occurred_at < p_to
  group by 1
  order by 1;
$$;
