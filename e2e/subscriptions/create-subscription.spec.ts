import { expect, test, type Locator } from "@playwright/test"
import { loginAsDirectorUI } from "../director/helpers"
import { navigateMenu, returningUser } from "../ui-helpers"

// La liste de la classe se replie dès qu'un élève est choisi : la case disparaît, le récapitulatif la remplace.
async function selectStudent(dialog: Locator) {
  await dialog.getByRole("checkbox", { name: /^RECETTE Aya/ }).click()
  await expect(dialog.getByRole("listitem").filter({ hasText: "RECETTE Aya" })).toBeVisible()
}

// Real API/database. Each mutation targets this test's own newly created parent.
test.beforeEach(async ({ page }) => {
  await returningUser(page)
  await loginAsDirectorUI(page)
  await navigateMenu(page, "Finance", "Abonnements parents")
  await page.getByRole("button", { name: "Nouvel abonnement", exact: true }).click()
  await page.getByRole("button", { name: "Ajouter un autre parent" }).click()
})

test("F31 : crée, annule avec motif puis propose un nouvel abonnement", async ({ page }) => {
  const phone = "2250700008877"
  const dialog = page.getByRole("dialog", { name: "Nouvel abonnement parent" })
  await dialog.getByLabel("Nom complet").fill("Parent Abonnement QA")
  await dialog.getByLabel("Téléphone", { exact: true }).fill(phone)
  await dialog.getByRole("button", { name: "Continuer", exact: true }).click()
  await dialog.getByRole("combobox").click()
  await page.getByRole("option", { name: /^Classe QA/ }).click()
  await selectStudent(dialog)
  await dialog.getByRole("spinbutton").fill("2")
  await dialog.getByRole("button", { name: "Continuer", exact: true }).click()
  // Récapitulatif refondu : libellé « Total » et montant sont deux éléments distincts de la liste de description.
  await expect(dialog.getByRole("term").filter({ hasText: /^Total$/ })).toBeVisible()
  await expect(dialog.getByText(/^2\s*000 FCFA$/)).toBeVisible()
  const created = page.waitForResponse((r) => r.url().endsWith("/subscriptions/parents") && r.request().method() === "POST")
  await dialog.getByRole("button", { name: "Créer l'abonnement" }).click()
  const result = await created
  expect(result.status()).toBe(201)
  expect((await result.json()).subscription.total_amount_fcfa).toBe(2000)
  await expect(dialog.getByText("Accès parent créé", { exact: true })).toBeVisible()
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click()
  await page.reload()
  const row = page.getByRole("row", { name: /Parent Abonnement QA/ })
  await expect(row).toContainText("+225 07 00 00 88 77")
  await expect(row).toContainText("Actif")
  await row.getByRole("button", { name: "Actions pour Parent Abonnement QA" }).click()
  await page.getByRole("menuitem", { name: "Annuler l'abonnement", exact: true }).click()
  const confirmation = page.getByRole("alertdialog")
  await expect(confirmation.getByRole("button", { name: "Annuler l'abonnement", exact: true })).toBeDisabled()
  await confirmation.getByLabel("Motif de l'annulation (obligatoire)").fill("Erreur de durée pour la recette QA")
  const cancelled = page.waitForResponse((r) => r.url().endsWith("/cancel") && r.request().method() === "PATCH")
  await confirmation.getByRole("button", { name: "Annuler l'abonnement", exact: true }).click()
  expect((await cancelled).status()).toBe(200)
  await page.reload()
  await expect(row).toContainText("Annulé")
  // Règle serveur : un abonnement annulé ne se renouvelle pas (409). La ligne propose donc « Nouvel abonnement »,
  // qui ouvre la création pour ce parent, comme son dossier.
  await expect(row.getByRole("button", { name: /^Renouveler/ })).toHaveCount(0)
  await row.getByRole("button", { name: "Nouvel abonnement pour Parent Abonnement QA" }).click()
  const again = page.getByRole("dialog", { name: "Nouvel abonnement parent" })
  await expect(again.getByLabel("Rechercher un parent lié à un élève")).toHaveValue("+225 07 00 00 88 77")
})

