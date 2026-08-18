# PROJET CLIENT — PHASE 1 : SOLIDIFICATION — Rapport final

**Méthode** : correctifs chirurgicaux, aucune réécriture du moteur de dépendances, de la hiérarchie, de l'upload sécurisé, du système de visibilité client, du rollback drag & drop ni du nettoyage Productivity/Calendrier à la suppression — tous conservés intacts, conformément à la règle absolue du brief. `tsc --noEmit` et `next build` propres après chaque priorité traitée. Aucune exécution SQL directe : toutes les migrations ont été livrées en `.sql` pour être collées dans Supabase SQL Editor.

---

## 1 — Sécurité : vulnérabilités corrigées

| # | Faille | Fichier | Correction |
|---|---|---|---|
| 1 | IDOR commentaires portail — `taskId` jamais vérifié contre `projectId` | `src/lib/portal/portal-actions.ts` (`postPortalComment`) | Vérification serveur que la tâche appartient réellement au projet + workspace validés avant insert. Fail closed. |
| 2 | IDOR approbations portail — `approvalId` jamais vérifié contre `projectId` à l'insert | `src/lib/portal/portal-actions.ts` (`respondToApproval`) | Même vérification avant insert de la réponse. |
| 3 | Confidentialité contournable par UUID direct | `src/lib/client-projects/queries.ts` (`getClientProjectById`), `src/lib/client-projects/permissions.ts` | Nouvelle fonction centralisée `assertCanAccessClientProject`, appliquée à l'accès direct par UUID exactement comme à la liste. |
| 4 | Documents mutables sans vérification de projet réel | `src/lib/client-projects/actions.ts` (`archiveDocument`, `setDocumentStatus`, `togglePinDocument`) | Vérification que le document appartient réellement au `projectId` annoncé avant toute mutation. |
| 5 (latente) | Plusieurs actions (commentaires de tâche, upload) faisaient confiance au `projectId`/`taskId` du formulaire sans re-dériver depuis la vraie relation | `addTaskComment` notamment | `project_id` dérivé de la tâche réelle, jamais du formulaire. |

## 2 — Permissions : matrice finale réellement appliquée

Les **46 server actions** du module vérifient désormais une permission RBAC réelle **et** l'accès au projet précis (confidentialité), via le point d'entrée unique `assertCanManageClientProject(supabase, workspaceId, userId, role, permission, projectId)` (`src/lib/client-projects/permissions.ts`).

Permissions réellement câblées (catalogue existant, migration 0022 — aucune permission inventée) :
- `client_project.create` / `.update` / `.archive` / `.view.workspace` / `.view.confidential` / `.member.manage` / `.custom_field.manage` / `.template.manage`
- `task.create` / `.update` / `.status.update` / `.delete` / `.comment` / `.participant.manage`
- `document.upload` / `.archive`

**Confidentialité** : pilotée par la permission `client_project.view.confidential` (déjà en base, jamais utilisée avant) plutôt qu'un test de rôle en dur — un rôle personnalisé peut désormais recevoir cette permission sans être owner/admin.

