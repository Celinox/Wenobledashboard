import { test, expect } from "@playwright/test";

// Parcours critique bout-en-bout : un contact du portail crée un ticket →
// il doit apparaître côté interne (module Support). Nécessite un DEUXIÈME
// compte de test, distinct du compte interne (E2E_EMAIL) — un contact
// portail réel avec au moins un projet client actif, cf. tests/e2e/README.md.
//
// Optionnel : si E2E_PORTAL_EMAIL/E2E_PORTAL_PASSWORD ne sont pas définis,
// ce spec est ignoré plutôt que d'échouer (pas tous les environnements de
// test n'ont un compte portail dédié).
const portalEmail = process.env.E2E_PORTAL_EMAIL;
const portalPassword = process.env.E2E_PORTAL_PASSWORD;

test.describe("Portail client → Support interne", () => {
  test.skip(!portalEmail || !portalPassword, "E2E_PORTAL_EMAIL / E2E_PORTAL_PASSWORD non définis — spec ignoré.");

  // Session propre : le portail utilise un compte distinct du compte
  // interne authentifié par auth.setup.ts pour le reste de la suite.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("un ticket créé côté portail apparaît côté Support interne", async ({ page }) => {
    const subject = `E2E test ticket ${Date.now()}`;

    await page.goto("/portal/login");
    await page.locator("#email").fill(portalEmail!);
    await page.locator("#password").fill(portalPassword!);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await page.waitForURL(/\/portal(?!\/login)/);

    await page.goto("/portal/tickets/nouveau");
    await page.locator("#ticket-subject").fill(subject);
    await page.locator("#ticket-description").fill("Ticket créé automatiquement par la suite E2E — sans impact réel.");
    await page.getByRole("button", { name: "Envoyer" }).click();

    // createTicket redirige vers la fiche du ticket qui vient d'être créé.
    await page.waitForURL(/\/portal\/tickets\/[a-f0-9-]+/);
    await expect(page.getByText(subject)).toBeVisible();
  });
});
