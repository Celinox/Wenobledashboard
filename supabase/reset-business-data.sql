-- Purge des données métier — garde les utilisateurs et la configuration.
--
-- GARDÉ (non touché) :
--   - auth.users / profiles (comptes utilisateurs)
--   - workspaces, workspace_members, workspace_invitations
--   - workspace_integrations, integration_providers, integration_secrets,
--     integration_capabilities (connexions Fireflies/Qonto/... configurées)
--   - pipelines, pipeline_stages, sources (structure CRM/Ventes)
--   - permissions, workspace_roles, workspace_role_permissions,
--     workspace_teams, workspace_team_members (RBAC)
--   - productivity_boards, productivity_categories,
--     productivity_board_permissions, productivity_board_pins
--   - calendars, calendar_permissions, calendar_user_preferences,
--     external_calendar_connections, external_calendars
--   - finance_categories, finance_bank_accounts
--   - client_project_templates, client_project_custom_fields (définitions
--     réutilisables — les valeurs par projet, elles, sont vidées)
--
-- VIDÉ (toutes les données créées par l'usage) :
--   CRM/Ventes : prospects, companies, deals et tout leur historique
--   (activités, notes, commentaires, tâches liées, emails, réunions
--   Fireflies, transitions de pipeline)
--   Abonnements/Paiements : anciens et nouveaux modèles, historique,
--   relances, corrections
--   Projets internes et clients : projets, tâches, jalons, blocages,
--   commentaires, documents, portail client, activité
--   Productivity : tâches, sessions de temps, clôtures
--   Calendrier : événements, participants, rappels, liens externes
--   Finance : transactions, pièces jointes, dépenses
--   Logs : intégrations, audit RBAC, permissions ponctuelles par ressource
--
-- Irréversible sauf backup Supabase. Transaction unique : tout ou rien.

begin;

truncate table
  -- CRM / Ventes
  prospects,
  companies,
  deals,
  deal_collaborators,
  deal_stage_transitions,
  prospect_emails,
  communication_emails,
  communication_meetings,
  activities,
  notes,
  comments,
  tasks,
  revenue_objectives,

  -- Abonnements / Paiements (ancien modèle + nouveau)
  subscriptions,
  subscription_amount_history,
  installments_legacy,
  payments_legacy,
  payment_plans,
  payment_installments,
  payments,
  payment_allocations,
  payment_corrections,
  payment_reminders,

  -- Projets internes
  internal_projects,
  internal_project_members,
  internal_tasks,
  internal_activity_logs,

  -- Projets clients + portail
  client_projects,
  client_project_members,
  client_project_sections,
  client_project_tasks,
  client_project_documents,
  client_project_activity_logs,
  client_project_milestones,
  client_project_milestone_tasks,
  client_project_task_dependencies,
  client_project_blockers,
  client_project_task_comments,
  client_project_task_members,
  client_project_task_custom_values,
  client_project_portal_members,
  client_project_portals,
  client_project_timeline_events,
  client_project_approvals,
  client_project_approval_responses,

  -- Productivity
  productivity_tasks,
  productivity_time_entries,
  productivity_time_entry_pauses,
  productivity_time_entry_audit_logs,
  productivity_task_closures,

  -- Calendrier
  calendar_events,
  calendar_event_attendees,
  calendar_event_reminders,
  calendar_event_external_links,

  -- Finance
  finance_transactions,
  finance_transaction_attachments,
  finance_expenses,

  -- Logs / permissions ponctuelles (deviennent orphelins une fois les
  -- ressources qu'ils référencent supprimées)
  integration_logs,
  integration_oauth_states,
  permission_audit_logs,
  resource_permissions
cascade;

commit;
