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
  // Le professeur QA est professeur principal décideur de « Classe QA » : depuis la décision de nov. 2026,
  // cette classe ne s'ouvre qu'en « note finale » (ConductPage), l'ancien onglet Décisions renvoie à Conduite.
  await page.goto(`/academic/notes?tab=decisions&classId=${klass.id}&gradingPeriodId=${period.id}`)
  await expect(page).toHaveURL(/tab=conduite/)
  await expect(page.getByRole("combobox", { name: "Classe" })).toContainText("Classe QA · note finale")
  // Sur mobile, le dossier de l'élève s'ouvre dans un panneau « Dossier de conduite » qui propose
  // d'enchaîner sur l'élève suivant à décider.
  const record = page.getByRole("dialog", { name: "Dossier de conduite" })
  await page.getByRole("button", { name: "RECETTE Aya", exact: true }).click()
  for (const name of ["RECETTE Aya", "RECETTE Koffi"]) {
    await expect(record).toContainText(name)
    await record.getByLabel("Note finale / 20").fill("18")
    await record.getByRole("button", { name: "Arrêter la note" }).click()
    await expect(record).toContainText("18/20 arrêtée")
    if (name === "RECETTE Aya") await record.getByRole("button", { name: "Élève suivant à décider : RECETTE Koffi" }).click()
  }
  // Plus aucun élève à décider : le panneau propose « Fermer ».
  await record.getByRole("button", { name: "Fermer", exact: true }).click()
  await expect(record).toHaveCount(0)
  await page.reload()
  // Rechargement immédiat : la liste doit refléter les notes arrêtées (badge « 18/20 »).
  await expect(page.getByRole("button", { name: "RECETTE Aya", exact: true })).toContainText("18/20")
  await expect(page.getByRole("button", { name: "RECETTE Koffi", exact: true })).toContainText("18/20")

  await page.goto(`/academic/notes?classId=${klass.id}&gradingPeriodId=${period.id}`)
  // Audit T12 (C5) : le calcul s'ouvre depuis l'onglet « Moyennes » (calcul démarré par la fixture).
  await page.getByRole("tab", { name: "Moyennes", exact: true }).click()
  await page.getByRole("link", { name: /^(Reprendre le calcul|Consulter le calcul)/ }).first().click()
  await page.getByRole("button", { name: "Voir les moyennes par élève" }).click()
  await page.getByRole("button", { name: "Valider mes moyennes de Mathematiques" }).click()
  // Validation en deux temps : relecture déclarée puis « Valider définitivement ».
  const validation = page.getByRole("dialog", { name: "Valider définitivement les moyennes de Mathematiques ?" })
  await expect(validation.getByRole("button", { name: "Valider définitivement" })).toBeDisabled()
  await validation.getByRole("checkbox", { name: "J’ai relu les moyennes." }).check()
  await validation.getByRole("button", { name: "Valider définitivement" }).click()
  await expect(page.getByText("Moyennes validées", { exact: true })).toBeVisible()

  const parentContext = await browser.newContext({ baseURL: "http://127.0.0.1:5174", viewport: { width: 393, height: 851 } })
  const directorContext = await browser.newContext({ baseURL: "http://127.0.0.1:5174", viewport: { width: 393, height: 851 } })
  parentContext.setDefaultTimeout(10000)
  directorContext.setDefaultTimeout(10000)
  try {
    const parent = await parentContext.newPage()
    // Le choix de l'enfant est désormais un groupe de boutons radio (« Sélectionner un enfant »).
    const pickChild = (name: string) => parent.getByRole("radiogroup", { name: "Sélectionner un enfant" }).getByRole("radio", { name: new RegExp(name) }).click()
    await login(parent, "parent")
    // Tuile « Bulletin <période> » du tableau de bord : absente tant que rien n'est publié.
    const reportTile = parent.getByRole("link").filter({ hasText: "Bulletin Période QA" })
    await expect(reportTile).toHaveCount(0)
    // The dashboard link appears only after publication; exercise the empty protected page directly.
    await parent.goto("/parent/report-cards")
    await pickChild("RECETTE Aya")
    await expect(parent.getByText("Aucun bulletin publié")).toBeVisible()

    const director = await directorContext.newPage()
    await login(director, "director")
    await navigateMenu(director, "Académique", "Bulletins")
    // Audit T12 (C5) : champ « Classe » marqué obligatoire (nom accessible « Classe (obligatoire) »).
    await director.getByLabel(/^Classe/).click()
    await director.getByRole("option", { name: "Classe QA", exact: true }).click()
    await director.getByLabel("Période", { exact: true }).click()
    await director.getByRole("option", { name: /Période QA/ }).click()
    await director.getByRole("button", { name: "Générer les bulletins", exact: true }).click()
    await expect(director.getByRole("row", { name: /RECETTE Aya|Recette Aya/ })).toBeVisible()
    await parent.reload()
    await pickChild("RECETTE Aya")
    await expect(parent.getByText("Aucun bulletin publié")).toBeVisible()
    await director.getByRole("button", { name: "Publier tous les générés" }).click()
    await expect(director.getByRole("row", { name: /RECETTE Aya|Recette Aya/ })).toContainText("Publié")
    await parent.goto("/parent/dashboard")
    await expect(reportTile).toContainText("16,40")
    await reportTile.click()
    await expect(parent).toHaveURL(/\/parent\/report-cards/)
    await parent.reload()
    await pickChild("RECETTE Aya")
    await expect(parent.getByText("16,40/20")).toBeVisible()
    await pickChild("RECETTE Koffi")
    await expect(parent.getByText("16,40/20")).toBeVisible()
  } finally {
    await parentContext.close()
    await directorContext.close()
  }
})

test("F21/F22 : la relance ouvre les paiements du bon enfant et conserve son état lu", async ({ page }) => {
  // Audit T12 (C5) : noms au format « NOM Prénom » ; parents QA abonnés (mode payant, C46).
  await login(page, "parent")
  // La cloche ouvre désormais une fenêtre de notifications (ParentNotificationsPanel), plus une page.
  await page.getByRole("button", { name: /^Voir les notifications/ }).click()
  await expect(page.getByRole("dialog", { name: "Notifications" })).toBeVisible()
  const notification = page.getByRole("button", { name: /Rappel de scolarité.*RECETTE Koffi/ })
  await expect(notification).toContainText("Nouveau")
  const marked = page.waitForResponse((r) => /\/notifications\/[^/]+\/read$/.test(r.url()) && r.request().method() === "PATCH")
  await notification.click()
  expect((await marked).status()).toBe(200)
  await expect(page).toHaveURL(/\/parent\/payments\?student=/)
  // Le choix de l'enfant est désormais un groupe de boutons radio (« Sélectionner un enfant »).
  await expect(page.getByRole("radiogroup", { name: "Sélectionner un enfant" }).getByRole("radio", { name: /RECETTE Koffi/ })).toBeChecked()
  await expect(page.getByRole("region", { name: "Situation financière" })).toContainText("120")
  await page.reload()
  await page.getByRole("button", { name: /^Voir les notifications/ }).click()
  await expect(page.getByRole("button", { name: /Rappel de scolarité.*RECETTE Koffi/ })).not.toContainText("Nouveau")
  await page.getByRole("button", { name: "Tout lire" }).click()
  await expect(page.getByRole("button", { name: "Tout lire" })).toHaveCount(0)
  await page.reload()
  await page.getByRole("button", { name: /^Voir les notifications/ }).click()
  await expect(page.getByRole("dialog", { name: "Notifications" })).toBeVisible()
  await expect(page.getByText("Nouveau", { exact: true })).toHaveCount(0)
})
