import { expect, test, type Page } from "@playwright/test"
import { returningUser } from "../ui-helpers"

// C44 : échéancier négocié d'un élève, de bout en bout (navigateur → API réelle → PostgreSQL).
// Depuis la refonte des accords, il se crée dans Finance › Accords › Échéanciers négociés › « Nouvel échéancier ».
// Élève utilisé : « Sansabo C16 » (matricule QA-C16-absent), inscrit et confirmé, scolarité 120 000 FCFA sans paiement.

// La sauvegarde (dernier test) crée l'accord : les contrôles de largeur passent avant, sur l'élève encore sans accord.
test.describe.configure({ mode: "serial" })

async function openNewSchedule(page: Page) {
  await returningUser(page)
  await page.goto("/login")
  await page.getByLabel("Identifiant", { exact: true }).fill("2250701234567")
  await page.getByLabel("Mot de passe", { exact: true }).fill("director2024")
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto("/finance/agreements")
  await page.getByRole("tab", { name: "Échéanciers négociés" }).click()
  await page.getByRole("button", { name: "Nouvel échéancier" }).click()
  const dialog = page.getByRole("dialog", { name: "Nouvel échéancier négocié" })
  await dialog.getByRole("combobox", { name: "Élève (nom ou matricule)" }).fill("QA-C16-absent")
  await page.getByRole("option", { name: /Sansabo/ }).click()
  await expect(dialog.getByText("Total à couvrir", { exact: true })).toBeVisible()
  return dialog
}

for (const width of [320, 360, 393]) {
  test(`C44 : l’échéancier négocié reste utilisable à ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    const dialog = await openNewSchedule(page)
    await expect(dialog.getByLabel("Montant de l’échéance 1 (FCFA)")).toBeVisible()
    await expect(dialog.getByRole("button", { name: "Enregistrer", exact: true })).toBeDisabled()
    // Le formulaire tient dans la fenêtre : ni la page ni la boîte de dialogue ne débordent en largeur.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const box = await dialog.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
  })
}

test("C44 : motif, dates croissantes et total exact sont requis avant la sauvegarde", async ({ page }) => {
  const dialog = await openNewSchedule(page)
  const save = dialog.getByRole("button", { name: "Enregistrer", exact: true })
  const year = new Date().getFullYear() + 1

  await dialog.getByLabel("Date de l’échéance 1").fill(`${year}-03-10`)
  await dialog.getByLabel("Montant de l’échéance 1 (FCFA)").fill("40000")
  await dialog.getByRole("button", { name: "Ajouter", exact: true }).click()
  await dialog.getByLabel("Date de l’échéance 2").fill(`${year}-02-10`)
  await dialog.getByLabel("Montant de l’échéance 2 (FCFA)").fill("60000")
  // Total incomplet : 20 000 restent à planifier.
  await expect(dialog.getByText(/20\s?000 FCFA reste à planifier/)).toBeVisible()
  await expect(save).toBeDisabled()

  await dialog.getByLabel("Montant de l’échéance 2 (FCFA)").fill("80000")
  await expect(dialog.getByText(/reste à planifier|en trop/)).toHaveCount(0)
  // Dates non croissantes, puis motif manquant : toujours refusé.
  await expect(save).toBeDisabled()
  await dialog.getByLabel("Date de l’échéance 2").fill(`${year}-04-10`)
  await expect(save).toBeDisabled()
  await dialog.getByLabel("Motif obligatoire").fill("Accord parent documenté")
  await expect(save).toBeEnabled()

  const saved = page.waitForResponse((response) => /\/tuition\/student-schedules\/[^/?]+$/.test(response.url()) && response.request().method() === "PUT")
  await save.click()
  const response = await saved
  expect(response.status()).toBe(200)
  expect(response.request().postDataJSON()).toMatchObject({
    reason: "Accord parent documenté",
    installments: [{ dueDate: `${year}-03-10`, amount: 40000 }, { dueDate: `${year}-04-10`, amount: 80000 }],
  })
  await expect(page.getByText("Échéancier négocié enregistré", { exact: true }).first()).toBeVisible()
  await expect(dialog).toHaveCount(0)
})
