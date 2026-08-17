import { test, expect } from "@playwright/test";

// Smoke test de non-régression (§ "Vague 5" de l'audit) : chaque section
// principale doit charger sans page d'erreur Next.js ni redirection
// inattendue vers /login (session expirée/permission cassée). Ne vérifie
// pas le contenu métier de chaque page — juste qu'elle rend.
const SECTIONS = [
  { href: "/", label: "Accueil" },
  { href: "/mon-travail/commercial", label: "Mon travail — Commercial" },
  { href: "/productivity", label: "Productivity" },
  { href: "/crm/affaires", label: "CRM Affaires" },
  { href: "/crm/prospects", label: "CRM Prospects" },
  { href: "/ventes", label: "Ventes" },
  { href: "/calendrier", label: "Calendrier" },
  { href: "/support", label: "Support" },
  { href: "/finance", label: "Finance" },
  { href: "/finance/transactions", label: "Finance Transactions" },
  { href: "/projets-internes", label: "Projets internes" },
  { href: "/projets-clients/projets", label: "Projets clients" },
  { href: "/recherche", label: "Recherche" },
  { href: "/profil", label: "Profil" },
];

test.describe("Navigation — smoke test", () => {
  for (const section of SECTIONS) {
    test(`${section.label} (${section.href}) charge sans erreur`, async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      const response = await page.goto(section.href);
      expect(response?.status(), `statut HTTP de ${section.href}`).toBeLessThan(400);

      // Une redirection vers /login signale une session cassée ou un accès
      // refusé alors qu'on est censé être authentifié pour ce test.
      await expect(page).not.toHaveURL(/\/login/);
      await expect(page).not.toHaveURL(/\/sans-acces/);

      // Pas de page d'erreur Next.js générique ("Application error").
      await expect(page.locator("body")).not.toContainText("Application error");
    });
  }
});
