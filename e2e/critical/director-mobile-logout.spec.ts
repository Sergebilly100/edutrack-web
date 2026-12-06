import { expect, test } from "@playwright/test"
import { returningUser } from "../ui-helpers"

// Audit UI du 06/12 : (1.1) après « Se déconnecter » depuis le tiroir mobile, <body> gardait pointer-events: none
// et la page de connexion ne recevait plus aucun clic ; (2.4) titre d'onglet identique partout ; (3.7) adresse
// inconnue redirigée sans explication.
test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })

test("directeur mobile : déconnexion depuis le tiroir, page de connexion utilisable", async ({ page }) => {
  await returningUser(page)
  await page.goto("/login")
  await page.getByLabel("Identifiant", { exact: true }).fill("2250701234567")
  await page.getByLabel("Mot de passe", { exact: true }).fill("director2024")
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page).toHaveTitle(/· IvoirEdu$/)

  await page.goto("/adresse-qui-n-existe-pas")
  await expect(page.getByRole("heading", { level: 1, name: "Page introuvable" })).toBeVisible()
  await expect(page).toHaveTitle("Page introuvable · IvoirEdu")
  await page.getByRole("link", { name: "Retour à l’accueil" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)

  await page.getByRole("button", { name: "Ouvrir le menu de navigation" }).click()
  const drawer = page.getByRole("dialog")
  await drawer.getByRole("button", { name: /Directeur|Direction/ }).last().click()
  await page.getByRole("menuitem", { name: "Se déconnecter" }).click()
  // La déconnexion est confirmée, comme dans les espaces professeur et parent.
  const confirm = page.getByRole("alertdialog", { name: "Se déconnecter ?" })
  await expect(confirm).toBeVisible()
  await confirm.getByRole("button", { name: "Se déconnecter" }).click()
  await expect(page).toHaveURL(/\/login/)

  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe("none")
  // Un vrai clic (contrôle d'atteinte de Playwright) : il échoue si le champ ne reçoit pas le pointeur.
  await page.getByLabel("Identifiant", { exact: true }).click({ timeout: 5000 })
  await page.getByLabel("Identifiant", { exact: true }).fill("2250701234567")
  await page.getByLabel("Mot de passe", { exact: true }).fill("director2024")
  await page.getByRole("button", { name: "Se connecter" }).click({ timeout: 5000 })
  await expect(page).toHaveURL(/\/dashboard$/)
  // Le tiroir ne se rouvre pas tout seul à la reconnexion.
  await expect(page.getByRole("dialog")).toHaveCount(0)
})
