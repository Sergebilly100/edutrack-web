import { expect, test } from "@playwright/test"

import { API_BASE_URL, createAdminApiAuth, createSchoolViaApi, loginAsAdminUI } from "./helpers"

test.describe("Console Super Admin - Métriques", () => {
  test.describe.configure({ mode: "serial" })

  test("les indicateurs de recouvrement et d’activité se chargent", async ({ page }) => {
    await loginAsAdminUI(page)
    await expect(page.getByText("Écoles actives (7j)")).toBeVisible()
    await expect(page.getByText("Encaissé ce mois")).toBeVisible()
    await expect(page.getByText("Impayé cumulé")).toBeVisible()
    await expect(page.getByText("Taux de rétention")).toBeVisible()
  })

  test("le RevenueChart s'affiche avec des données", async ({ page, request }) => {
    const auth = await createAdminApiAuth(request)
    await createSchoolViaApi(request, auth, "subscription")

    await loginAsAdminUI(page)

    const revenueResponse = await request.get(`${API_BASE_URL}/admin/metrics/revenue`, {
      headers: auth.headers,
    })
    expect(revenueResponse.ok()).toBeTruthy()

    const payload = (await revenueResponse.json()) as Array<{ month: string; mrr_fcfa: number }>
    expect(payload.length).toBeGreaterThan(0)

    // Le graphique suit l'année scolaire choisie dans la console (plus « 12 mois » glissants).
    await expect(page.getByText(/^Encaissements réels vs MRR cible - \d{4}\D\d{4}$/)).toBeVisible()
    await expect(page.locator(".recharts-responsive-container")).toBeVisible()
  })

  test("le filtre par plan filtre la liste des écoles", async ({ page, request }) => {
    const auth = await createAdminApiAuth(request)
    const proSchool = await createSchoolViaApi(request, auth, "subscription")
    const essentialSchool = await createSchoolViaApi(request, auth, "free")

    await loginAsAdminUI(page)

    await page.getByRole("link", { name: "Écoles", exact: true }).click()
    const planSelectTrigger = page.getByText("Plan", { exact: true }).first().locator("..").getByRole("combobox")
    await planSelectTrigger.click()
    await page.getByRole("option", { name: "Plan Medium · SMS via abonnement", exact: true }).click()

    await page.getByPlaceholder("Rechercher une école").fill(proSchool.schoolName)
    await expect(page.getByRole("row", { name: new RegExp(proSchool.schoolName) }).first()).toBeVisible()

    await page.getByPlaceholder("Rechercher une école").fill(essentialSchool.schoolName)
    await expect(page.getByText("Aucune école trouvée avec ces filtres.", { exact: true })).toBeVisible()
  })
})