test("F31 : refuse les numéros invalides avant de choisir les enfants", async ({ page }) => {
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Nom complet").fill("Parent Validation QA")
  for (const phone of ["070000", "07000000"]) {
    await dialog.getByLabel("Téléphone", { exact: true }).fill(phone)
    await expect(dialog.getByText("Saisissez un numéro à 10 chiffres, par exemple 07 01 23 45 67.")).toBeVisible()
    await expect(dialog.getByRole("button", { name: "Continuer", exact: true })).toBeDisabled()
  }
  await dialog.getByLabel("Téléphone", { exact: true }).fill("2250700008866")
  await expect(dialog.getByRole("button", { name: "Continuer", exact: true })).toBeEnabled()
})

test("F31 : ferme puis réinitialise le formulaire", async ({ page }) => {
  await page.getByLabel("Nom complet").fill("Parent À Effacer")
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Nouvel abonnement", exact: true }).click()
  await page.getByRole("button", { name: "Ajouter un autre parent" }).click()
  await expect(page.getByLabel("Nom complet")).toHaveValue("")
})

// Décision du 06/12 : un abonnement encore actif se prolonge ; la prolongation commence au lendemain de
// l'échéance, le parent reste couvert sans interruption.
test("F31 : prolonge un abonnement actif à partir du lendemain de son échéance", async ({ page }) => {
  const phone = "2250700008879"
  const dialog = page.getByRole("dialog", { name: "Nouvel abonnement parent" })
  await dialog.getByLabel("Nom complet").fill("Parent Prolongation QA")
  await dialog.getByLabel("Téléphone", { exact: true }).fill(phone)
  await dialog.getByRole("button", { name: "Continuer", exact: true }).click()
  await dialog.getByRole("combobox").click()
  await page.getByRole("option", { name: /^Classe QA/ }).click()
  await selectStudent(dialog)
  await dialog.getByRole("spinbutton").fill("1")
  await dialog.getByRole("button", { name: "Continuer", exact: true }).click()
  const created = page.waitForResponse((r) => r.url().endsWith("/subscriptions/parents") && r.request().method() === "POST")
  await dialog.getByRole("button", { name: "Créer l'abonnement" }).click()
  const createdBody = await (await created).json()
  const currentEndsAt: string = createdBody.subscription.ends_at
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click()
  await page.reload()

  const row = page.getByRole("row", { name: /Parent Prolongation QA/ })
  await expect(row).toContainText("Actif")
  await expect(row.getByRole("button", { name: /^Renouveler/ })).toHaveCount(0)
  await row.getByRole("button", { name: "Prolonger l'abonnement de Parent Prolongation QA" }).click()

  const extend = page.getByRole("dialog", { name: "Prolonger l'abonnement" })
  await expect(extend.getByText(/le parent reste couvert sans interruption/)).toBeVisible()
  const previewed = page.waitForResponse((r) => r.url().includes("/renewal-preview") && r.url().includes("duration_months=2"))
  await extend.getByLabel("Durée").fill("2")
  const preview = await (await previewed).json()
  const [child] = preview.children
  const dayAfter = new Date(`${currentEndsAt}T00:00:00.000Z`)
  dayAfter.setUTCDate(dayAfter.getUTCDate() + 1)
  expect(child.kind).toBe("extension")
  expect(child.starts_at).toBe(dayAfter.toISOString().slice(0, 10))
  const frDate = (iso: string) => iso.split("-").reverse().join("/")
  await expect(extend.getByRole("list", { name: "Période de chaque enfant" }))
    .toContainText(`prolongé du ${frDate(child.starts_at)} au ${frDate(child.ends_at)}`)

  const renewed = page.waitForResponse((r) => r.url().endsWith("/renew") && r.request().method() === "POST")
  await extend.getByRole("button", { name: "Prolonger", exact: true }).click()
  const result = await renewed
  expect(result.status()).toBe(201)
  expect((await result.json()).children[0]).toMatchObject({ kind: "extension", starts_at: child.starts_at, ends_at: child.ends_at })
  await expect(extend).toBeHidden()
  await page.reload()
  await expect(row).toContainText("Actif")
})
