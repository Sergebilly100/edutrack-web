import { expect, type Locator, type Page } from "@playwright/test"

// Les visites guidées ne démarrent plus jamais seules : il n'y a plus de clé à forcer.
// La fonction est conservée pour les parcours qui l'appellent encore (no-op volontaire).
export async function returningUser(_page: Page) {}

export async function navigateMenu(page: Page, group: string, label: string) {
  const open = page.getByRole("button", { name: "Ouvrir le menu de navigation" })
  // Audit T12 (C5) : le nom d'un groupe peut être suivi de sa pastille « N action(s) à effectuer : … ».
  const escaped = group.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const toggle = page.getByRole("button", { name: new RegExp(`^${escaped}( \\d+ actions? à effectuer|$)`) })
  await expect(open.or(toggle).first()).toBeVisible()
  if (await open.isVisible()) await open.click()
  await expect(toggle).toBeVisible()
  if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click()
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  await page.getByRole("link", { name: new RegExp(`^${escapedLabel}( \\d+ actions? à effectuer|$)`) }).click()
}

/** Audit T12 (C5) : l'inscription exige l'identité depuis le 07/11 (lieu de naissance, sexe, nationalité, redoublant). */
export async function fillEnrollmentIdentity(page: Page) {
  await page.getByLabel("Lieu de naissance *", { exact: true }).fill("Abidjan")
  // Refonte du 04/12 : les choix sont des cartes, le rond radio est masqué : on touche la carte.
  await page.getByRole("radiogroup", { name: /^Sexe/ }).getByText("Féminin", { exact: true }).click()
  await page.getByRole("button", { name: "Nationalité *" }).click()
  await page.getByRole("option", { name: "Côte d'Ivoire", exact: true }).click()
  await page.getByRole("radiogroup", { name: /^Redoublant/ }).getByText("Non", { exact: true }).click()
}

/**
 * Audit T12 (C5) : un compte créé par la direction choisit son mot de passe au premier accès (F-T7-26/36).
 * Renvoie le nouveau jeton (l'ancien est révoqué par le changement).
 */
export async function completeFirstLogin(page: Page, temporaryPassword: string, newPassword: string) {
  await expect(page).toHaveURL(/\/account\/first-login-password/)
  await page.getByLabel("Mot de passe temporaire", { exact: true }).fill(temporaryPassword)
  await page.getByLabel("Nouveau mot de passe", { exact: true }).fill(newPassword)
  await page.getByLabel("Confirmer le nouveau mot de passe", { exact: true }).fill(newPassword)
  const changed = page.waitForResponse((response) => response.url().endsWith("/auth/change-password") && response.request().method() === "POST")
  await page.getByRole("button", { name: "Mettre à jour le mot de passe" }).click()
  const response = await changed
  expect(response.status()).toBe(200)
  await expect(page).not.toHaveURL(/\/account\/first-login-password/)
  return (await response.json() as { accessToken?: string }).accessToken
}

/** Audit T12 (C5) : les actions d'une ligne d'inscription sont regroupées dans le menu « Actions pour … ». */
export async function openRowAction(page: Page, row: Locator, action: string) {
  await row.getByRole("button", { name: /^Actions pour / }).click()
  await page.getByRole("menuitem", { name: action, exact: true }).click()
}

/** Audit T12 (C5) : une inscription est une ligne de tableau sur bureau et une carte sur téléphone
 * (F-T12-15 : `article` à lien étiré, actions hors du lien). */
export function enrollmentEntry(page: Page, pattern: RegExp) {
  return page.getByRole("row", { name: pattern }).or(page.getByRole("article").filter({ hasText: pattern })).first()
}

/**
 * Après `goto("/login")` : vrai si le formulaire est affiché, faux si une session existante a renvoyé
 * ailleurs. L'adresse seule ne suffit pas, la redirection arrive après le premier rendu.
 */
export async function showsLoginForm(page: Page) {
  const identifier = page.getByLabel("Identifiant")
  await expect.poll(async () => /\/(dashboard|onboarding)(\/|\?|$)/.test(page.url()) || await identifier.isVisible(), { timeout: 15000 }).toBe(true)
  return identifier.isVisible()
}
