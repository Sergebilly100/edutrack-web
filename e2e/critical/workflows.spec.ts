import { expect, test, type Page } from "@playwright/test"
import { enrollmentEntry, fillEnrollmentIdentity, navigateMenu, openRowAction, returningUser } from "../ui-helpers"

// No route.fulfill in this file: browser → real controllers/services → PostgreSQL.
// Only outbound SMS/PDF providers are substituted by the shared API harness.
const api = () => process.env.E2E_API_URL!
async function login(page: Page, role: "director" | "teacher" | "parent") {
  await returningUser(page)
  await page.goto(role === "parent" ? "/parent/login" : "/login")
  if (role === "parent") {
    await page.getByLabel("Numéro de téléphone").fill("2250700008899")
    await page.getByLabel("Mot de passe", { exact: true }).fill("ParentQa!2026")
  } else {
    await page.getByLabel("Identifiant", { exact: true }).fill(role === "director" ? "2250701234567" : "qa.teacher")
    await page.getByLabel("Mot de passe", { exact: true }).fill(role === "director" ? "director2024" : "edutrack2024")
  }
  const response = page.waitForResponse((r) => r.url().includes("/auth/login/") && r.request().method() === "POST")
  await page.getByRole("button", { name: "Se connecter" }).click()
  const result = await response
  expect(result.status()).toBe(200)
  await expect(page).toHaveURL(role === "parent" ? /\/parent\/dashboard$/ : /\/dashboard$/)
  return ((await result.json()) as { accessToken: string }).accessToken
}

