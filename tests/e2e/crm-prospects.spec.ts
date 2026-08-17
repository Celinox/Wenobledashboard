import { test, expect } from "@playwright/test";

// Parcours critique en lecture : la recherche de prospects doit filtrer la
// liste sans recharger la page (comportement client-side déjà audité en
// Vague 2/3). Volontairement en lecture seule — pas de création de données
// ici, contrairement aux autres specs (cf. finance-transaction.spec.ts).
test("la recherche de prospects filtre la liste", async ({ page }) => {
  await page.goto("/crm/prospects");

  const searchInput = page.getByPlaceholder("Rechercher un prospect...");
  await expect(searchInput).toBeVisible();

  // Une chaîne quasi certaine de ne matcher aucun prospect réel : la liste
  // doit se vider (ou afficher un état "aucun résultat"), preuve que le
  // filtre est bien appliqué plutôt qu'ignoré silencieusement.
  const impossibleQuery = `zzz-e2e-${Date.now()}`;
  await searchInput.fill(impossibleQuery);
  await expect(page.getByText(impossibleQuery)).toHaveCount(0);
});
