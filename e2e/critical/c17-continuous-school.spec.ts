import { createRequire } from "node:module"
import { expect, test } from "@playwright/test"
import { completeFirstLogin, fillEnrollmentIdentity, fillSchoolPlanStep, navigateMenu, openRowAction, returningUser } from "../ui-helpers"

const apiRequire = createRequire(new URL("../../../edutrack-api/package.json", import.meta.url))
const ExcelJS: typeof import("../../../edutrack-api/node_modules/exceljs") = apiRequire("exceljs")

async function workbook(headers: string[], rows: Array<Array<string | number>>) {
  const book = new ExcelJS.Workbook()
  const sheet = book.addWorksheet("Données")
  sheet.addRow(headers)
  for (const row of rows) sheet.addRow(row)
  return { name: "c17.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(await book.xlsx.writeBuffer()) }
}

test("C17 : parcours continu sur une école neuve", async ({ page, browser }) => {
  test.setTimeout(240_000)
  page.setDefaultTimeout(10_000)
  const suffix = Date.now().toString()
  const subdomain = `c17-${suffix}`
  const schema = `school_${subdomain.replaceAll("-", "_")}`
  const directorPhone = `22507${suffix.slice(-8)}`
  const schoolName = `École C17 ${suffix}`

  await page.goto("/admin/login")
  await page.getByLabel("Identifiant", { exact: true }).fill("superadmin.integration@edutrack.local")
  await page.getByLabel("Mot de passe", { exact: true }).fill("SuperAdmin!2024")
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page).toHaveURL(/\/admin$/)
  const menu = page.getByRole("button", { name: "Ouvrir le menu de navigation" })
  await menu.click()
  await page.getByRole("link", { name: "Écoles", exact: true }).first().click()
  await page.getByRole("button", { name: "Créer une école" }).click()
  const dialog = page.getByRole("dialog", { name: "Nouvelle école" })
  await dialog.getByLabel("Nom", { exact: true }).fill(schoolName)
  await dialog.getByLabel("Sous-domaine").fill(subdomain)
  await dialog.getByLabel("Ville").fill("Abidjan")
  await dialog.getByLabel("Adresse").fill("Rue C17, Cocody")
  await dialog.getByRole("combobox").nth(0).click()
  await page.getByRole("option", { name: "Secondaire" }).click()
  await dialog.getByLabel("Nom complet").fill("Directeur C17")
  await dialog.getByLabel("Téléphone").fill(directorPhone)
  const year = new Date().getUTCFullYear()
  await dialog.getByLabel("Année scolaire active").fill(`09/${year} - 06/${year + 1}`)
  await fillSchoolPlanStep(dialog)
  const created = page.waitForResponse((response) => response.url().endsWith("/admin/schools") && response.request().method() === "POST")
  await dialog.getByRole("button", { name: "Créer l'école" }).click()
  const creation = await created
  expect(creation.status(), await creation.text()).toBe(201)
  const tenantId = (await creation.json() as { tenantId: string }).tenantId
  const directorPassword = await dialog.getByText("Mot de passe généré").locator("..").locator("dd").innerText()
  await dialog.getByRole("button", { name: "Accéder à la config école" }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/schools/${tenantId}`))
  await page.getByRole("tab", { name: "Cycle scolaire" }).click()
  await expect(page.getByText("Aucune année scolaire active pour cette école.")).toBeVisible()
  await page.getByLabel("Libellé", { exact: true }).fill(`${year}-${year + 1}`)
  await page.getByLabel("Date de début").fill(`${year}-09-01`)
  await page.getByLabel("Date de fin", { exact: true }).fill(`${year + 1}-06-30`)
  await page.getByRole("button", { name: "Ouvrir la nouvelle année scolaire" }).click()
  await page.getByRole("button", { name: "Confirmer l'ouverture" }).click()
  await expect(page.getByText(`${year}-${year + 1}`, { exact: true }).first()).toBeVisible()

  const context = await browser.newContext({ baseURL: "http://127.0.0.1:5174", viewport: { width: 1280, height: 900 } })
  await context.route("**/api/v1/**", async (route) => {
    const headers = { ...route.request().headers(), "x-tenant-schema": schema }
    delete headers["x-tenant-subdomain"]
    await route.continue({ headers })
  })
  try {
    const director = await context.newPage()
    director.setDefaultTimeout(10_000)
    await returningUser(director)
    await director.goto("/login")
    await director.getByLabel("Identifiant", { exact: true }).fill(directorPhone)
    await director.getByLabel("Mot de passe", { exact: true }).fill(directorPassword)
    const signedIn = director.waitForResponse((response) => response.url().includes("/auth/login/") && response.request().method() === "POST")
    await director.getByRole("button", { name: "Se connecter" }).click()
    const directorLogin = await signedIn
    expect(directorLogin.status()).toBe(200)
    // Audit T12 (C5) : depuis F-T7-36, le directeur d'une école neuve choisit son mot de passe au premier
    // accès ; l'ancien jeton est révoqué, celui renvoyé par le changement le remplace.
    const token = await completeFirstLogin(director, directorPassword, `C17-Direction-${suffix}A1`)
      ?? (await directorLogin.json() as { accessToken: string }).accessToken
    const headers = { authorization: `Bearer ${token}`, "x-tenant-schema": schema }
    // Accueil du directeur (première connexion) avant l'assistant.
    await expect(director).toHaveURL(/\/bienvenue/)
    await director.getByRole("button", { name: "Voir les étapes" }).click()
    await director.getByRole("button", { name: "Commencer la configuration" }).click()
    await expect(director).toHaveURL(/\/onboarding/)
    // L'étape 1 n'est acquise qu'après validation par le directeur, même préremplie à la création
    // (onboarding.progress.ts) : l'assistant ouvre l'étape 1 avec l'adresse reprise.
    await expect(director.getByRole("heading", { name: "Informations de l'école" })).toBeVisible()
    await expect(director.getByLabel("Adresse", { exact: true })).toHaveValue("Rue C17, Cocody")
    await director.getByLabel("Téléphone du directeur", { exact: true }).fill(directorPhone)
    await director.getByRole("button", { name: "Enregistrer et continuer" }).click()
    await expect(director.getByRole("heading", { name: "Référentiel scolaire" })).toBeVisible()
    await expect(director.getByRole("button", { name: /Ajouter le professeur|Ajouter l’élève|Ajouter un créneau/ })).toHaveCount(0)

    // Audit T12 (C5) : le lien de retour s'intitule « Retour à la configuration ».
    await director.getByRole("link", { name: "Configurer les niveaux" }).click()
    await director.getByRole("button", { name: "Ajouter un niveau" }).first().click()
    const levelDialog = director.getByRole("dialog")
    await levelDialog.getByLabel("Nom du niveau").fill("Niveau C17")
    await levelDialog.getByRole("button", { name: "Enregistrer", exact: true }).click()
    await expect(levelDialog).toHaveCount(0)
    await director.getByRole("link", { name: "Retour à la configuration", exact: true }).click()
    await director.getByRole("link", { name: "Configurer les matières" }).click()
    await director.getByRole("button", { name: "Ajouter une matière" }).first().click()
    const subjectDialog = director.getByRole("dialog")
    await subjectDialog.getByLabel("Matière", { exact: true }).fill("Mathématiques C17")
    await subjectDialog.getByRole("checkbox").check()
    await subjectDialog.getByRole("button", { name: "Ajouter aux niveaux" }).click()
    await expect(subjectDialog).toHaveCount(0)
    await director.getByRole("link", { name: "Retour à la configuration", exact: true }).click()
    await director.getByRole("button", { name: "Continuer", exact: true }).click()
    await expect(director.getByRole("heading", { name: "Salles et frais" })).toBeVisible()

    await director.getByRole("link", { name: "Configurer les salles" }).click()
    await director.getByRole("button", { name: "Ajouter une salle" }).click()
    const roomDialog = director.getByRole("dialog", { name: "Ajouter une salle" })
    // Audit T12 (C5) : champ désormais étiqueté « Nom de la salle » (plus d'indication de saisie).
    await roomDialog.getByLabel("Nom de la salle", { exact: true }).fill("Salle C17")
    await roomDialog.getByRole("button", { name: "Ajouter", exact: true }).click()
    await expect(roomDialog).toHaveCount(0)
    await director.getByRole("link", { name: "Retour à la configuration", exact: true }).click()
    await director.getByRole("link", { name: "Configurer les frais" }).click()
    // Audit T12 (C5) : page de frais de l'assistant refaite (année active fixe, niveau choisi par bouton,
    // montant d'inscription obligatoire, échéancier facultatif).
    await expect(director.getByText(`Année ${year}-${year + 1}`, { exact: true })).toBeVisible()
    await director.getByRole("button", { name: "Niveau C17", exact: true }).click()
    await director.getByLabel("Montant annuel de scolarité (FCFA)").fill("120000")
    await director.getByLabel("Montant minimum à verser à l’inscription (FCFA)").fill("25000")
    await director.getByRole("button", { name: "Enregistrer les frais" }).click()
    await expect(director.getByText("Frais enregistrés", { exact: true })).toBeVisible()
    await director.getByRole("link", { name: "Retour à la configuration", exact: true }).click()
    await director.getByRole("button", { name: "Continuer", exact: true }).click()
    await expect(director.getByRole("heading", { name: "Profils à préparer (Facultatif)" })).toBeVisible()
    // Audit T12 (C5) : action renommée « Importer les professeurs ».
    await director.getByRole("link", { name: "Importer les professeurs" }).click()
    const professorFile = await workbook(
      ["Matricule", "Nom*", "Prénom*", "Type*", "Email", "Taux horaire FCFA"],
      [[`T-C17-${suffix}`, "Professeur", "C17", "vacataire", `c17-${suffix}@example.ci`, 5000]],
    )
    await director.locator('input[type="file"]').setInputFiles(professorFile)
    await director.getByRole("button", { name: "Suivant →" }).click()
    await expect(director.getByRole("button", { name: "Importer →" })).toBeEnabled()
    await director.getByRole("button", { name: "Importer →" }).click()
    await expect(director.getByText(/1 enregistrements importés/).first()).toBeVisible()
    await director.getByRole("link", { name: "Retour à la configuration", exact: true }).click()
    await expect(director.getByText("Profils disponibles", { exact: true })).toBeVisible()
    await director.getByRole("button", { name: "Continuer sans import" }).click()
    await expect(director.getByRole("button", { name: "Accéder au tableau de bord" })).toBeEnabled()
    await director.getByRole("button", { name: "Accéder au tableau de bord" }).click()
    await director.getByRole("button", { name: "Entrer directement" }).click()
    await expect(director).toHaveURL(/\/dashboard$/)

    const teachersBefore = await director.request.get(`${process.env.E2E_API_URL}/teachers`, { headers, params: { search: `T-C17-${suffix}`, limit: 100 } })
    expect(teachersBefore.status()).toBe(200)
    const teacher = (await teachersBefore.json()).data[0] as { id: string; teaching_assignments: unknown[]; name: string }
    expect(teacher.teaching_assignments).toEqual([])
    const classesBefore = await director.request.get(`${process.env.E2E_API_URL}/classes`, { headers })
    expect((await classesBefore.json()).classes).toHaveLength(0)

    await navigateMenu(director, "Vie scolaire", "Inscriptions")
    await director.getByRole("link", { name: "Nouvelle inscription" }).click()
    await director.getByLabel("Prénom *", { exact: true }).fill("Élève")
    await fillEnrollmentIdentity(director)
    await director.getByLabel("Nom *", { exact: true }).fill("C17")
    const matricule = `E-C17-${suffix}`
    await director.getByLabel("Matricule (facultatif)").fill(matricule)
    await expect(director.getByText(`Année scolaire active ${year}-${year + 1}`)).toBeVisible()
    await director.getByRole("combobox", { name: "Niveau visé" }).click()
    await director.getByRole("option", { name: "Niveau C17", exact: true }).click()
    await director.getByRole("button", { name: "Créer une classe", exact: true }).click()
    const className = `Classe C17 ${suffix}`
    await director.getByLabel("Libellé de la classe", { exact: true }).fill(className)
    await director.getByRole("button", { name: "Enregistrer", exact: true }).click()
    await expect(director.getByRole("dialog")).toHaveCount(0)
    await director.getByRole("button", { name: "Retour à l’inscription", exact: true }).click()
    await director.getByRole("button", { name: "Créer et continuer" }).click()
    await expect(director.getByText("Documents requis", { exact: true })).toBeVisible()
    await director.getByRole("button", { name: "Terminer le dossier" }).click()
    await expect(director).toHaveURL(/\/enrollments$/)
    await expect(director.getByRole("row").filter({ hasText: className })).toBeVisible()

    await director.goto(`/teachers/${teacher.id}`)
    await director.getByRole("tab", { name: "Infos", exact: true }).click()
    // Audit T12 (C5) : l'onglet Infos s'ouvre en lecture ; « Modifier » passe en édition (10/11).
    await director.getByRole("tabpanel").getByRole("button", { name: "Modifier", exact: true }).click()
    await director.getByRole("button", { name: "Ajouter un bloc" }).click()
    await director.getByRole("combobox", { name: "Matière du bloc 1" }).click()
    await director.getByRole("option", { name: "Mathématiques C17", exact: true }).click()
    await director.getByRole("button", { name: "Modifier les classes du bloc 1" }).click()
    await director.getByRole("menuitemcheckbox").filter({ hasText: className }).click()
    await director.keyboard.press("Escape")
    const savedTeacher = director.waitForResponse((response) => response.url().endsWith(`/teachers/${teacher.id}`) && response.request().method() === "PUT")
    await director.getByRole("button", { name: "Enregistrer", exact: true }).click()
    expect((await savedTeacher).status()).toBe(200)
    const rereadTeacher = await director.request.get(`${process.env.E2E_API_URL}/teachers/${teacher.id}`, { headers })
    expect((await rereadTeacher.json()).teaching_assignments).toHaveLength(1)

    await director.goto("/academic/classes")
    await director.getByRole("row", { name: new RegExp(className) }).getByRole("button", { name: "Modifier" }).click()
    const classDialog = director.getByRole("dialog", { name: "Modifier la classe" })
    await classDialog.getByRole("combobox", { name: "Professeur principal" }).click()
    await director.getByRole("option", { name: new RegExp(`T-C17-${suffix}`) }).click()
    await classDialog.getByRole("button", { name: "Enregistrer" }).click()
    await expect(classDialog).toHaveCount(0)

    await navigateMenu(director, "Vie scolaire", "Emploi du temps")
    await expect(director.locator('[data-tour="schedule-add-btn"]')).toHaveCount(0)
    await director.getByRole("button", { name: "Importer l'EDT", exact: true }).click()
    const start = new Date()
    start.setUTCHours(0, 0, 0, 0)
    start.setUTCDate(start.getUTCDate() + ((8 - start.getUTCDay()) % 7 || 7))
    const end = new Date(start)
    end.setUTCDate(start.getUTCDate() + 6)
    await director.getByLabel("Du lundi", { exact: true }).fill(start.toISOString().slice(0, 10))
    await director.getByLabel("Au dimanche", { exact: true }).fill(end.toISOString().slice(0, 10))
    const timetable = await workbook(
      ["Nom professeur*", "Classe*", "Matière*", "Jour*", "Créneau*", "Salle"],
      [[teacher.name, className, "Mathématiques C17", "Lundi", "08:00 - 09:00", "Salle C17"]],
    )
    await director.locator('input[type="file"]').setInputFiles(timetable)
    await director.getByRole("button", { name: "Suivant →" }).click()
    await expect(director.getByRole("button", { name: "Importer →" })).toBeEnabled()
    const importedTimetable = director.waitForResponse((response) => response.url().endsWith("/import/schedule/confirm") && response.request().method() === "POST")
    await director.getByRole("button", { name: "Importer →" }).click()
    expect((await importedTimetable).status()).toBe(200)
    await navigateMenu(director, "Vie scolaire", "Emploi du temps")
    await director.getByRole("button", { name: "Semaine suivante", exact: true }).click()
    await expect(director.locator('[data-tour="schedule-add-btn"]')).toBeEnabled()

    // A second level in the same school exercises the cashier's missing-plan return path.
    await director.goto("/academic/levels")
    await director.getByRole("button", { name: "Ajouter un niveau" }).first().click()
    const noPlanLevel = "Niveau sans frais C17"
    const secondLevelDialog = director.getByRole("dialog")
    await secondLevelDialog.getByLabel("Nom du niveau").fill(noPlanLevel)
    await secondLevelDialog.getByRole("button", { name: "Enregistrer", exact: true }).click()
    await expect(secondLevelDialog).toHaveCount(0)
    await navigateMenu(director, "Vie scolaire", "Inscriptions")
    await director.getByRole("link", { name: "Nouvelle inscription" }).click()
    await director.getByLabel("Prénom *", { exact: true }).fill("Sans frais")
    await fillEnrollmentIdentity(director)
    await director.getByLabel("Nom *", { exact: true }).fill("C17")
    await director.getByLabel("Matricule (facultatif)").fill(`E-C17-NOPLAN-${suffix}`)
    await expect(director.getByText(`Année scolaire active ${year}-${year + 1}`)).toBeVisible()
    await director.getByRole("combobox", { name: "Niveau visé" }).click()
    await director.getByRole("option", { name: noPlanLevel, exact: true }).click()
    await director.getByRole("button", { name: "Créer une classe", exact: true }).click()
    const classWithoutPlan = `Classe sans frais C17 ${suffix}`
    await director.getByLabel("Libellé de la classe", { exact: true }).fill(classWithoutPlan)
    await director.getByRole("button", { name: "Enregistrer", exact: true }).click()
    await expect(director.getByRole("dialog")).toHaveCount(0)
    await director.getByRole("button", { name: "Retour à l’inscription", exact: true }).click()
    await director.getByRole("button", { name: "Créer et continuer" }).click()
    await director.getByRole("button", { name: "Terminer le dossier" }).click()
    await expect(director).toHaveURL(/\/enrollments$/)
    await openRowAction(director, director.getByRole("row").filter({ hasText: classWithoutPlan }), "Caisse")
    const paymentPath = new URL(director.url()).pathname
    await expect(director.getByText(new RegExp(`Les frais du niveau ${noPlanLevel}`))).toBeVisible()
    await director.getByRole("link", { name: "Configurer les frais" }).click()
    await expect(director.getByRole("combobox", { name: "Niveau", exact: true })).toContainText(noPlanLevel)
    await director.getByLabel("Montant total de scolarité annuel", { exact: true }).fill("120000")
    await director.getByLabel("Montant minimum à verser à l’inscription", { exact: true }).fill("25000")
    await director.getByLabel("Date seuil", { exact: true }).fill(new Date().toISOString().slice(0, 10))
    await director.getByLabel("Cumul attendu", { exact: true }).fill("120000")
    const savedPlan = director.waitForResponse((response) => response.url().includes("/tuition-plans/levels/") && response.request().method() === "PUT")
    await director.getByRole("button", { name: "Enregistrer le plan", exact: true }).click()
    expect((await savedPlan).status()).toBe(200)
    await expect(director).toHaveURL(new RegExp(`${paymentPath}$`))
    await director.getByLabel("Montant reçu *", { exact: true }).fill("25000")
    await director.getByLabel("Référence du reçu de caisse *").fill(`RC-C17-${suffix}`)
    const payment = director.waitForResponse((response) => response.url().endsWith("/confirm-payment") && response.request().method() === "POST")
    await director.getByRole("button", { name: /Confirmer 25/ }).click()
    const paymentResult = await payment
    expect(paymentResult.status()).toBe(200)
    expect((await paymentResult.json()).payment).toMatchObject({ amount: 25000, status: "confirmed", schoolReceiptReference: `RC-C17-${suffix}` })
  } finally {
    await context.close()
  }
})
