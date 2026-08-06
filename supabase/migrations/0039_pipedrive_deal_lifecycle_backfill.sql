-- ============================================================
-- 0039_pipedrive_deal_lifecycle_backfill.sql
-- Les affaires importées de Pipedrive (migrations 0037/0038) ont un `status`
-- gagné/perdu correct, mais l'import n'a jamais renseigné les colonnes
-- current_phase/crm_status/sales_status ajoutées par la migration 0036 —
-- elles restaient donc invisibles dans les deux Historique (CRM et Vente).
--
-- Deux cas, selon le pipeline Pipedrive d'origine :
-- 1. Pipeline "VENTE - Rendez vous commerciaux engagés" (pipedrive_pipeline_id
--    = 1) : fusionnée dans la vraie pipeline Vente Wenoble (verrouillée) —
--    les affaires ouvertes entrent en étape d'entrée (R1), les gagnées/perdues
--    sont classées dans l'Historique Vente (sales_status) et physiquement
--    déplacées vers les étapes terminales Gagné/Perdu de cette pipeline.
-- 2. Toutes les autres pipelines CRM importées (Phoning, Nurturing,
--    Outbound...) : les gagnées/perdues restent des affaires CRM, classées
--    dans l'Historique CRM (crm_status), sans jamais toucher au pipeline
--    Vente ni à ses statistiques de conversion. Les gagnées y utilisent
--    current_phase="closed" (valeur prévue par le check de la 0036 mais
--    jamais utilisée jusqu'ici) puisqu'une victoire CRM "normale" quitte
--    toujours la phase crm via un vrai transfert vers Vente — ce qui ne
--    s'applique pas à ces affaires historiques.
--
-- Toute la logique tient dans un seul bloc PL/pgSQL (une unique instruction,
-- une unique transaction) : contrairement à un enchaînement de plusieurs
-- requêtes top-level, ça survit sans problème au pooler de connexions de
-- Supabase (une v1 en plusieurs statements + table temporaire s'est déjà
-- exécutée "avec succès" sans rien modifier, la table temporaire ayant été
-- vidée entre deux statements par le pooler).
--
-- Filtré sur current_phase = 'crm' (valeur par défaut jamais modifiée pour
-- ces lignes) : ré-exécuter ce script ne touche plus les affaires déjà
-- traitées, donc sans effet de bord en cas de second run.
-- ============================================================

do $$
declare
  v_sales_pipeline_id uuid;
  v_r1_stage_id uuid;
  v_won_stage_id uuid;
  v_lost_stage_id uuid;
  v_vente_deal_ids uuid[];
begin
  select array_agg(d.id) into v_vente_deal_ids
  from public.deals d
  join public.pipeline_stages ps on ps.id = d.stage_id
  join public.pipelines p on p.id = ps.pipeline_id
  where p.pipedrive_pipeline_id = 1
    and d.pipedrive_deal_id is not null;

  v_vente_deal_ids := coalesce(v_vente_deal_ids, array[]::uuid[]);

  select id into v_sales_pipeline_id from public.pipelines where is_locked = true limit 1;

  if v_sales_pipeline_id is not null then
    select id into v_r1_stage_id from public.pipeline_stages
      where pipeline_id = v_sales_pipeline_id and entry_stage limit 1;
    select id into v_won_stage_id from public.pipeline_stages
      where pipeline_id = v_sales_pipeline_id and key = 'won' limit 1;
    select id into v_lost_stage_id from public.pipeline_stages
      where pipeline_id = v_sales_pipeline_id and key = 'lost' limit 1;

    if v_r1_stage_id is not null then
      update public.deals d
      set current_phase = 'sales',
          sales_pipeline_id = v_sales_pipeline_id,
          sales_stage_id = v_r1_stage_id,
          stage_id = v_r1_stage_id,
          sales_status = 'open'
      where d.status = 'open'
        and d.current_phase = 'crm'
        and d.id = any(v_vente_deal_ids);
    end if;

    if v_won_stage_id is not null then
      update public.deals d
      set current_phase = 'sales',
          sales_pipeline_id = v_sales_pipeline_id,
          sales_stage_id = v_won_stage_id,
          stage_id = v_won_stage_id,
          sales_status = 'won',
          sales_closed_at = coalesce(d.won_at, d.created_at)
      where d.status = 'won'
        and d.current_phase = 'crm'
        and d.id = any(v_vente_deal_ids);
    end if;

    if v_lost_stage_id is not null then
      update public.deals d
      set current_phase = 'sales',
          sales_pipeline_id = v_sales_pipeline_id,
          sales_stage_id = v_lost_stage_id,
          stage_id = v_lost_stage_id,
          sales_status = 'lost',
          sales_closed_at = coalesce(d.lost_at, d.created_at)
      where d.status = 'lost'
        and d.current_phase = 'crm'
        and d.id = any(v_vente_deal_ids);
    end if;
  else
    raise notice 'Aucune pipeline Vente verrouillée trouvée, fusion ignorée (backfill CRM seul appliqué).';
  end if;

  update public.deals d
  set crm_status = 'lost',
      crm_closed_at = coalesce(d.lost_at, d.created_at),
      crm_last_stage_id = d.stage_id
  where d.pipedrive_deal_id is not null
    and d.status = 'lost'
    and d.current_phase = 'crm'
    and not (d.id = any(v_vente_deal_ids));

  update public.deals d
  set crm_status = 'won',
      current_phase = 'closed',
      crm_closed_at = coalesce(d.won_at, d.created_at),
      crm_last_stage_id = d.stage_id
  where d.pipedrive_deal_id is not null
    and d.status = 'won'
    and d.current_phase = 'crm'
    and not (d.id = any(v_vente_deal_ids));
end $$;
