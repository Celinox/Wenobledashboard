import { defineConfig, devices } from "@playwright/test";

// Suite E2E ciblée sur les parcours critiques (pas une couverture
// exhaustive) — cf. tests/e2e/README.md pour le contexte, les prérequis
// (compte de test réel, variables d'environnement) et comment lancer.
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false, // les specs mutent des données réelles partagées (même workspace) — pas de parallélisme au sein d'un run
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "html",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /.*\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: "playwright/.auth/user.json" },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
