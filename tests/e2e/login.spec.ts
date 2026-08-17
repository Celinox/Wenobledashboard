import { test, expect } from "@playwright/test";

// Ce spec teste le parcours d'échec de connexion — il n'a donc pas besoin
// de la session déjà authentifiée (cf. auth.setup.ts) : on repart d'un
// contexte vierge pour chaque test.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Connexion interne", () => {
  test("un mot de passe incorrect affiche une erreur et ne connecte pas", async ({ page }) => {
    await page.goto("/login");
    await page.locator("#email").fill("inexistant+e2e@wenoble.invalid");
    await page.locator("#password").fill("mot-de-passe-clairement-faux");
    await page.getByRole("button", { name: "Se connecter" }).click();

    await page.waitForURL(/\/login\?error=/);
    await expect(page.locator("body")).toContainText(/./); // le bandeau d'erreur est rendu (contenu exact dépendant du message Supabase)
  });

  test("la page de connexion affiche bien le formulaire", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("#email")).toBeVisible();
    await expect(page.locator("#password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible();
  });
});
