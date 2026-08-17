# Tests E2E (Playwright)

Suite ciblée sur les **parcours critiques**, pas une couverture exhaustive
(cf. Vague 5 de l'audit — le projet n'avait aucune infrastructure de test
avant cette suite). À enrichir au fil de l'eau plutôt que de viser une
couverture complète d'un coup.

## Prérequis

1. Installer les navigateurs Playwright (une seule fois, pas fait
   automatiquement par `npm install`) :
   ```bash
   npx playwright install chromium
   ```

2. Créer un fichier `.env.test.local` à la racine du projet (déjà ignoré
   par git, cf. `.gitignore` → `.env*`) avec un **compte de test réel** —
   jamais un compte de production actif, ces tests créent de vraies
   données dans son workspace :
   ```
   E2E_EMAIL=compte-de-test@ton-domaine.fr
   E2E_PASSWORD=le-mot-de-passe-de-ce-compte
   ```

3. Optionnel — pour le spec `portal-ticket.spec.ts` (parcours portail
   client → Support interne), un **deuxième** compte de test, côté
   portail client cette fois (un contact avec au moins un projet actif) :
   ```
   E2E_PORTAL_EMAIL=contact-test@client-test.fr
   E2E_PORTAL_PASSWORD=...
   ```
   Sans ces deux variables, ce spec est automatiquement ignoré (pas
   d'échec) plutôt que de bloquer le reste de la suite.

## Lancer la suite

```bash
npm run test:e2e        # headless, tous les navigateurs configurés
npm run test:e2e:ui     # interface Playwright interactive (debug pas à pas)
```

Le serveur `next dev` est démarré automatiquement par Playwright si aucun
n'est déjà lancé sur le port 3000 (cf. `webServer` dans
`playwright.config.ts`).

## Ce que couvre la suite aujourd'hui

- `auth.setup.ts` — connexion interne, réutilisée par tous les autres specs
  (sauf ceux qui repartent volontairement d'une session vierge).
- `login.spec.ts` — échec de connexion (mauvais mot de passe).
- `navigation.spec.ts` — smoke test : chaque section principale de la nav
  charge sans erreur ni redirection inattendue.
- `finance-transaction.spec.ts` — création d'une transaction manuelle,
  vérifie qu'elle apparaît sans reload manuel.
- `crm-prospects.spec.ts` — la recherche de prospects filtre bien la liste
  (lecture seule, aucune donnée créée).
- `portal-ticket.spec.ts` — un ticket créé côté portail apparaît côté
  Support interne (nécessite le compte portail optionnel ci-dessus).

## Limites connues

- Ces tests mutent de vraies données dans le workspace du compte de test
  (transactions, tickets) — jamais de suppression automatique après coup
  pour l'instant. À revoir si la suite grossit (nettoyage en `afterAll` ou
  compte de test réinitialisé périodiquement).
- `finance-transaction.spec.ts` échouera si le mois en cours est déjà
  clôturé (`finance_periods` validée) pour le workspace de test — c'est le
  comportement voulu de l'application (`assertPeriodEditable`), pas un bug
  du test.
- Aucune exécution CI n'est configurée (pas de `.github/workflows/` dans
  ce repo) — la suite tourne uniquement en local pour l'instant.
- N'a jamais été exécutée par Claude Code dans cette session : l'agent n'a
  ni les identifiants du compte de test, ni accès à un navigateur réel
  dans cet environnement (restriction sandbox). Le code a été relu
  attentivement et vérifié par `tsc`, mais **doit être lancé une première
  fois manuellement** pour confirmer que les sélecteurs correspondent
  bien au rendu réel de l'application.

## Checklist manuelle complémentaire

Pour tout ce qui n'est pas encore automatisé, garder cette checklist à
jour et la dérouler après un déploiement significatif :

- [ ] Un compte portail invité reçoit bien le lien, l'accepte, se connecte
- [ ] Kanban CRM : glisser une affaire change bien son étape (souris **et**
      clavier depuis la Vague 4 — Tab, Espace, flèches, Espace)
- [ ] Transfert CRM → Vente : l'affaire apparaît dans le bon pipeline avec
      la bonne étape d'entrée
- [ ] Clôture d'une période Finance : les pages d'agrégation reflètent
      bien le snapshot figé, plus les données live
- [ ] Synchro Qonto (manuelle ou webhook) : les nouvelles transactions
      apparaissent, la réconciliation avec les échéances attendues
      fonctionne
- [ ] Ticket Support : réponse client vs note interne restent bien
      séparées, jamais visibles l'une pour l'autre
- [ ] Mode sombre et responsive mobile sur les 3-4 modules les plus
      utilisés (CRM, Finance, Support)
