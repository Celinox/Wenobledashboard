# AUDIT COMPLET — MODULE « PROJETS CLIENTS »

**Méthode** : audit statique exhaustif du code (5 agents de lecture seule en parallèle), aucune modification apportée, aucune migration, aucun refactor. **Limite à connaître** : cet environnement n'a pas d'accès navigateur fonctionnel (restriction OS confirmée à plusieurs reprises) — tout ce qui nécessite une exécution live réelle (F5/persistance, drag-and-drop en direct, conflit à deux utilisateurs, rendu visuel dark mode/responsive, comptes QA Client A/B en direct) **n'a pas pu être testé en conditions réelles**. Ces points sont analysés au niveau du code (state React, appels réseau, requêtes SQL) et signalés comme tels — pas comme des tests live effectués.

---

## 1 — Résumé exécutif

Le module Projets Clients est **fonctionnellement riche et globalement bien construit** sur sa partie cœur (hiérarchie de tâches, dépendances avec détection de cycles, upload de fichiers sécurisé, visibilité client opt-in bien pensée), mais souffre de **deux failles de sécurité P0 réelles** (IDOR côté portail), d'une **absence quasi totale de permissions granulaires** (46 server actions, une seule vérifie un rôle métier), et d'un **fossé béant avec le nouvel Audit Log universel** (zéro instrumentation). Plusieurs fonctionnalités existent en base et côté serveur sans jamais être branchées à l'UI (renommer/supprimer une section, éditer un jalon, colonnes personnalisées en liste) — du code mort fonctionnel, pas des bugs actifs. Le module duplique une bonne partie de l'architecture de Projets Internes sans jamais avoir été unifié.

## 2 — Architecture actuelle

Chemin de code réel (fichier:ligne) :

1. **Création** — `project-form.tsx` → `createClientProject` (`src/lib/client-projects/actions.ts:114-168`) : validation (nom/client/responsable requis), insert `client_projects`, statut forcé `to_start`, `logActivity`.
2. **Membres** — `client_project_members` existe en DB mais **n'est jamais peuplé par `createClientProject`** ; le responsable unique (`project_owner_user_id`) est une colonne à part.
3. **Sections** — `createProjectSection` (`actions.ts:280-311`) → `client_project_sections`.
4. **Tâches/sous-tâches** — `createClientProjectTask` (`actions.ts:369-426`), profondeur calculée et plafonnée à 3 niveaux (0/1/2), reparentage délégué au moteur partagé `src/lib/task-hierarchy/reparent.ts` (commun avec Projets Internes).
5. **Documents** — lien externe (`addProjectDocument`) ou upload réel Storage (`uploadTaskDocument`, bucket `client-project-files`).
6. **Jalons** — `createMilestone` (`actions.ts:965-1008`), liaison many-to-many aux tâches via `client_project_milestone_tasks`.
7. **Commentaires** — `addTaskComment` (`actions.ts:1442-1496`) → `client_project_task_comments`.
8. **Vue Client** — module distinct (`src/lib/portal/**`), lit **les mêmes tables** via des colonnes de visibilité (`client_visibility`/`publication_status`), pas de duplication de données.

L'orchestration de lecture de la fiche projet (`projets/[id]/page.tsx:36-62`) fait 10 requêtes parallèles internes + 7 requêtes portail conditionnelles.

## 3 — Fonctionnalités existantes (inventaire exhaustif)