test("F10/F16 : nouvelle inscription, caisse et relecture du paiement confirmé", async ({ page }) => {
  await login(page, "director")
  await navigateMenu(page, "Vie scolaire", "Inscriptions")
  await page.getByRole("link", { name: "Nouvelle inscription" }).click()
  await page.getByLabel("Prénom *", { exact: true }).fill("Nouvelle")
  await fillEnrollmentIdentity(page)
  await page.getByLabel("Nom *", { exact: true }).fill("Recette")
  await page.getByLabel("Matricule (facultatif)").fill("QA-INSCRIPTION")
  await expect(page.getByText(/Année scolaire active QA \d{4}/)).toBeVisible()
  await page.getByRole("combobox", { name: "Classe visée *", exact: true }).click()
  await page.getByRole("option", { name: /Classe inscription QA/ }).click()
  await page.getByRole("button", { name: "Créer et continuer" }).click()
  await expect(page.getByText("Documents requis", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Terminer le dossier" }).click()
  await expect(page).toHaveURL(/\/enrollments$/)
  // Audit T12 (C5) : nom « NOM Prénom » et actions de ligne dans un menu.
  const row = enrollmentEntry(page, /Recette Nouvelle/i)
  await openRowAction(page, row, "Caisse")
  await page.getByLabel("Montant reçu *").fill("120001")
  await page.getByLabel("Montant reçu *").blur()
  await expect(page.getByRole("alert").filter({ hasText: "dépasse" })).toBeVisible()
  await page.getByLabel("Montant reçu *").fill("25000")
  await page.getByLabel("Référence du reçu de caisse *").fill("QA-CAISSE-001")
  const confirmed = page.waitForResponse((r) => r.url().endsWith("/confirm-payment") && r.request().method() === "POST")
  await page.getByRole("button", { name: /Confirmer 25/ }).click()
  const response = await confirmed
  expect(response.status()).toBe(200)
  const result = await response.json()
  expect(result.enrollment.status).toBe("confirmed")
  expect(result.payment).toMatchObject({ amount: 25000, status: "confirmed", schoolReceiptReference: "QA-CAISSE-001" })
  await expect(page).toHaveURL(/\/enrollments$/)
  await page.reload()
  await expect(enrollmentEntry(page, /Recette Nouvelle/i)).toContainText("Confirmée")
  await enrollmentEntry(page, /Recette Nouvelle/i).getByRole("button", { name: /^Actions pour / }).click()
  await expect(page.getByRole("menuitem", { name: "Caisse", exact: true })).toHaveCount(0)
  await page.keyboard.press("Escape")
})

test("F25/F26/F28/F29 : conduite finale, moyennes, publication et visibilité parent", async ({ page, browser }) => {
  test.setTimeout(90000)
  // Audit T12 (C5) : noms d'élèves au format « NOM Prénom » (0102).
  const teacherToken = await login(page, "teacher")
  const contextResponse = await page.request.get(`${api()}/academic/teacher-context`, { headers: { authorization: `Bearer ${teacherToken}` } })
  expect(contextResponse.ok()).toBeTruthy()
  const context = await contextResponse.json()
  const klass = context.classes.find((item: { name: string }) => item.name === "Classe QA")
  const period = context.gradingPeriods.find((item: { label: string }) => item.label === "Période QA")
  expect(klass).toBeTruthy()
  expect(period).toBeTruthy()
  await page.goto("/academic/conduct")
  await page.getByRole("combobox", { name: "Classe" }).click()
  await page.getByRole("option", { name: /Classe QA/ }).click()
  await page.getByRole("checkbox", { name: "Sélectionner RECETTE Aya" }).check()
  await page.getByRole("checkbox", { name: "Sélectionner RECETTE Koffi" }).check()
  await page.getByLabel("Note / 20").fill("18")
  await page.getByRole("button", { name: "Appliquer à la sélection" }).click()
  await expect(page.getByText("2 note(s) de conduite enregistrée(s)", { exact: true })).toBeVisible()

  await page.goto(`/academic/notes?tab=decisions&classId=${klass.id}&gradingPeriodId=${period.id}`)
  for (const name of ["RECETTE Aya", "RECETTE Koffi"]) {
    await page.getByRole("button", { name, exact: true }).click()
    await page.getByLabel("Note finale / 20").fill("18")
    await page.getByRole("button", { name: "Arrêter la note" }).click()
    await expect(page.getByText("18/20 arrêtée")).toBeVisible()
  }
  await page.reload()
  await page.getByRole("button", { name: "RECETTE Aya", exact: true }).click()
  await expect(page.getByText("18/20 arrêtée")).toBeVisible()

  await page.goto(`/academic/notes?classId=${klass.id}&gradingPeriodId=${period.id}`)
  // Audit T12 (C5) : le calcul s'ouvre depuis l'onglet « Moyennes » (calcul démarré par la fixture).
  await page.getByRole("tab", { name: "Moyennes", exact: true }).click()
  await page.getByRole("link", { name: /^(Reprendre le calcul|Consulter le calcul)/ }).first().click()
  await page.getByRole("button", { name: "Voir les moyennes par élève" }).click()
  await page.getByRole("button", { name: "Valider mes moyennes de Mathematiques" }).click()
  await expect(page.getByText("Moyennes validées", { exact: true })).toBeVisible()

  const parentContext = await browser.newContext({ baseURL: "http://127.0.0.1:5174", viewport: { width: 393, height: 851 } })
  const directorContext = await browser.newContext({ baseURL: "http://127.0.0.1:5174", viewport: { width: 393, height: 851 } })
  parentContext.setDefaultTimeout(10000)
  directorContext.setDefaultTimeout(10000)
  try {
    const parent = await parentContext.newPage()
    await login(parent, "parent")
    await expect(parent.getByRole("link", { name: /Bulletin du/ })).toHaveCount(0)
    // The dashboard link appears only after publication; exercise the empty protected page directly.
    await parent.goto("/parent/report-cards")
    await parent.getByRole("combobox", { name: "Enfant" }).click()
    await parent.getByRole("option", { name: /RECETTE Aya/ }).click()
    await expect(parent.getByText("Aucun bulletin publié")).toBeVisible()

    const director = await directorContext.newPage()
    await login(director, "director")
    await navigateMenu(director, "Académique", "Bulletins")
    // Audit T12 (C5) : champ « Classe » marqué obligatoire (nom accessible « Classe (obligatoire) »).
    await director.getByLabel(/^Classe/).click()
    await director.getByRole("option", { name: "Classe QA", exact: true }).click()
    await director.getByLabel("Période", { exact: true }).click()
    await director.getByRole("option", { name: /Période QA/ }).click()
    await director.getByRole("button", { name: "Générer les bulletins de la classe" }).click()
    await expect(director.getByRole("row", { name: /RECETTE Aya|Recette Aya/ })).toBeVisible()
    await parent.reload()
    await parent.getByRole("combobox", { name: "Enfant" }).click()
    await parent.getByRole("option", { name: /RECETTE Aya/ }).click()
    await expect(parent.getByText("Aucun bulletin publié")).toBeVisible()
    await director.getByRole("button", { name: "Publier tous les générés" }).click()
    await expect(director.getByRole("row", { name: /RECETTE Aya|Recette Aya/ })).toContainText("Publié")
    await parent.goto("/parent/dashboard")
    await parent.getByRole("link", { name: /Bulletin du Période QA disponible/ }).click()
    await parent.reload()
    await parent.getByRole("combobox", { name: "Enfant" }).click()
    await parent.getByRole("option", { name: /RECETTE Aya/ }).click()
    await expect(parent.getByText("16.40/20")).toBeVisible()
    await parent.getByRole("combobox", { name: "Enfant" }).click()
    await parent.getByRole("option", { name: /RECETTE Koffi/ }).click()
    await expect(parent.getByText("16.40/20")).toBeVisible()
  } finally {
    await parentContext.close()
    await directorContext.close()
  }
})

test("F21/F22 : la relance ouvre les paiements du bon enfant et conserve son état lu", async ({ page }) => {
  // Audit T12 (C5) : noms au format « NOM Prénom » ; parents QA abonnés (mode payant, C46).
  await login(page, "parent")
  await page.getByRole("link", { name: "Voir les notifications" }).click()
  await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeVisible()
  const notification = page.getByRole("button", { name: /Rappel de scolarité.*RECETTE Koffi/ })
  await expect(notification).toContainText("Nouveau")
  const marked = page.waitForResponse((r) => /\/notifications\/[^/]+\/read$/.test(r.url()) && r.request().method() === "PATCH")
  await notification.click()
  expect((await marked).status()).toBe(200)
  await expect(page).toHaveURL(/\/parent\/payments\?student=/)
  await expect(page.getByRole("combobox", { name: "Enfant" })).toContainText("RECETTE Koffi")
  await expect(page.getByRole("region", { name: "Situation financière" })).toContainText("120")
  await page.getByRole("link", { name: "Voir les notifications" }).click()
  await page.reload()
  await expect(page.getByRole("button", { name: /Rappel de scolarité.*RECETTE Koffi/ })).not.toContainText("Nouveau")
  await page.getByRole("button", { name: "Tout marquer comme lu" }).click()
  await expect(page.getByRole("button", { name: "Tout marquer comme lu" })).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("Nouveau", { exact: true })).toHaveCount(0)
})
