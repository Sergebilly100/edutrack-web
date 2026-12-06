import { expect, test } from "@playwright/test"

import { loginAsTeacherUI, mockTeacherFlowApis } from "./helpers"

test.describe("Invitation installation et notifications (professeur)", () => {
  test("Pixel 5 : s'ouvre seule sur l'accueil, impose un choix, se reporte et reste accessible au menu profil", async ({ page }) => {
    await mockTeacherFlowApis(page)
    await loginAsTeacherUI(page)

    // Un nouvel utilisateur n'a encore rien reporté (la navigation reste dans l'application : pas de rechargement).
    await page.evaluate(() => window.localStorage.removeItem("ivoiredu-device-invite-user"))
    await page.getByRole("link", { name: "Aujourd’hui" }).first().click()
    await expect(page).toHaveURL(/\/dashboard/)

    const invite = page.getByRole("alertdialog")
    await expect(invite).toBeVisible({ timeout: 15_000 })
    await expect(invite.getByRole("heading")).toContainText("Installez IvoirEdu")
    await page.screenshot({ path: "test-results/device-invite-teacher.png" })

    // Un clic à côté ne la ferme pas : il faut choisir.
    await page.mouse.click(10, 10)
    await expect(invite).toBeVisible()

    await invite.getByRole("button", { name: "Plus tard" }).click()
    await expect(invite).toBeHidden()
    const snooze = await page.evaluate(() => JSON.parse(window.localStorage.getItem("ivoiredu-device-invite-user") ?? "null"))
    expect(snooze?.snoozeCount).toBe(1)

    await page.getByRole("button", { name: "Ouvrir le menu du profil" }).click()
    await page.getByRole("button", { name: "Application et notifications" }).click()
    await expect(page.getByRole("alertdialog")).toBeVisible()
  })
})
