-- ============================================================
-- 0040_sales_pipeline_missing_stages.sql
-- Le pipeline Pipedrive fusionné dans la 0039 ("VENTE - Rendez vous
-- commerciaux engagés") avait 5 étapes : R1, No-show, R2, R3, À Relancer.
-- La vraie pipeline Vente Wenoble n'avait que R1/R2/R3 — "No show" et
-- "À Relancer" manquaient, donc la 0039 avait forcé les 37 affaires
-- ouvertes en R1 par défaut, ce qui a fait disparaître leur étape réelle.
--
-- Ce script :
-- 1. Ajoute les deux étapes manquantes (No show juste après R1, À Relancer
--    juste après R3), avec des positions calculées par rapport aux étapes
--    déjà en place (indexation fractionnaire, jamais de renumérotation).
-- 2. Replace chacune des 37 affaires ouvertes dans sa vraie étape d'origine
--    (retrouvée via son pipedrive_deal_id, la seule trace fiable puisque la
--    0039 avait déjà écrasé stage_id vers R1 pour toutes).
-- ============================================================

do $$
declare
  v_sales_pipeline_id uuid;
  v_r1_id uuid;
  v_r1_pos double precision;
  v_next_after_r1_pos double precision;
  v_no_show_pos double precision;
  v_no_show_id uuid;
  v_r3_id uuid;
  v_r3_pos double precision;
  v_next_after_r3_pos double precision;
  v_a_relancer_pos double precision;
  v_a_relancer_id uuid;
  v_r2_id uuid;
begin
  select id into v_sales_pipeline_id from public.pipelines where is_locked = true limit 1;
  if v_sales_pipeline_id is null then
    raise notice 'Aucune pipeline Vente verrouillée trouvée, script ignoré.';
    return;
  end if;

  select id, position into v_r1_id, v_r1_pos
    from public.pipeline_stages where pipeline_id = v_sales_pipeline_id and key = 'r1' limit 1;
  select id into v_r2_id
    from public.pipeline_stages where pipeline_id = v_sales_pipeline_id and key = 'r2' limit 1;
  select id, position into v_r3_id, v_r3_pos
    from public.pipeline_stages where pipeline_id = v_sales_pipeline_id and key = 'r3' limit 1;

  if v_r1_id is null or v_r3_id is null then
    raise notice 'Étapes R1/R3 introuvables dans la pipeline Vente, script ignoré.';
    return;
  end if;

  -- "No show" existe peut-être déjà si ce script est relancé.
  select id into v_no_show_id
    from public.pipeline_stages where pipeline_id = v_sales_pipeline_id and key = 'no_show';
  if v_no_show_id is null then
    select min(position) into v_next_after_r1_pos
      from public.pipeline_stages where pipeline_id = v_sales_pipeline_id and position > v_r1_pos;
    v_no_show_pos := v_r1_pos + coalesce(v_next_after_r1_pos - v_r1_pos, 1) / 2;
    insert into public.pipeline_stages (pipeline_id, name, position, is_locked, key)
    values (v_sales_pipeline_id, 'No show', v_no_show_pos, true, 'no_show')
    returning id into v_no_show_id;
  end if;

  select id into v_a_relancer_id
    from public.pipeline_stages where pipeline_id = v_sales_pipeline_id and key = 'a_relancer';
  if v_a_relancer_id is null then
    select min(position) into v_next_after_r3_pos
      from public.pipeline_stages where pipeline_id = v_sales_pipeline_id and position > v_r3_pos;
    v_a_relancer_pos := v_r3_pos + coalesce(v_next_after_r3_pos - v_r3_pos, 1) / 2;
    insert into public.pipeline_stages (pipeline_id, name, position, is_locked, key)
    values (v_sales_pipeline_id, 'À Relancer', v_a_relancer_pos, true, 'a_relancer')
    returning id into v_a_relancer_id;
  end if;

  -- Replace chaque affaire ouverte importée dans sa vraie étape d'origine
  -- (mapping figé, issu du dump Pipedrive local : pipedrive_deal_id -> étape).
  update public.deals set stage_id = v_no_show_id, sales_stage_id = v_no_show_id
    where pipedrive_deal_id in (3942) and sales_status = 'open' and current_phase = 'sales';
  update public.deals set stage_id = v_r3_id, sales_stage_id = v_r3_id
    where pipedrive_deal_id in (3953, 4813, 4913, 4915, 6631) and sales_status = 'open' and current_phase = 'sales';
  update public.deals set stage_id = v_a_relancer_id, sales_stage_id = v_a_relancer_id
    where pipedrive_deal_id in (
      4034, 4073, 4195, 4326, 4827, 4841, 4876, 4892, 4893, 4896, 4897, 4907,
      4912, 4914, 4944, 4946, 6546, 6636
    ) and sales_status = 'open' and current_phase = 'sales';
  update public.deals set stage_id = v_r1_id, sales_stage_id = v_r1_id
    where pipedrive_deal_id in (4282, 4894, 4959, 6535, 6552, 6693, 7125, 7126)
      and sales_status = 'open' and current_phase = 'sales';
  if v_r2_id is not null then
    update public.deals set stage_id = v_r2_id, sales_stage_id = v_r2_id
      where pipedrive_deal_id in (4820, 4968, 6479, 6713, 7124) and sales_status = 'open' and current_phase = 'sales';
  end if;
end $$;
