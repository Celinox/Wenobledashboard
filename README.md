# Wenoble Outils

Projet Next.js (App Router, TypeScript, Tailwind) avec authentification et base de données [Supabase](https://supabase.com).

## Configuration

1. Copie `.env.example` en `.env.local`.
2. Dans **Project Settings > API** de ton projet Supabase, récupère l'URL et la clé `publishable` (anon), renseigne-les dans `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Génère une clé de chiffrement pour `INTEGRATION_SECRETS_KEY` : `openssl rand -base64 32`.
4. Renseigne `NEXT_PUBLIC_APP_URL` avec l'URL publique de l'app (ex. `https://ton-projet.vercel.app`) — utilisée pour construire les redirect_uri OAuth.
5. Les variables Google Calendar / Qonto sont optionnelles : ne les renseigne que si tu actives ces intégrations.

Voir `.env.example` pour la liste complète et les commentaires par variable.

Il n'y a pas de page d'inscription : crée les utilisateurs directement dans **Authentication > Users** du dashboard Supabase.

## Démarrer le projet

```bash
npm install
npm run dev
```

Ouvre [http://localhost:3000](http://localhost:3000).

## Structure auth

- `src/lib/supabase/client.ts` — client Supabase côté navigateur.
- `src/lib/supabase/server.ts` — client Supabase côté serveur (Server Components / Actions).
- `src/lib/supabase/service.ts` — client service_role, réservé aux contextes sans session utilisateur (webhooks).
- `src/lib/supabase/middleware.ts` + `middleware.ts` — rafraîchit la session et protège les routes authentifiées.
- `src/app/login` — page de connexion (email + mot de passe).

## Base de données

Les migrations versionnées vivent dans `supabase/migrations/` (`0001` à `0030`). Exécute-les dans l'ordre via le [SQL editor](https://supabase.com/dashboard/project/_/sql) de ton projet Supabase, ou avec le [CLI Supabase](https://supabase.com/docs/guides/cli).

## Déploiement (Vercel)

- Commande de build : `next build` (détectée automatiquement par Vercel pour un projet Next.js).
- Dossier de sortie : géré automatiquement par l'intégration Vercel/Next.js (pas de dossier statique à spécifier).
- Renseigne toutes les variables de `.env.example` dans Project Settings > Environment Variables sur Vercel.
- Après le premier déploiement, mets à jour `NEXT_PUBLIC_APP_URL` avec l'URL Vercel finale (et les redirect URIs correspondants côté Google Cloud Console / Qonto si ces intégrations sont activées).
