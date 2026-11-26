import { defineConfig, devices } from "@playwright/test"

/** Audit n°2 U7 : essai service worker + coupure réseau réelle sur la construction de production (E2E_BASE_URL, par défaut http://localhost:4175). */
export default defineConfig({
  testDir: "./e2e/audit-u7",
  reporter: [["list"]],
  timeout: 120_000,
  workers: 1,
  use: { baseURL: process.env.E2E_BASE_URL || "http://localhost:4175", serviceWorkers: "allow", trace: "off", screenshot: "off", video: "off" },
  projects: [{ name: "u7-sw", use: { ...devices["Pixel 5"] } }],
})
