import { expect, test } from "@playwright/test"
import { mockDirectorAuth } from "./helpers"

const metrics = { studentCount: 1, expected: 100000, paid: 30000, waived: 20000, remaining: 50000, recoveryRate: 0.3, studentsToFollow: 1 }

for (const width of [320, 360, 393]) {
  test(`recouvrement détaillé reste contenu à ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await mockDirectorAuth(page)
    await page.route("**/api/v1/finance/recovery*", (route) => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ schoolYearId: "year-1", school: metrics, selection: metrics, levels: [{ ...metrics, levelId: "level-1", levelName: "6e" }], classes: [{ ...metrics, classId: "class-1", className: "6e A", levelId: "level-1", levelName: "6e" }] }),
    }))
    await page.route("**/api/v1/finance/recovery/years", (route) => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ years: [{ id: "year-1", label: "2026-2027", status: "active" }] }),
    }))
    await page.route("**/api/v1/finance/recovery/class-students?*", (route) => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ students: [{ studentId: "student-1", name: "Awa Koné", matricule: "MAT-1", status: "late", expected: 100000, paid: 30000, waived: 20000, remaining: 50000, daysLate: 4 }], counts: { all: 1, late: 1, upToDate: 0 }, pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } }),
    }))
    await page.goto("/finance/recovery")
    await expect(page.getByRole("heading", { name: "Recouvrement détaillé" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Voir les élèves de 6e A" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole("button", { name: "Voir les élèves de 6e A" }).click()
    const studentsDialog = page.getByRole("dialog", { name: "Élèves de 6e A" })
    await expect(studentsDialog.getByRole("button", { name: "Tous · 1" })).toBeVisible()
    await expect(studentsDialog.getByRole("button", { name: "À suivre · 1" })).toBeVisible()
    // Le nom de l'élève doit rester lisible jusqu'à 320 px (il ne doit pas être écrasé par le montant).
    await expect(studentsDialog.getByText("Awa Koné")).toBeVisible()
    // … et affiché en entier, sans « … » (décision du 05/12 : montant sous le nom sur petit écran).
    const name = studentsDialog.getByText("Awa Koné", { exact: true })
    expect(await name.evaluate((element) => element.scrollWidth <= element.clientWidth && element.clientWidth > 0)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await studentsDialog.getByRole("button", { name: "Fermer", exact: true }).click()
    // Refonte : les élèves sont en liste ; les tableaux restants défilent dans leur cadre, jamais la page.
    const tables = page.locator("table")
    expect(await tables.count()).toBeGreaterThan(0)
    for (const table of await tables.all()) {
      const container = table.locator("xpath=..").first()
      // Contenu : soit le tableau tient dans son cadre, soit ce cadre défile horizontalement.
      expect(await container.evaluate((element) => element.scrollWidth <= element.clientWidth
        || ["auto", "scroll"].includes(getComputedStyle(element).overflowX))).toBe(true)
    }
    // Menu à vues (06/12) : « Recouvrement détaillé » est un onglet de « Vue financière », plus une entrée du menu.
    await expect(page.getByRole("tab", { name: "Recouvrement détaillé" })).toHaveAttribute("aria-selected", "true")
    await page.getByRole("button", { name: "Ouvrir le menu de navigation" }).click()
    const menu = page.getByRole("dialog", { name: "Navigation principale" })
    await expect(menu.getByRole("link", { name: /^Vue financière/ })).toBeVisible()
  })
}
