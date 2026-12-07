import { expect, test } from "@playwright/test"

import { createAdminApiAuth, createSchoolViaApi, loginAsAdminUI } from "./helpers"
import { fillSchoolPlanStep } from "../ui-helpers"

const openSchoolsPage = async (page: import("@playwright/test").Page) => {
  await loginAsAdminUI(page)
  await page.getByRole("link", { name: "Écoles" }).first().click()
  await expect(page).toHaveURL(/\/admin\/schools(\/|\?|$)/)
}

test.describe("Console Super Admin - Écoles", () => {
  test.describe.configure({ mode: "serial" })

  test("la liste des écoles se charge", async ({ page, request }) => {
    const auth = await createAdminApiAuth(request)
    const created = await createSchoolViaApi(request, auth, "subscription")

    await openSchoolsPage(page)
    await page.getByPlaceholder("Rechercher une école").fill(created.schoolName)

    await expect(page.getByRole("columnheader", { name: "École" })).toBeVisible()
    await expect(page.getByRole("row", { name: new RegExp(created.schoolName) }).first()).toBeVisible()
  })

  test("la création d'une école via le modal fonctionne", async ({ page }) => {
    await openSchoolsPage(page)

    const uniq = Date.now()
    const schoolName = `E2E Admin School ${uniq}`

    await page.getByRole("button", { name: "Créer une école" }).click()
    const dialog = page.getByRole("dialog", { name: "Nouvelle école" })

    await expect(dialog).toBeVisible()
    await dialog.getByLabel("Nom", { exact: true }).fill(schoolName)
    await dialog.getByLabel("Sous-domaine").fill(`e2e-admin-${uniq}`)
    await dialog.getByLabel("Ville").fill("Abidjan")
    await dialog.getByLabel("Adresse").fill("Rue de la recette QA")

    await dialog.getByRole("combobox").nth(0).click()
    await page.getByRole("option", { name: "Secondaire" }).click()

    await dialog.getByLabel("Nom complet").fill(`Directeur E2E ${uniq}`)
    await dialog.getByLabel("Téléphone").fill(`22507${String(uniq).slice(-8)}`)
    await dialog.getByLabel("Email (optionnel)").fill(`directeur.${uniq}@edutrack.ci`)
    await dialog.getByLabel("Année scolaire active").fill("09/2026 - 06/2027")

    // Plan personnalisé (22/11) : montant et quotas négociés, à la place du choix d'un plan catalogue.
    await fillSchoolPlanStep(dialog)

    const responsePromise = page.waitForResponse(
      (response) => response.url().includes("/api/v1/admin/schools") && response.request().method() === "POST"
    )

    await dialog.getByRole("button", { name: "Créer l'école" }).click()
    const response = await responsePromise

    expect(response.ok()).toBeTruthy()
    await expect(page.getByText("École créée avec succès", { exact: true }).first()).toBeVisible()
  })

  test("les credentials directeur sont affichés après création", async ({ page }) => {
    await openSchoolsPage(page)

    const uniq = Date.now()
    const directorName = `Directeur E2E ${uniq}`
    const directorPhone = `22507${String(uniq).slice(-8)}`

    await page.getByRole("button", { name: "Créer une école" }).click()
    const dialog = page.getByRole("dialog", { name: "Nouvelle école" })

    await dialog.getByLabel("Nom", { exact: true }).fill(`E2E Admin School ${uniq}`)
    await dialog.getByLabel("Sous-domaine").fill(`e2e-admin-${uniq}`)
    await dialog.getByLabel("Ville").fill("Abidjan")
    await dialog.getByLabel("Adresse").fill("Rue de la recette QA")
    await dialog.getByRole("combobox").nth(0).click()
    await page.getByRole("option", { name: "Secondaire" }).click()
    await dialog.getByLabel("Nom complet").fill(directorName)
    await dialog.getByLabel("Téléphone").fill(directorPhone)
    await dialog.getByLabel("Année scolaire active").fill("09/2026 - 06/2027")
    await fillSchoolPlanStep(dialog)

    await dialog.getByRole("button", { name: "Créer l'école" }).click()

    await expect(dialog.getByText("Identifiants directeur", { exact: true })).toBeVisible()
    await expect(dialog.getByText(directorName, { exact: true })).toBeVisible()
    await expect(dialog.getByText(`+225 ${directorPhone.slice(3).replace(/(\d{2})(?=\d)/g, "$1 ")}`, { exact: true })).toBeVisible()
    await expect(dialog.getByText("Mot de passe généré").locator("..").locator("dd")).not.toBeEmpty()
    await dialog.getByRole("button", { name: "Accéder à la config école" }).click()
    await expect(page).toHaveURL(/\/admin\/schools\/.+/)

  })

  test("la navigation vers le détail école fonctionne", async ({ page, request }) => {
    const auth = await createAdminApiAuth(request)
    const created = await createSchoolViaApi(request, auth)

    await openSchoolsPage(page)
    await page.getByPlaceholder("Rechercher une école").fill(created.schoolName)

    const row = page.locator("tbody tr").filter({ hasText: created.schoolName }).first()
    await expect(row).toBeVisible()

    await row.getByRole("button", { name: "Config", exact: true }).click()

    await expect(page).toHaveURL(/\/admin\/schools\/.+/)
    await expect(page.getByRole("heading", { name: created.schoolName, exact: true })).toBeVisible()
  })

  test("la modification du plan d'une école est sauvegardée", async ({ page, request }) => {
    const auth = await createAdminApiAuth(request)
    const created = await createSchoolViaApi(request, auth, "free")

    await openSchoolsPage(page)
    await page.getByPlaceholder("Rechercher une école").fill(created.schoolName)

    const row = page.locator("tbody tr").filter({ hasText: created.schoolName }).first()
    await expect(row).toBeVisible()

    await row.getByRole("button", { name: "Config" }).click()
    await expect(page).toHaveURL(/\/admin\/schools\/.+/)

    await expect(page.getByRole("heading", { name: created.schoolName, exact: true })).toBeVisible()
    // Plan personnalisé : modifié dans l'onglet Facturation.
    await page.getByRole("tab", { name: "Facturation" }).click()
    await page.getByRole("button", { name: "Modifier le plan" }).click()
    await page.getByRole("radio", { name: /Plan Basic · SMS désactivés/ }).click()
    await page.getByLabel("Professeurs (comptes actifs)").fill("12")
    await page.getByRole("button", { name: "Enregistrer le plan" }).click()

    await expect(page.getByText("Plan de l’école mis à jour", { exact: true }).first()).toBeVisible()
    await expect(page.getByText("12 professeurs · 5 staff")).toBeVisible()
    await expect(page.getByText("Plan Basic · SMS désactivés").first()).toBeVisible()
  })
})
