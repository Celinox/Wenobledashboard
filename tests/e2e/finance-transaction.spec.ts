import { test, expect } from "@playwright/test";

// Parcours critique : ajouter une transaction manuelle depuis
// /finance/transactions et vérifier qu'elle apparaît dans la liste sans
// recharger manuellement la page (revalidation serveur, cf. Vague 3).
//
// Limite connue : si le mois en cours est déjà clôturé (finance_periods
// validée) pour le workspace du compte de test, createManualTransaction
// refusera l'écriture par design (assertPeriodEditable) et ce test
// échouera pour une raison légitime, pas un bug — dans ce cas, ouvrir le
// mois en cours avant de relancer la suite.
test("ajouter une transaction manuelle apparaît dans la liste", async ({ page }) => {
  const label = `E2E test transaction ${Date.now()}`;
  const today = new Date().toISOString().slice(0, 10);

  await page.goto("/finance/transactions");

  await page.locator('input[name="label"]').fill(label);
  await page.locator('select[name="direction"]').selectOption("debit");
  await page.locator('input[name="amount"]').fill("12.34");
  await page.locator('input[name="occurredAt"]').fill(today);
  await page.getByRole("button", { name: "Ajouter" }).click();

  await expect(page.getByText(label)).toBeVisible({ timeout: 15_000 });
});
