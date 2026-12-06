import { expect, test } from "@playwright/test"
import { loginParentUI, returningUser } from "../ui-helpers"

test.describe("Parent portal flow", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("dashboard, absences et compte", async ({ page }) => {
    await returningUser(page)
    await loginParentUI(page)
    await expect(page.getByRole("heading", { name: "Présence aujourd'hui" })).toBeVisible()
    await expect(page.getByText("Absences cette semaine")).toBeVisible()
    await expect(page.getByText("Taux d'absence ce mois")).toBeVisible()

    await page.getByRole("link", { name: "Absences", exact: true }).click()
    await expect(page).toHaveURL(/\/parent\/absences/)
    await expect(page.getByRole("heading", { name: /Historique des absences/ })).toBeVisible()

    await page.getByRole("link", { name: "Compte", exact: true }).click()
    await expect(page).toHaveURL(/\/parent\/account/)
    await expect(page.getByText("Mon compte", { exact: true })).toBeVisible()

    const changePassword = async (from: string, to: string) => {
      await page.getByLabel("Mot de passe actuel").fill(from)
      await page.getByLabel("Nouveau mot de passe").fill(to)
      await page.getByLabel("Confirmer le mot de passe").fill(to)
      const saved = page.waitForResponse((response) => response.url().includes("/parent/") && response.url().includes("password") && response.request().method() !== "GET")
      await page.getByRole("button", { name: "Changer le mot de passe" }).click()
      expect((await saved).status()).toBeLessThan(300)
      await expect(page.getByText("Mot de passe mis à jour.", { exact: true })).toBeVisible()
    }
    const currentPassword = process.env.E2E_PARENT_PASSWORD!
    await changePassword(currentPassword, "Parent1234!")
    // Retour au mot de passe de la fixture : les autres tests parent se connectent avec lui.
    await changePassword("Parent1234!", currentPassword)
  })
})
