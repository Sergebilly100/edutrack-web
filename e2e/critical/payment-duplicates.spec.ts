import { expect, test, type Page } from "@playwright/test"
import { enrollmentEntry, fillEnrollmentIdentity, navigateMenu, openRowAction, returningUser } from "../ui-helpers"

// Refonte caisse du 04/12 : détection des paiements en double, de bout en bout (navigateur → API réelle → PostgreSQL).
// Règles serveur (finance/payment-duplicates.ts) :
//  - référence déjà portée par un paiement du MÊME élève → refus (409 PAYMENT_REFERENCE_ALREADY_USED) ;
//  - référence portée par un AUTRE élève, ou même montant pour le même élève sous 7 jours → doublon probable
//    (409 PAYMENT_POSSIBLE_DUPLICATE), enregistrable seulement par une confirmation explicite.

async function loginDirector(page: Page) {
  await returningUser(page)
  await page.goto("/login")
  await page.getByLabel("Identifiant", { exact: true }).fill("2250701234567")
  await page.getByLabel("Mot de passe", { exact: true }).fill("director2024")
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

async function enrollNewStudent(page: Page, firstName: string, matricule: string) {
  await navigateMenu(page, "Vie scolaire", "Inscriptions")
  await page.getByRole("link", { name: "Nouvelle inscription" }).click()
  await page.getByLabel("Prénom *", { exact: true }).fill(firstName)
  await fillEnrollmentIdentity(page)
  await page.getByLabel("Nom *", { exact: true }).fill("Doublon")
  await page.getByLabel("Matricule (facultatif)").fill(matricule)
  await page.getByRole("combobox", { name: "Classe visée *", exact: true }).click()
  await page.getByRole("option", { name: /Classe inscription QA/ }).click()
  await page.getByRole("button", { name: "Créer et continuer" }).click()
  await expect(page.getByText("Documents requis", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Terminer le dossier" }).click()
  await expect(page).toHaveURL(/\/enrollments$/)
  await openRowAction(page, enrollmentEntry(page, new RegExp(`Doublon ${firstName}`, "i")), "Caisse")
}

const confirmPayment = (page: Page) =>
  page.waitForResponse((r) => r.url().endsWith("/confirm-payment") && r.request().method() === "POST")
const recordPayment = (page: Page) =>
  page.waitForResponse((r) => /\/api\/v1\/payments$/.test(r.url()) && r.request().method() === "POST")

test("Caisse et saisie rapide : doublon certain refusé, doublon probable seulement sur confirmation", async ({ page }) => {
  test.setTimeout(120_000)
  const suffix = Date.now().toString().slice(-6)
  const reference = `DUP-${suffix}`
  await loginDirector(page)

  // 1. Premier élève : encaissement normal avec la référence de reçu.
  await enrollNewStudent(page, `Un${suffix}`, `QA-DUP1-${suffix}`)
  await page.getByLabel("Montant reçu *").fill("25000")
  await page.getByLabel("Référence du reçu de caisse *").fill(reference)
  const first = confirmPayment(page)
  await page.getByRole("button", { name: /Confirmer 25/ }).click()
  expect((await first).status()).toBe(200)
  await expect(page).toHaveURL(/\/enrollments$/)

  // 2. Second élève, même reçu : doublon probable (reçu partagé), rien n'est enregistré sans confirmation.
  await enrollNewStudent(page, `Deux${suffix}`, `QA-DUP2-${suffix}`)
  await page.getByLabel("Montant reçu *").fill("25000")
  await page.getByLabel("Référence du reçu de caisse *").fill(reference)
  const probable = confirmPayment(page)
  await page.getByRole("button", { name: /Confirmer 25/ }).click()
  const probableResponse = await probable
  expect(probableResponse.status()).toBe(409)
  expect(await probableResponse.json()).toMatchObject({ code: "PAYMENT_POSSIBLE_DUPLICATE", context: { field: "schoolReceiptReference" } })
  const warning = page.getByRole("alert").filter({ hasText: `La référence « ${reference} » figure déjà sur le paiement d’un autre élève` })
  await expect(warning).toBeVisible()
  // Entrée ou le bouton principal ne passent pas outre : seul le bouton dédié confirme.
  await expect(page.getByRole("button", { name: /Confirmer 25/ })).toBeDisabled()
  const confirmed = confirmPayment(page)
  await warning.getByRole("button", { name: "C’est un second versement : confirmer" }).click()
  const confirmedResponse = await confirmed
  expect(confirmedResponse.status()).toBe(200)
  expect(confirmedResponse.request().postDataJSON()).toMatchObject({ confirmDuplicate: true })
  expect((await confirmedResponse.json()).payment).toMatchObject({ amount: 25000, status: "confirmed", schoolReceiptReference: reference })
  await expect(page).toHaveURL(/\/enrollments$/)

  // 3. Saisie rapide pour le premier élève, même référence : doublon certain, refusé sans recours.
  await page.goto("/finance/encaissements")
  await page.getByRole("tab", { name: "Enregistrement" }).click()
  // La saisie travaille toujours sur la dernière ligne (une ligne enregistrée reste affichée, figée).
  const pickStudent = async () => {
    await page.getByLabel("Nom ou matricule").filter({ visible: true }).last().fill(`QA-DUP1-${suffix}`)
    await page.getByRole("option", { name: new RegExp(`Doublon Un${suffix}`, "i") }).click()
  }
  const amountField = () => page.getByLabel("Montant", { exact: true }).filter({ visible: true }).last()
  const referenceField = () => page.getByLabel("Référence", { exact: true }).filter({ visible: true }).last()
  const saveButton = () => page.getByRole("button", { name: "Enregistrer et continuer" }).filter({ visible: true }).last()

  await pickStudent()
  await amountField().fill("5000")
  await referenceField().fill(reference)
  const blocked = recordPayment(page)
  await saveButton().click()
  const blockedResponse = await blocked
  expect(blockedResponse.status()).toBe(409)
  expect(await blockedResponse.json()).toMatchObject({ code: "PAYMENT_REFERENCE_ALREADY_USED" })
  await expect(page.getByRole("alert").filter({ hasText: `Ce paiement est déjà dans le système pour cet élève : la référence « ${reference} »` })).toBeVisible()
  await expect(page.getByRole("button", { name: "C’est un second versement : enregistrer" })).toHaveCount(0)

  // Nouvelle référence : enregistré.
  await referenceField().fill(`${reference}-B`)
  const saved = recordPayment(page)
  await saveButton().click()
  expect((await saved).status()).toBeLessThan(300)
  await expect(page.getByText("Paiement enregistré", { exact: true }).filter({ visible: true }).first()).toBeVisible()

  // 4. Même montant pour le même élève, sans référence : doublon probable, enregistré seulement sur confirmation.
  await pickStudent()
  await amountField().fill("5000")
  const similar = recordPayment(page)
  await saveButton().click()
  const similarResponse = await similar
  expect(similarResponse.status()).toBe(409)
  expect(await similarResponse.json()).toMatchObject({ code: "PAYMENT_POSSIBLE_DUPLICATE" })
  await expect(page.getByRole("alert").filter({ hasText: "Un paiement similaire est déjà dans le système pour cet élève" })).toBeVisible()
  const second = recordPayment(page)
  await page.getByRole("button", { name: "C’est un second versement : enregistrer" }).filter({ visible: true }).click()
  const secondResponse = await second
  expect(secondResponse.status()).toBeLessThan(300)
  expect(secondResponse.request().postDataJSON()).toMatchObject({ amount: 5000, confirmDuplicate: true })
})
