import { expect, type Locator, type Page } from "@playwright/test"

// Les visites guidées ne démarrent plus jamais seules : il n'y a plus de clé à forcer.
// En revanche l'invitation « installer l'application et activer les notifications » s'ouvre seule
// sur l'accueil prof et parent après quelques secondes : un habitué l'a déjà reportée.
export async function returningUser(page: Page) {
  await page.addInitScript(() => {
    const later = JSON.stringify({ snoozedUntil: Date.now() + 365 * 24 * 60 * 60 * 1000, snoozeCount: 1 })
    window.localStorage.setItem("ivoiredu-device-invite-user", later)
    window.localStorage.setItem("ivoiredu-device-invite-parent", later)
  })
}

/**
 * Connecte le parent de la fixture QA dans ce test. Une session enregistrée partagée ne suffit plus :
 * le jeton de rafraîchissement est à usage unique (rotation), deux tests qui le rejouent se font révoquer.
 */
export async function loginParentUI(page: Page) {
  const phone = process.env.E2E_PARENT_PHONE
  const password = process.env.E2E_PARENT_PASSWORD
  if (!phone || !password) throw new Error("Set E2E_PARENT_PHONE / E2E_PARENT_PASSWORD, or use npm run e2e:qa")
  await returningUser(page)
  await page.goto("/parent/login")
  await page.getByLabel("Numéro de téléphone").fill(phone)
  await page.getByLabel("Mot de passe", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Se connecter" }).click()
  await expect(page).toHaveURL(/\/parent\/dashboard$/)
}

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
  const link = page.getByRole("link", { name: new RegExp(`^${escapedLabel}( \\d+ actions? à effectuer|$)`) })
  // Groupes à sous-sections repliables (Finance : Vue d’ensemble, Encaissement…) : on ouvre les
  // sous-sections fermées une à une jusqu'à voir le lien.
  const closedSection = page.getByRole("button", { name: /, fermé$/ })
  for (let attempt = 0; attempt < 8 && !(await link.isVisible()); attempt += 1) {
    if (await closedSection.count() === 0) break
    await closedSection.first().click()
  }
  await link.click()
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

/**
 * Zone de toucher réelle d'un contrôle sur écran tactile. Depuis le 02/12 (choix de la direction
 * produit), les contrôles restent dessinés à 40 px et un `::after` invisible porte la zone à 48 px
 * (`src/index.css`, `@media (pointer: coarse)`). La boîte de l'élément ne suffit donc plus :
 * on prend la plus grande des deux. À mesurer dans un contexte `hasTouch`.
 */
export async function touchTargetSize(locator: Locator) {
  return locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const after = getComputedStyle(element, "::after")
    const zone = after.content !== "none" && after.position === "absolute"
      ? { width: parseFloat(after.width) || 0, height: parseFloat(after.height) || 0 }
      : { width: 0, height: 0 }
    return { width: Math.max(box.width, zone.width), height: Math.max(box.height, zone.height) }
  })
}

/**
 * Création d'école en deux étapes depuis le plan personnalisé par école (f4193e30) : après l'étape 1,
 * « Suivant : plan de l’école » ouvre le montant négocié et les quotas, obligatoires.
 */
export async function fillSchoolPlanStep(dialog: Locator, plan: { amountFcfa: string; maxTeachers: string; maxStaff: string } = { amountFcfa: "30000", maxTeachers: "40", maxStaff: "5" }) {
  await dialog.getByRole("button", { name: "Suivant : plan de l’école" }).click()
  await dialog.getByLabel("Montant à verser (FCFA)").fill(plan.amountFcfa)
  await dialog.getByLabel("Professeurs (comptes actifs)").fill(plan.maxTeachers)
  await dialog.getByLabel("Staff administratif (comptes actifs)").fill(plan.maxStaff)
}
