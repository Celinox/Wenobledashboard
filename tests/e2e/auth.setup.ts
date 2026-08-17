import { test as setup, expect } from "@playwright/test";

// Authentifie une seule fois pour toute la suite et sauvegarde l'état de
// session (cookies Supabase) dans playwright/.auth/user.json, réutilisé par
// tous les specs `chromium` (cf. playwright.config.ts) — évite de refaire un
// login complet avant chaque test.
//
// Identifiants lus depuis des variables d'environnement, JAMAIS en dur ici :
// crée un fichier .env.test.local (déjà ignoré par git, cf. .gitignore
// `.env*`) avec :
//   E2E_EMAIL=compte-de-test@ton-domaine.fr
//   E2E_PASSWORD=le-mot-de-passe-de-ce-compte
//
// Utilise un compte réel dédié aux tests (pas un compte de production actif)
// — les specs créent de vraies données dans le workspace de ce compte.

const authFile = "playwright/.auth/user.json";

setup("authentification", async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "E2E_EMAIL / E2E_PASSWORD manquants — crée un .env.test.local (cf. tests/e2e/README.md) avant de lancer la suite."
    );
  }

  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();

  // La connexion réussie redirige vers "/" (accueil authentifié) — un
  // échec reste sur /login avec ?error=..., donc attendre l'accueil est
  // une assertion suffisante que le login a réellement fonctionné.
  await page.waitForURL("/");
  await expect(page.locator("body")).not.toContainText("Mot de passe oublié");

  await page.context().storageState({ path: authFile });
});