| Fonctionnalité | Présente | Frontend | Backend | DB | Fonctionne réellement | Problème |
|---|---|---|---|---|---|---|
| Créer un projet | OUI | ✅ | ✅ | ✅ | OUI | Aucun champ pour lier deal/proposal/quote/template malgré colonnes existantes |
| Éditer un projet | OUI | ✅ | ✅ | ✅ | OUI | — |
| Statut projet (10 valeurs) | OUI | ✅ | ✅ | ✅ | OUI | Transitions libres, aucune règle de cohérence (draft→archived direct possible) |
| Archivage projet | OUI | ✅ | ✅ | ✅ | OUI | Deux mécanismes indépendants (`status='archived'` et `archived_at`) non unifiés |
| Progression (%) | OUI | ✅ | ✅ | ✅ | PARTIEL | Formule simple `done/total actif`, poids égal quel que soit `weight`/profondeur (colonne `weight` inutilisée) |
| Statut "à risque" | OUI (valeur) | ✅ | — | ✅ | PARTIEL | 100% manuel, aucun calcul automatique malgré des indicateurs de risque déjà calculés en Vue d'ensemble |
| Membres projet (table dédiée) | OUI (DB) | — | — | ✅ | NON | `client_project_members` jamais peuplée par le flux de création |
| Sections — créer | OUI | ✅ | ✅ | ✅ | OUI | — |
| Sections — renommer | PARTIEL | ❌ | ✅ | ✅ | **NON UTILISABLE** | `renameProjectSection` existe, jamais appelée par l'UI |
| Sections — supprimer | PARTIEL | ❌ | ✅ | ✅ | **NON UTILISABLE** | `deleteProjectSection` existe, jamais appelée par l'UI |
| Sections — réordonner | OUI | ✅ | ✅ | ✅ | OUI | — |
| Tâches — CRUD | OUI | ✅ | ✅ | ✅ | OUI | — |
| Tâches — archivage | NON | ❌ | ❌ | ✅ (colonne) | NON | `archived_at` existe sur `client_project_tasks`, jamais utilisée — suppression = hard delete uniquement |
| Tâches — duplication | NON | ❌ | ❌ | — | NON | Existe au niveau **projet** (`duplicateClientProject`), pas au niveau tâche individuelle |
| Hiérarchie (3 niveaux) | OUI | ✅ | ✅ | ✅ | OUI | Plafond dur (0/1/2), contrôlé en DB (CHECK) + applicatif |
| Drag & drop tâches/sections | OUI | ✅ | ✅ | ✅ | PARTIEL | Fonctionne pour réordonner/déplacer entre sections ; **aucun D&D pour transformer en sous-tâche ou changer de parent** (menu contextuel uniquement) ; updates non transactionnels (un `.update()` par ligne) |
| Dépendances tâches | OUI | ✅ | ✅ | ✅ | **OUI, robuste** | Détection de cycle (BFS 25 sauts), blocage réel du changement de statut, contournement tracé (`forceStartClientTask`) |
| Blocages déclaratifs | OUI | ✅ | ✅ | ✅ | OUI | Déclarer un blocage force le statut à `blocked` en contournant `setClientTaskStatus` (pas de vérif dépendances à ce moment) |
| Responsable (assignee) | OUI | ✅ | ✅ | ✅ | OUI | Aucune permission différenciée liée au rôle d'assigné |
| Participants (multi) | OUI | ✅ | ✅ | ✅ | PARTIEL | 4 rôles (`contributor/consulted/observer/validator`) purement décoratifs, aucune logique conditionnelle |
| Deadlines | OUI | ✅ | ✅ | ✅ | PARTIEL | Date seule (pas d'heure), fuseau horaire non normalisé (dépend du navigateur/serveur) |
| Champs personnalisés | OUI | PARTIEL | ✅ | ✅ | PARTIEL | 9 types dont `user` = texte libre (pas de sélecteur membre) ; **jamais affichés en liste** malgré `show_in_list` |
| Fiche tâche complète | OUI | ✅ | ✅ | ✅ | OUI | 6 onglets (Détails/Sous-tâches/Discussion/Documents/Relations/Historique) |
| Éditeur de description | OUI | ✅ | ✅ | ✅ | OUI (texte brut) | Pas d'éditeur riche (pas de Lexical/Tiptap) — texte brut simple, donc pas de risque HTML mais pas de mise en forme |
| Commentaires tâche | OUI | ✅ | ✅ | ✅ | OUI | Soft-delete pour le commentaire lui-même, mais cascade hard-delete des réponses enfants — incohérence |
| Mentions (@) | OUI | ✅ | ✅ | ✅ | PARTIEL | Ancrées par nom texte, pas par ID à l'affichage — cassent visuellement si l'utilisateur est renommé |
| Documents — projet | OUI | PARTIEL | ✅ | ✅ | PARTIEL | **Lien externe uniquement** côté UI, message "upload arrive bientôt" **obsolète** (l'upload existe déjà au niveau tâche) |
| Documents — tâche | OUI | ✅ | ✅ | ✅ | **OUI, robuste** | Upload réel, whitelist MIME, 25 Mo max, rollback storage si échec DB, URL signée 60s |
| Jalons — CRUD | PARTIEL | PARTIEL | ✅ | ✅ | PARTIEL | `updateMilestone` existe, **jamais appelée par l'UI** — un jalon créé ne peut plus être édité, seul son statut change |
| Jalons — liaison tâches | OUI | ✅ | ✅ | ✅ | OUI | Many-to-many via table de jonction |
| Jalon "en retard" | OUI | ✅ | — | — | OUI | Calculé dynamiquement à l'affichage, jamais persisté |
| DRI / Responsable projet | OUI (renommé) | ✅ | ✅ | ✅ | PARTIEL | Nommé "Responsable" pas "DRI" ; donne un privilège réel dans **1 seule fonction sur 46** (`forceStartClientTask`) |
| Templates de projet | PARTIEL | ✅ (stub) | PARTIEL | ✅ (colonnes) | **NON FONCTIONNEL** | Nom + description uniquement, aucun contenu (sections/tâches) réel, `template_id` non exploité à la création |
| Vue Client — architecture | OUI | ✅ | ✅ | ✅ | OUI | Lecture directe des mêmes tables via colonnes de visibilité, pas de duplication |
| Visibilité client par objet | OUI | ✅ | ✅ | ✅ | OUI | Opt-in strict (`internal`/`draft` par défaut), champs `client_title`/`client_description` distincts |
| Permissions client (isolation) | OUI (admin) / **NON (2 routes)** | — | PARTIEL | ✅ | **VULNÉRABLE (P0)** | Voir section 8 |
| Commentaires client | OUI | ✅ | **VULNÉRABLE** | ✅ | PARTIEL | Fonctionnel mais IDOR à l'écriture (voir P0) |
| Approbations/validations client | OUI | ✅ | **VULNÉRABLE** | ✅ | PARTIEL | Système complet (sent/viewed/approved/changes_requested), IDOR à l'écriture (voir P0) |
| Chronologie client | OUI | ✅ | ✅ | ✅ | OUI | Table dédiée, distincte des jalons |
| Projet ↔ Productivity | OUI | ✅ | ✅ | ✅ | PARTIEL | Titre + archivage synchronisés par trigger SQL ; **statut et responsable jamais synchronisés** |
| Projet ↔ Calendrier | NON (direct) | — | — | — | NON | Uniquement transitif via Productivity, opt-in, à sens unique |
| Temps passé | OUI (via Productivity) | ✅ | PARTIEL | ✅ | PARTIEL | N+1 réseau (1 requête par utilisateur lié à la tâche) |
| Projet ↔ Tickets | OUI (DB) / NON (UI) | ❌ | PARTIEL | ✅ | PARTIEL | FK existe, lien créé côté portail uniquement, **aucun affichage/navigation côté admin Projets Clients** |
| Notifications | NON | ❌ | ❌ | — | NON | Aucun mécanisme, uniquement une trace passive dans `client_project_activity_logs` |
| Emails | NON | ❌ | ❌ | — | NON | Module email existe ailleurs dans l'app, jamais appelé depuis ce module |
| Audit Log universel | NON | — | ❌ | — | **NON** | Zéro appel à `logAudit`/`auditCreate`/`auditUpdate`/`auditDelete` dans tout le module |
| Recherche (liste projets) | OUI | ✅ | ✅ | — | PARTIEL | Nom uniquement, pas client/description |
| Filtres (liste projets) | OUI | ✅ | ✅ | — | PARTIEL | Statut + responsable seulement, pas client/date |
| Tri (liste projets) | NON | ❌ | — | — | NON | Ordre fixe serveur (`updated_at desc`), pas de tri cliquable |
| Pagination | NON | ❌ | ❌ | — | NON | Aucune pagination nulle part (projets, tâches, documents, commentaires) |

## 4 — Modèle de données

**14 tables `client_project_*`** (migrations 0018, 0019, 0020, 0021, 0024) :
`client_projects`, `client_project_members`, `client_project_sections`, `client_project_tasks`, `client_project_documents`, `client_project_activity_logs`, `client_project_templates`, `client_project_milestones`, `client_project_milestone_tasks`, `client_project_task_dependencies`, `client_project_blockers`, `client_project_task_comments`, `client_project_task_members`, `client_project_custom_fields`, `client_project_task_custom_values`, plus le module portail : `client_project_portal_members`, `client_project_portals`, `client_project_timeline_events`, `client_project_approvals`, `client_project_approval_responses`, `portal_users`.

**Relations clés** :
- `client_projects.client_id` → `prospects` (`not null`, `on delete restrict`) — un projet ne peut exister sans client.
- `client_projects.project_owner_user_id` → `profiles` (`not null`, `on delete restrict`).
- `client_project_tasks.project_id` → `client_projects` (`on delete cascade`).
- `client_project_tasks.parent_task_id` → auto-référence (`on delete cascade`) — **aucune protection anti-cycle au niveau DB**, entièrement applicative (`task-hierarchy/reparent.ts`).
- `client_project_task_dependencies` — `unique(task_id, depends_on_task_id)` + `check (task_id ≠ depends_on_task_id)`, mais **pas de protection anti-cycle en DB** (applicative uniquement, robuste).
- `template_id` (sur `client_projects` et `client_project_custom_fields`) — **aucune FK**, peut pointer vers un modèle supprimé sans erreur.
- `workspace_id` présent sur **toutes** les 14+ tables du module, sans exception — confirmé exhaustivement.
- RLS : `for all to authenticated using(true)` sur toutes les tables du module (cohérent avec le reste du projet, sécurité 100% applicative).

**Points d'intégrité à surveiller** (diagnostic, pas de bug actif constaté) : cycle de parenté théoriquement possible hors du chemin de code standard ; document qui perd son rattachement tâche silencieusement (`task_id` mis à `null` sans trace d'activité) ; `template_id` orphelin possible.

## 5 — Parcours Wenoble

Un membre du workspace peut, sans aucune vérification de permission RBAC (seule l'appartenance active au workspace est vérifiée) : créer/éditer/supprimer un projet, une section (bien que l'UI ne le permette pas pour les sections), une tâche à tous les niveaux de hiérarchie, un jalon (création seulement, pas d'édition), un document, un commentaire, une dépendance, un blocage ; archiver/épingler n'importe quel document de n'importe quel projet, y compris confidentiel. Le "responsable du projet" n'a de privilège réel que sur une seule action (forcer le démarrage d'une tâche bloquée).

## 6 — Parcours Client

Un contact portail peut : consulter les tâches/jalons/documents/chronologie publiés et visibles côté client de **son** projet ; commenter une tâche partagée (sauf rôle `observer`) ; répondre à une demande d'approbation (sauf rôles `observer`/`contributor`). **Mais** deux failles permettent d'écrire hors de son propre projet (voir section 8) : poster un commentaire sur une tâche d'un autre workspace/projet, et injecter une réponse d'approbation rattachée à un `approval_id` étranger. Le contact ne peut pas télécharger un document uploadé (seuls les liens externes fonctionnent côté portail — lien mort sinon).

## 7 — Connexions aux autres modules

- **Productivity** : relation réelle via référence polymorphe (`linked_entity_type/id`), pas une copie totale — titre et archivage synchronisés par trigger SQL, **statut et responsable jamais synchronisés** dans aucun sens.
- **Calendrier** : aucune intégration directe ; uniquement transitive via Productivity (opt-in, sens unique Productivity→Calendrier).
- **Tickets Support** : FK `support_tickets.client_project_id` existe et fonctionne à la création (côté portail, choix manuel du client), filtrage possible en liste de tickets — **zéro exploitation côté UI admin Projets Clients** (pas de compteur, pas de navigation).
- **Notifications/Emails** : aucun système, uniquement une trace passive dans `client_project_activity_logs`.
- **Audit Log universel** : **zéro intégration**, confirmé par grep exhaustif — aucune des mutations sensibles (création, suppression, changement de visibilité client, invitation portail) n'est tracée dans le nouveau système, seulement dans l'ancien journal local du module.

## 8 — Permissions et sécurité

**Constat majeur** : `src/lib/client-projects/actions.ts` compte **0 appel à `requirePermission`/`can()`** sur 46 server actions exportées — seule `requireActiveWorkspace()` (appartenance au workspace) protège les mutations. Les 10 permissions RBAC `client_project.*` déclarées en base (migration 0022) ne sont vérifiées **nulle part** dans ce fichier.

**Failles P0 confirmées (portail client, écriture)** :
1. **`postPortalComment`** (`src/lib/portal/portal-actions.ts:96-118`) — `taskId` fourni par le client n'est **jamais** revérifié comme appartenant au `projectId` validé. Un contact portail authentifié peut poster un commentaire visible sur une tâche d'un **autre workspace/client**, en connaissant/devinant son UUID. Aucune barrière RLS ne bloque cet insert (`using(true)`).
2. **`respondToApproval`** (`src/lib/portal/portal-actions.ts:120-153`) — même défaut sur `approvalId` à l'`INSERT` (l'`UPDATE` de statut, lui, est bien borné par `project_id`). Pollution de données trans-tenant possible.

**Faille additionnelle (confidentialité, interne)** : `getClientProjectById` (`queries.ts:78-90`) ne filtre jamais par `visibility`/appartenance, contrairement à `getClientProjects`. Un membre du workspace connaissant l'UUID d'un projet confidentiel peut charger sa fiche complète malgré `visibility = 'confidential'`.

**Faille additionnelle (documents)** : `archiveDocument`/`togglePinDocument` ne vérifient que `workspace_id` — tout membre peut archiver/épingler un document d'un projet confidentiel auquel il n'est pas rattaché.

**Ce qui est bien fait** : la couche admin du portail (`src/lib/portal/actions.ts`) est correctement défendue via `assertProjectInWorkspace` (leçon d'un audit précédent visiblement appliquée) ; aucun vecteur XSS (pas de `dangerouslySetInnerHTML`, tout en JSX texte échappé) ; upload de fichiers avec whitelist MIME, limite de taille, nom assaini, URL signée 60s, rollback storage si échec DB.

## 9 — Performance (analyse statique)

- **Aucune pagination** : `getClientProjects`, `getProjectTasks`, `getProjectDocuments`, `getTaskComments`, `getMyClientTasks(WithBreadcrumb)` chargent tout sans `.range()`/`.limit()`. Scénario concret : au-delà de ~200 tâches ou de centaines de documents/commentaires, le payload et le temps de chargement grossissent linéairement sans borne.
- **Sur-fetching** : `getProjectTasks` charge `description`/`validation_criteria` complets pour toutes les tâches d'une liste qui n'affiche que titre/statut/assignee.
- **`duplicateClientProject`** : boucle séquentielle **non parallélisée** (`for...of` avec `await` un par un) sur sections puis tâches — dupliquer un modèle à 50 sections/200 tâches = ~250 allers-retours réseau séquentiels, risque de dépassement de timeout serverless.
- **`reorderSections`/`reorderTasks`** : un `UPDATE` par ligne en `Promise.all` (parallèle mais pas batché SQL) — 200+ requêtes simultanées pour réordonner une grosse section.
- **`getSourceTimeSummary`** : une requête par utilisateur lié à la tâche source (N+1 parallèle) — visible au-delà d'une dizaine de contributeurs sur une même tâche.
- **Comptage de tâches liste globale** (`projets/page.tsx:20-31`) : charge toutes les tâches non annulées de tous les projets en une requête sans limite pour calculer les compteurs.

## 10 — UI/UX

**Problèmes constatés (analyse code, pas de rendu visuel testé)** :
- 3 boutons icône-seule sans `aria-label` (`documents-tab.tsx` x3, menu d'actions `task-node.tsx`) — le pattern correct existe ailleurs dans le module mais n'est pas appliqué partout.
- Pas de convention de taille Sheet/Dialog standardisée (un seul override ad hoc trouvé, `task-detail-sheet.tsx`).
- Densité ~2:1 en faveur du compact (classes `space-y-0.5`/`p-1` dominantes).
- Filtre de statut incohérent avec Projets Internes (pills vs `Select` pour le même besoin).
- 3 endroits où une suppression secondaire (dépendance, commentaire, participant) échoue silencieusement sans toast ni confirmation.
- Message UI obsolète ("upload arrive bientôt") alors que l'upload existe déjà ailleurs dans le même module.
- Empty states absents sur commentaires/participants/dépendances (présents partout ailleurs).
- **Non testé** (limite d'environnement) : rendu dark mode, responsive réel, comportement F5/reload en conditions réelles, conflit à deux utilisateurs simultanés.

## 11 — Bugs

**P0 (sécurité/perte de données)**
- IDOR `postPortalComment` (commentaire cross-projet)
- IDOR `respondToApproval` (réponse d'approbation cross-projet)
- `getClientProjectById` ignore la confidentialité
- Documents : aucune vérification de permission à l'archivage/épinglage

**P1 (fonctionnalité cassée / synchro / corruption)**
- Sections : renommer/supprimer codés côté serveur, jamais branchés à l'UI
- Jalons : édition codée côté serveur, jamais branchée à l'UI
- Champs personnalisés jamais affichés en liste malgré `show_in_list`
- Productivity : statut et responsable jamais synchronisés (seuls titre/archivage le sont)
- Aucune intégration au nouvel Audit Log universel
- 3 suppressions secondaires sans remontée d'erreur (dépendance, commentaire, participant)
- Mentions `@nom` non ancrées par ID — cassent visuellement si renommage
- Incohérence soft/hard delete sur les commentaires imbriqués
- Templates non fonctionnels (nom+description seulement)

**P2 (performance/UX importante)**
- Absence totale de pagination
- N+1 dans `getSourceTimeSummary`, boucle séquentielle dans `duplicateClientProject`
- Pas de tri sur la liste des projets, filtres limités (pas de client/date)
- 3 boutons icône-seule sans `aria-label`

**P3 (polish)**
- Champ personnalisé `user` = texte libre, pas de vrai sélecteur
- Checkbox rendu en `Select` Oui/Non
- Critères de validation = liste à puces non cochable

## 12 — Dette technique Projet Client

**Critique**
- 0 permission RBAC vérifiée sur 46 server actions (seule l'appartenance workspace protège)
- 2 IDOR portail non corrigés

**Importante**
- `actions.ts` = 1996 lignes / 46 exports, "god module" sans découpage par sous-domaine
- 28 `as unknown as` dans `queries.ts` — contournement systématique du typage Supabase
- Duplication étendue avec `internal-projects` (formulaires, table de liste, badges, header, fonction `initials()` copiée 4x) sans jamais avoir été factorisée
- Fonctionnalités serveur mortes (non appelées par l'UI) : `renameProjectSection`, `deleteProjectSection`, `updateMilestone`, `setDocumentStatus`, `archiveCustomField`

**Acceptable**
- Pas de `any` nu ni `@ts-ignore` (dette de typage maîtrisée, pas sauvage)
- `task-detail-sheet.tsx` (652 lignes), `task-node.tsx` (562), `task-relations-panel.tsx` (518) — longs mais cohérents fonctionnellement

**Cosmétique**
- Messages UI obsolètes ("bientôt disponible" pour une fonctionnalité qui existe déjà ailleurs)
- Icônes sans labels ponctuelles

## 13 — Top 10 problèmes

1. **IDOR `postPortalComment`** — Impact : fuite/pollution cross-tenant. Cause : `taskId` non revérifié. Priorité P0. Complexité : faible (même pattern que `getTaskCommentsForPortal` déjà correct).
2. **IDOR `respondToApproval`** — Impact : pollution de données cross-tenant. Cause : `approvalId` non revérifié à l'insert. Priorité P0. Complexité : faible.
3. **`getClientProjectById` ignore la confidentialité** — Impact : fuite de projets confidentiels. Cause : pas de filtre `visibility`. Priorité P0. Complexité : faible.
4. **0 permission RBAC sur 46 actions** — Impact : n'importe quel membre peut tout faire sur tout projet du workspace. Cause : conception initiale sans granularité. Priorité P1 (structurel). Complexité : élevée (chantier transversal).
5. **Sections non renommables/supprimables en pratique** — Impact : UX cassée, fonctionnalité invisible. Cause : backend orphelin. Priorité P1. Complexité : faible (juste brancher l'UI).
6. **Zéro intégration Audit Log** — Impact : aucune traçabilité universelle sur un module sensible (données client). Cause : module non repris depuis la mise en place de l'Audit Log. Priorité P1. Complexité : moyenne.
7. **Productivity désynchronisé (statut/responsable)** — Impact : confusion possible entre deux vues d'une même tâche. Cause : synchro partielle (trigger titre/archivage seulement). Priorité P1. Complexité : moyenne.
8. **Aucune pagination** — Impact : dégradation certaine à l'échelle. Cause : non anticipé. Priorité P2 (deviendra P1 avec la volumétrie). Complexité : moyenne.
9. **Templates non fonctionnels** — Impact : fonctionnalité annoncée mais vide. Cause : stub jamais complété. Priorité P2. Complexité : moyenne (réutiliser `duplicateClientProject` comme base).
10. **Duplication massive avec Projets Internes** — Impact : double maintenance, dérive UX déjà visible (filtres différents). Cause : deux systèmes construits en parallèle sans mutualisation. Priorité P2 (dette, pas un bug). Complexité : élevée si on veut fusionner.

## 14 — Top 10 opportunités UX

1. Brancher réellement le renommage/suppression de section (le code existe déjà).
2. Brancher réellement l'édition de jalon (le code existe déjà).
3. Corriger/retirer le message "upload bientôt disponible" au niveau projet (déjà possible au niveau tâche).
4. Afficher les champs personnalisés marqués `show_in_list` dans la liste des tâches.
5. Ajouter un vrai sélecteur de membre pour les champs personnalisés de type `user`.
6. Ajouter confirmation + toast d'erreur sur les 3 suppressions secondaires silencieuses (dépendance/commentaire/participant).
7. Unifier le pattern de filtre statut avec Projets Internes (choisir un seul standard).
8. Ancrer les mentions `@nom` par ID plutôt que par texte pour survivre à un renommage.
9. Afficher un compteur/lien "Tickets liés" sur la fiche projet (la donnée existe déjà en DB).
10. Ajouter le tri cliquable sur les colonnes de la liste des projets (statut, deadline, progression).

## 15 — Ce qu'il ne faut pas refaire

- **Le système de dépendances** : détection de cycle robuste (BFS borné), blocage réel et non contournable sans justification tracée (`forceStartClientTask`), propagation en cascade correcte. Excellent modèle à répliquer si un système similaire est nécessaire ailleurs.
- **L'upload de documents au niveau tâche** : whitelist MIME, limite de taille, nom de fichier assaini, rollback storage/DB, URL signée courte durée — sécurisé et propre, à réutiliser tel quel pour le niveau projet plutôt que de le refaire.
- **Le modèle de visibilité client** (`client_visibility`/`publication_status`, champs `client_*` distincts des champs internes) — opt-in strict, jamais de fuite de vocabulaire technique interne vers le client. Architecture saine, à conserver.
- **La couche admin du portail** (`portal/actions.ts`) — `assertProjectInWorkspace` appliqué systématiquement, bon modèle de defense-in-depth à répliquer côté `portal-actions.ts` (justement là où il manque).
- **Le rollback optimiste sur le drag & drop** (tâches, sections, sous-tâches) — les 3 cas vérifiés ont un vrai rollback fonctionnel en cas d'erreur serveur.
- **Le nettoyage à la suppression de tâche** (archivage Productivity + annulation calendrier) — déjà correct, pas de tâche fantôme laissée derrière.

## 16 — Matrice fonctionnelle

*(voir section 3 ci-dessus — tableau exhaustif déjà fourni au format demandé)*

## 17 — Matrice des connexions

| Projet Client ↔ Module | État | Sens | Source de vérité | Problème |
|---|---|---|---|---|
| Productivity | Partiel | Bidirectionnel limité (titre/archivage seulement) | Tâche Projet Client | Statut et responsable jamais synchronisés |
| Calendrier | Transitif uniquement | Productivity → Calendrier (opt-in) | Tâche Productivity | Aucun lien direct Projet Client ↔ Calendrier |
| Tickets Support | Existe (DB) mais inexploité côté admin | Ticket → Projet (création) | `support_tickets.client_project_id` | Aucune UI admin (compteur/navigation) |
| Notifications | Absent | — | — | Aucun mécanisme |
| Audit Log | Absent | — | — | Zéro instrumentation, module entier hors du système universel |
| Database/Clients (Prospects) | OK | Projet → Client (FK stricte) | `client_projects.client_id` | Aucun problème constaté |

## 18 — Matrice des permissions (réellement implémentées aujourd'hui)

| Action | Owner | Admin | Responsable (DRI) | Member | Client (portail) |
|---|---|---|---|---|---|
| Créer/éditer/supprimer projet | ✅ (workspace) | ✅ (workspace) | ✅ (aucun privilège spécifique) | ✅ (workspace) | ❌ |
| Créer/éditer/supprimer tâche | ✅ | ✅ | ✅ | ✅ | ❌ |
| Forcer démarrage tâche bloquée | ✅ | ✅ | ✅ (seul cas où le rôle DRI compte) | ❌ | ❌ |
| Archiver/épingler document | ✅ | ✅ | ✅ | ✅ (même sur projet confidentiel — faille) | ❌ |
| Voir projet confidentiel (liste) | ✅ | ✅ | Filtré | Filtré | ❌ |
| Voir projet confidentiel (fiche directe par UUID) | ✅ | ✅ | ⚠️ Non filtré (faille) | ⚠️ Non filtré (faille) | ❌ |
| Configurer/publier portail client | Selon `portal.configure` | Selon `portal.configure` | Selon `portal.configure` | Selon `portal.configure` | ❌ |
| Commenter une tâche partagée | — | — | — | — | ✅ (sauf rôle `observer`) |
| Répondre à une approbation | — | — | — | — | ✅ (sauf `observer`/`contributor`) |
| **Toute autre mutation du module (44 des 46 actions)** | ✅ (workspace) | ✅ (workspace) | ✅ (workspace, aucun privilège) | ✅ (workspace, aucune restriction) | ❌ |

**Constat** : dans la pratique, "Owner", "Admin", "Responsable (DRI)" et "Member" ont **exactement les mêmes droits** sur ce module (seule l'appartenance active au workspace compte), à une exception près (`forceStartClientTask`). Ce n'est pas une matrice de permissions au sens propre — c'est une matrice à deux colonnes réelles : "membre du workspace" / "pas membre".

## 19 — Fichiers principaux concernés

**Backend**
`src/lib/client-projects/{actions.ts (1996L), queries.ts (652L), types.ts (469L), permissions.ts, badges.tsx, section-colors.ts}`
`src/lib/portal/{session.ts, queries.ts, actions.ts, portal-queries.ts, portal-actions.ts, types.ts}`
`src/lib/task-hierarchy/reparent.ts` (partagé avec Projets Internes)
`src/lib/productivity/{links.ts, calendar-sync.ts}` (intégration)

**Frontend**
`src/app/(app)/projets-clients/{projets/page.tsx, projets/[id]/page.tsx, modeles/page.tsx}`
`src/app/(app)/projets-clients/_components/{create-project-dialog, project-form, projects-table}.tsx`
`src/app/(app)/projets-clients/projets/[id]/_components/` (24 fichiers — header, workspace, overview-tab, tasks-tab, documents-tab, milestones-tab, client-portal-tab, portal-*, task-detail-sheet, task-*-panel, task-node, sortable-*, create-*-dialog)
`src/app/portal/projects/[id]/` (Vue Client)

**Migrations**
`0018_client_projects.sql`, `0019_client_projects_collaboration.sql`, `0020_*` (blocage auto), `0021_*` (participants/champs personnalisés), `0024_client_portal.sql`, `0029_productivity_project_links.sql`, `0052_support_tickets.sql` (colonne `client_project_id`)

## 20 — Recommandations AVANT V2 (analyse uniquement — rien développé)

Par ordre de priorité logique pour une base saine avant d'ajouter des fonctionnalités :
1. Corriger les 3 failles P0 (IDOR portail x2 + confidentialité `getClientProjectById`) — périmètre restreint, risque business réel dès aujourd'hui.
2. Décider consciemment de la stratégie permissions : soit assumer "tout membre du workspace = accès total" (documenté), soit investir dans une vraie granularité RBAC sur ce module — c'est actuellement un non-choix, pas une décision.
3. Brancher ou retirer le code mort UI (sections renommer/supprimer, édition jalon) — décision rapide, gain immédiat.
4. Décider du sort des templates (compléter ou retirer la fonctionnalité stub) avant de construire dessus.
5. Statuer sur la stratégie Productivity/Calendrier/Tickets : intégration plus poussée ou clarification volontaire des limites actuelles.
6. Statuer sur l'unification avec Projets Internes (fusion des composants dupliqués) avant d'enrichir l'un des deux modules plus loin, pour ne pas creuser l'écart.

---

# Score global actuel Projet Client : 58/100

| Catégorie | Score | Justification |
|---|---|---|
| Architecture | 65/100 | Modèle de données cohérent, bien pensé pour la visibilité client (pas de duplication) ; pénalisé par le "god module" `actions.ts` et l'absence de couche de permission. |
| Fiabilité | 55/100 | Dépendances/hiérarchie robustes ; mais fonctionnalités orphelines (sections, jalons), incohérence soft/hard delete, N+1 non traité. |
| Gestion des tâches | 72/100 | Le point fort du module — hiérarchie, dépendances, blocages, drag & drop avec rollback. Pénalisé par l'absence d'archivage/duplication de tâche et les champs personnalisés jamais affichés en liste. |
| Collaboration | 48/100 | Commentaires/mentions/participants existent mais rôles décoratifs, pas de notification, pas d'email — la collaboration reste passive (pull, jamais push). |
| Vue Client | 62/100 | Architecture de visibilité exemplaire ; gravement pénalisée par les 2 IDOR d'écriture qui compromettent la promesse d'isolation. |
| Synchronisation (inter-modules) | 40/100 | Productivity partiellement synchronisé (titre/archivage seulement, pas statut/responsable) ; Calendrier et Tickets quasi inexploités côté admin. |
| Permissions | 25/100 | Le point le plus faible — 0 vérification RBAC sur 46 actions, matrice de permissions de fait binaire (workspace/pas workspace). |
| Sécurité | 45/100 | 2 IDOR P0 réels + 1 faille de confidentialité + 1 faille sur les documents ; contrebalancé par un upload de fichiers propre et une absence de XSS. |
| Performance | 50/100 | Aucune pagination nulle part, N+1 identifiés, boucle séquentielle dans la duplication de projet — fonctionnera aujourd'hui, se dégradera avec la volumétrie annoncée par l'utilisateur. |
| UI | 60/100 | Non testé visuellement (limite d'environnement) ; au niveau code, densité cohérente avec le reste de l'app, quelques manques d'`aria-label` isolés. |
| UX | 55/100 | Fonctionnalités riches mais plusieurs frictions silencieuses (suppressions sans confirmation ni erreur, message obsolète, fonctionnalités invisibles). |
| Maintenabilité | 50/100 | Duplication étendue avec Projets Internes jamais factorisée, fichier `actions.ts` de 1996 lignes, 28 contournements de typage — dette réelle mais pas ingérable. |

**Score global actuel Projet Client : 58/100** — un module aux fondations solides sur son cœur métier (tâches, dépendances, visibilité client), mais qui n'a pas suivi le reste de la maturation sécurité/permissions/observabilité de l'application (contrairement à ce qui a été fait récemment sur CRM/Finance/Support). C'est exactement le type de dette qu'une V2 bien scopée peut corriger sans tout reconstruire — la majorité des correctifs identifiés sont chirurgicaux, pas structurels.