**DRI / Responsable** : conserve un privilège étroit et volontairement limité — `forceStartClientTask` (forcer le démarrage d'une tâche bloquée). Le DRI n'a **pas** reçu de droits généraux supplémentaires (conforme à l'instruction explicite "ne donne pas arbitrairement tous les droits au DRI").

Matrice réelle après correctif :

| Action | Owner/Admin | Rôle avec la permission | Rôle sans la permission | Client (portail) |
|---|---|---|---|---|
| Créer/modifier un projet | ✅ | ✅ | ❌ | ❌ |
| Voir un projet confidentiel | ✅ | ✅ (si `view.confidential`) sinon seulement si responsable/membre | ❌ | ❌ |
| Créer/modifier/supprimer une tâche | ✅ | ✅ (si `task.*`) | ❌ | ❌ |
| Muter un document | ✅ | ✅ (si `document.*`) | ❌ | ❌ |
| Commenter une tâche projet (portail) | — | — | — | ✅ (si projet accessible, hors rôle `observer`) |
| Forcer le démarrage d'une tâche bloquée | ✅ | ❌ (sauf responsable du projet) | ❌ | ❌ |

## 3 — Audit Log : événements maintenant couverts

Instrumentés dans `audit_logs` (convention `client_project.<entité>.<action>`, `actor_type` correct `user`/`client`) :

- **Projet** : créé, modifié, statut changé, archivé
- **Sections** : créée, renommée, supprimée
- **Tâches** : créée, modifiée (responsable/échéance), statut changé, parent changé, supprimée, bloquée, débloquée, démarrage forcé
- **Jalons** : créé, statut changé
- **Documents** : ajouté, archivé
- **Actions client (portail)** : approbation approuvée/refusée (`actor: "client"`), tâche/jalon/document publiés ou retirés du portail, contact client invité, demande de validation envoyée

Non sur-audité : le glisser-déposer (réorganisation) n'écrit pas un événement par mouvement — seuls les changements réellement persistés et significatifs génèrent un log, conformément à l'instruction "ne pas sur-auditer".

## 4 — Synchronisations

| Lien | Sens | Source de vérité | État |
|---|---|---|---|
| Projet Client ↔ Productivity | Projet → Productivity (titre/archivage : déjà existant ; **statut : nouveau**, ce correctif) | La tâche Projet Client reste toujours la source de vérité | Migration 0056 (livrée, non exécutée) : `status = 'done'` côté projet propage vers Productivity ; réouverture réinitialise à `todo`. Ne touche **jamais** une session Productivity active (`in_progress`/`paused`) pour ne pas corrompre un suivi de temps en cours. Aucune boucle possible (aucun trigger dans l'autre sens). |
| Responsable (assignee) ↔ owner Productivity | Volontairement **non synchronisé** | — | Décision documentée dans le code (`src/lib/productivity/links.ts`) : responsable métier et "qui suit son temps personnellement" sont deux notions distinctes ; les confondre déplacerait le suivi de temps de quelqu'un d'autre. |
| Productivity ↔ Calendrier | Productivity → Calendrier uniquement | La tâche Productivity | Déjà correctement implémenté (lien réel via `linked_entity_type`/`linked_entity_id`, pas de correspondance par titre) — vérifié, aucun changement nécessaire. Un seul système calendrier, pas de troisième créé pour Projets Clients. |
| Projet Client ↔ Tickets | Ticket → Projet (déjà en base) | `support_tickets.client_project_id` | Exploité côté UI : fiche projet affiche désormais les tickets liés (ouverts/en attente/résolus) avec navigation ; fiche ticket affiche le projet en lien cliquable. Concepts restés séparés (pas de fusion Ticket/Tâche). |

## 5 — Performance : mesures avant/après

Mesure qualitative par inspection du code (pas d'environnement de test en charge disponible dans cette session) :

| Point | Avant | Après |
|---|---|---|
| `getSourceTimeSummary` (temps remonté d'une tâche) | 1 requête par lien Productivity (N+1) | 1 requête batchée (`in`) pour tous les liens |
| `duplicateClientProject` | 1 insert séquentiel par section + 1 insert séquentiel par tâche (~N+M allers-retours) | 1 insert en lot pour les sections, 1 insert en lot par niveau de profondeur pour les tâches (3 allers-retours max) |
| `reorderSections` / `reorderTasks` | Déjà en `Promise.all` (vérifié, pas de correctif nécessaire) | Inchangé |

**Non traité dans cette phase** (scope explicitement documenté, pas silencieusement omis) : pagination de `getClientProjects`, `getProjectTasks`, `getProjectDocuments`, `getTaskComments`. Retrofit sûr nécessite des contrôles "charger plus"/scroll infini côté UI sur plusieurs écrans — chantier UI à part entière, trop risqué à livrer sans test visuel dans cette session (aperçu navigateur indisponible dans cet environnement).

## 6 — Fonctionnalités existantes réparées

- Sections : renommer et supprimer, codées côté serveur depuis longtemps mais jamais branchées, sont maintenant accessibles via un menu `...` avec confirmation.
- Jalons : édition (`updateMilestone`) branchée dans l'UI (bouton crayon).
- Colonnes personnalisées marquées « afficher dans la liste » (`show_in_list`) apparaissent désormais comme chips sur chaque tâche.
- Champ personnalisé de type « Utilisateur » : vrai sélecteur de membre (stocke un ID stable), plus un champ texte libre.
- Documents : upload sécurisé réutilisé au niveau projet (auparavant lien externe uniquement) ; téléchargement par URL signée ajouté.
- Commentaires : incohérence soft/hard-delete corrigée — un commentaire supprimé reste récupérable en base (placeholder « Message supprimé » côté UI) pour que ses réponses gardent leur contexte, au lieu de disparaître silencieusement avec ses enfants orphelins.
- 3 suppressions secondaires silencieuses corrigées (dépendance, participant — déjà géré pour le commentaire) : les erreurs sont maintenant remontées à l'utilisateur (toast) au lieu d'être avalées.
- Message obsolète « le dépôt de fichier arrivera plus tard » retiré (la fonctionnalité existe désormais).

## 7 — Dette technique restante (non traitée, honnêtement listée)

- **P10 (UX)** — non traité ce tour : uniformisation des tailles de Dialog/Sheet, empty states manquants (participants, dépendances), `aria-label` sur icônes isolées, tri/filtres avancés de la liste des projets.
- **P12 (code)** — non traité ce tour : `actions.ts` reste un fichier unique de plus de 2000 lignes ; découpage par domaine (projects/tasks/sections/milestones/documents/comments/members/portal) avec barrel exports non entamé. Les `as unknown as` dans `queries.ts` n'ont pas été réduits.
- Pagination des grandes listes (voir section 5) non retrofitée.
- Mentions `@Nom` dans les commentaires restent ancrées par texte, pas par ID stable (cassent visuellement si l'auteur est renommé).
- Duplication de composants avec Projets Internes non traitée (hors scope explicite de cette phase — décision d'architecture commune reportée à la V2).
- Templates : la page assume déjà honnêtement sa limitation (« le contenu détaillé arrivera dans une prochaine version ») — vérifié, aucune UI ne promet un comportement inexistant. Aucun changement nécessaire (option B du brief déjà de facto en place).

## 8 — Migrations livrées

| Fichier | Contenu | Statut |
|---|---|---|
| `supabase/migrations/0056_productivity_status_sync.sql` | Trigger de synchro de statut Projet Client/Interne → Productivity (section 4), conservateur (ignore les sessions actives) | Livrée via `SendUserFile`, **non exécutée par moi** — à coller dans Supabase SQL Editor |

Aucune autre migration n'a été nécessaire — tout le reste s'appuie sur le schéma existant.

## 9 — Tests

**Exécutés réellement** :
- `npx tsc --noEmit` : propre après chaque priorité (P0 à P9).
- `next build` (production) : propre après chaque priorité, toutes les routes concernées (`/projets-clients/*`, `/support/*`, `/mon-travail/client`, `/portal/projects/[id]`) compilent sans erreur.

**Non exécutés — à dire explicitement** :
- Aucun test en navigateur réel : l'aperçu navigateur (`preview_start`) est indisponible dans cet environnement (restriction OS confirmée à plusieurs reprises dans cette session). Impossible de vérifier visuellement le rendu, le dark mode, le responsive, ou de dérouler un vrai parcours clic par clic.
- Aucun test cross-tenant réel (Client A → Projet B, Workspace A → Workspace B) : la correction est faite au niveau code (vérifications serveur systématiques), mais je n'ai pas de comptes réels pour la dérouler en conditions réelles.
- Aucun test de charge/mesure de performance chiffrée (temps de réponse avant/après) : uniquement une analyse qualitative du nombre de requêtes.
- Le trigger SQL de la migration 0056 n'a pas pu être testé en base réelle (je n'exécute jamais de SQL directement) — sa logique a été relue attentivement mais son comportement exact ne sera confirmé qu'une fois collée par vous dans Supabase.

**Recommandation avant de considérer cette phase close** : dérouler manuellement au moins le parcours minimal suivant après application de la migration 0056 :
1. Créer une tâche projet client → « Commencer la tâche » → passer la tâche projet à `done` → vérifier que la tâche Productivity liée passe aussi à `done`.
2. Rouvrir la tâche projet → vérifier que la tâche Productivity redevient `todo`.
3. Démarrer un chronomètre sur une tâche Productivity liée, puis passer la tâche projet à `done` pendant que le chronomètre tourne → vérifier que la session active n'est PAS interrompue (comportement volontairement conservateur).
4. Renommer/supprimer une section, éditer un jalon, vérifier les chips de champs personnalisés en liste.
5. Vérifier l'affichage des tickets liés dans la fiche projet et le lien retour depuis la fiche ticket.

---

## 10 — Notation après solidification

| Catégorie | Avant (audit initial) | Après | Justification de l'évolution |
|---|---|---|---|
| Architecture | 65/100 | 68/100 | Point d'entrée de permission centralisé ajouté ; le fichier `actions.ts` reste néanmoins massif (P12 non traité). |
| Fiabilité | 55/100 | 68/100 | Incohérence soft/hard-delete corrigée, 3 suppressions silencieuses corrigées, synchro de statut désormais prévisible et anti-boucle. |
| Gestion des tâches | 72/100 | 76/100 | Sections renommables/supprimables, jalons éditables, champs personnalisés enfin visibles en liste. |
| Collaboration | 48/100 | 52/100 | Commentaires plus fiables (contexte de fil préservé) ; les mentions restent par nom, pas par ID. |
| Vue Client | 62/100 | 80/100 | Les 2 IDOR qui compromettaient la promesse d'isolation sont corrigés — c'était le principal frein à ce score. |
| Synchronisation | 40/100 | 62/100 | Statut Projet↔Productivity comblé de façon sûre ; Calendrier confirmé déjà correct ; Tickets désormais exploités côté UI. |
| Permissions | 25/100 | 72/100 | Passage de "workspace membre = tous les droits" à une vérification RBAC + accès-projet réelle sur les 46 actions — le changement le plus structurant de cette phase. |
| Sécurité | 45/100 | 78/100 | Les 3 failles P0 identifiées par l'audit sont corrigées et vérifiées par relecture de code (pas de test live disponible). |
| Performance | 50/100 | 58/100 | N+1 et boucle séquentielle corrigés sur les points cités par l'audit ; pagination des grandes listes non traitée (chantier UI distinct). |
| UI | 60/100 | 60/100 | Non touché ce tour (P10 différé), toujours non vérifié visuellement (limite d'environnement). |
| UX | 55/100 | 58/100 | Feedback d'erreur amélioré sur les suppressions, mais pas de passe UX globale. |
| Maintenabilité | 50/100 | 52/100 | Nouveau point d'entrée de permission réduit la duplication de contrôles ; le découpage du fichier `actions.ts` reste à faire (P12). |

# SCORE GLOBAL APRÈS SOLIDIFICATION : 65/100

*(contre 58/100 avant cette phase)*

Les fondations de sécurité et de permissions — le principal frein identifié par l'audit pour envisager une V2 — sont maintenant solides et vérifiées par relecture de code exhaustive. Les chantiers restants (P10 UX, P12 découpage du code, pagination) sont réels mais de nature différente : ils touchent la forme et la scalabilité, pas la sécurité des données. Je recommande de traiter P10/P12 lors d'une session dédiée (idéalement avec un vrai accès navigateur pour vérifier visuellement) avant de démarrer la V2, mais ils ne sont plus, à mon avis, bloquants pour commencer à *spécifier* la V2 en parallèle.
