import { expect, test, type Page } from "@playwright/test"
import { mockDirectorAuth } from "../director/helpers"
import { touchTargetSize } from "../ui-helpers"
import { buildPermissionCatalogue } from "../../../edutrack-api/src/modules/permissions/permissions.catalogue"
import { PERMISSION_KEYS } from "../../../edutrack-api/src/modules/permissions/permissions.types"

async function mockSettings(page: Page, staff = false) {
  await page.route("https://example.test/**", (route) => route.fulfill({ contentType: "image/png", body: "" }))
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: { data: [], total: 0 } }))
  await mockDirectorAuth(page)
  const school = {
    name: "École C14", subdomain: "ecole-c14", city: "Abidjan", address: "Rue des écoles", plan: "pro",
    maxUsers: 100, canEditSmsTemplate: false, allowTeacherQrSkip: false, logoUrl: null,
  }
  await page.route("**/api/v1/settings/sms-price*", (route) => route.fulfill({ json: { is_enabled: false, monetize_parent_alerts: false, use_real_hours: false } }))
  await page.route("**/api/v1/permissions/config", (route) => route.fulfill({ json: { school, positions: [], users: [], limits: { maxAdminPositions: 10 } } }))
  await page.route("**/api/v1/permissions/config/school", (route) => route.fulfill({ json: { school } }))
  // Identité visuelle (logo, cachet) chargée par l'onglet Général depuis l'ajout du cachet-signature.
  await page.route("**/api/v1/permissions/config/school/identity", (route) => route.fulfill({ json: { logo: null, seal: null, legacy: { stamp: false, signature: false } } }))
  await page.route("**/api/v1/permissions/catalogue", (route) => route.fulfill({ json: buildPermissionCatalogue({
    canEditSmsTemplate: false, smsEnabled: false, monetizeParentAlerts: false,
  }) }))
  if (staff) {
    await page.route("**/api/v1/auth/me*", (route) => route.fulfill({ json: {
      user: { id: "staff-c14", role: "staff", name: "Gestion école", mustChangePassword: false },
      tenant: { id: "tenant-c14", status: "active" },
    } }))
    await page.route("**/api/v1/permissions/me*", (route) => route.fulfill({ json: { permissions: ["settings.school"] } }))
  }
}

for (const width of [360, 393, 1280]) {
  test(`catalogue exhaustif, indisponibilités et cibles tactiles à ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 850 })
    await mockSettings(page)
    await page.goto("/settings?tab=personnel")
    await page.getByRole("button", { name: "Nouveau poste" }).click()
    const dialog = page.getByRole("dialog")
    const domainTriggers = dialog.getByRole("button", { name: /^Permissions : / })
    const domainCount = new Set(buildPermissionCatalogue({ canEditSmsTemplate: false, smsEnabled: false, monetizeParentAlerts: false }).permissions.map((entry) => entry.domain)).size
    await expect(domainTriggers).toHaveCount(domainCount)
    for (const trigger of await domainTriggers.all()) {
      await expect(trigger).toHaveAttribute("aria-expanded", "false")
      await trigger.click()
    }
    await expect(dialog.locator("[data-permission-key]")).toHaveCount(PERMISSION_KEYS.length)
    const keys = await dialog.locator("[data-permission-key]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-permission-key")))
    expect(keys).toEqual(PERMISSION_KEYS)
    await expect(dialog.getByRole("checkbox", { name: "Modifier les modèles SMS" })).toBeDisabled()
    await expect(dialog.getByRole("checkbox", { name: "Voir les abonnements parents" })).toBeDisabled()
    await expect(dialog.getByRole("checkbox", { name: "Voir les abonnements parents" })).not.toBeChecked()
    // attendance.mark_students a été retiré (droit décoratif, API 1d1ab22) : la dépendance de lecture
    // se vérifie sur salary.mark_paid → salary.view.
    await dialog.locator('[data-permission-key="salary.mark_paid"] label').click()
    await expect(dialog.getByRole("checkbox", { name: "Voir les salaires", exact: true })).toBeChecked()
    await expect(dialog.getByRole("checkbox", { name: "Voir les salaires", exact: true })).toBeDisabled()
    await dialog.locator('[data-permission-key="subscriptions.revenue"]').scrollIntoViewIfNeeded()
    await expect(dialog.getByRole("checkbox", { name: "Voir les revenus et commissions des abonnements" })).toBeVisible()
    await expect(dialog.getByRole("button", { name: "Créer le poste" })).toBeVisible()
    // Sous 480 px, l'échelle mobile voulue (html à 90 %) réduit la case à 1rem ≈ 14,4 px ; la zone de toucher
    // de 48 px vient du libellé ou du ::after invisible de la case (src/index.css, pointer: coarse).
    const checkboxes = await dialog.getByRole("checkbox").evaluateAll((elements) => elements.map((element) => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const rect = element.getBoundingClientRect()
      const labelRect = element.closest("label")!.getBoundingClientRect()
      const after = getComputedStyle(element, "::after")
      const zone = after.content !== "none" && after.position === "absolute" ? { width: parseFloat(after.width) || 0, height: parseFloat(after.height) || 0 } : { width: 0, height: 0 }
      return { rem, width: rect.width, height: rect.height,
        targetWidth: Math.max(labelRect.width, zone.width), targetHeight: Math.max(labelRect.height, zone.height) }
    }))
    expect(checkboxes.every((checkbox) => Math.abs(checkbox.width - checkbox.rem) < 0.01 && Math.abs(checkbox.height - checkbox.rem) < 0.01)).toBe(true)
    expect(checkboxes.every((checkbox) => checkbox.targetWidth >= 48 && checkbox.targetHeight >= 48)).toBe(true)
    for (const trigger of await domainTriggers.all()) {
      const size = await touchTargetSize(trigger)
      expect(size.width).toBeGreaterThanOrEqual(48)
      expect(size.height).toBeGreaterThanOrEqual(48)
    }
    const subscriptionTrigger = dialog.getByRole("button", { name: "Permissions : Abonnements parents" })
    await subscriptionTrigger.focus()
    await page.keyboard.press("Enter")
    await expect(subscriptionTrigger).toHaveAttribute("aria-expanded", "false")
    await page.keyboard.press("Space")
    await expect(subscriptionTrigger).toHaveAttribute("aria-expanded", "true")
    for (const trigger of await domainTriggers.all()) await trigger.click()
    await expect(dialog.getByRole("checkbox", { name: "Marquer un salaire comme payé" })).toHaveCount(0)
    await dialog.getByRole("button", { name: "Permissions : Salaires" }).click()
    await expect(dialog.getByRole("checkbox", { name: "Marquer un salaire comme payé" })).toBeChecked()
    await expect(dialog.getByRole("button", { name: "Permissions : Salaires" })).toContainText("2/4")
    await dialog.getByLabel("Nom du poste").scrollIntoViewIfNeeded()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: testInfo.outputPath(`catalogue-${width}.png`) })
  })
}

test("settings.school charge et modifie l’école sans aucune requête administrative", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 850 })
  await mockSettings(page, true)
  const attempted: string[] = []
  const writes: unknown[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (path === "/api/v1/permissions/config" || /\/permissions\/(positions|users|catalogue)/.test(path)) attempted.push(path)
  })
  await page.route("**/api/v1/permissions/config/school", async (route) => {
    if (route.request().method() === "PATCH") writes.push(route.request().postDataJSON())
    await route.fulfill({ json: { school: { name: "École C14", plan: "pro", address: "Rue des écoles", logoUrl: null, teacherLateToleranceMinutes: 5 } } })
  })
  await page.goto("/settings?tab=general")
  await expect(page.getByRole("tab", { name: "Général" })).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("tab", { name: "Personnel" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Nouveau poste" })).toHaveCount(0)
  // Le logo ne se saisit plus par URL (import de fichier) et les informations sont gérées par IvoirEdu :
  // la modification permise par settings.school se vérifie sur la tolérance de retard.
  const tolerance = page.getByLabel("Tolérance de retard (minutes)")
  await expect(tolerance).toHaveValue("5")
  await tolerance.fill("10")
  await page.locator("[data-tour='settings-teacher-late-tolerance']").getByRole("button", { name: "Enregistrer" }).click()
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toEqual({ teacherLateToleranceMinutes: 10 })
  expect(attempted).toEqual([])
})

test("le refus du catalogue est visible et empêche une sauvegarde", async ({ page }) => {
  await mockSettings(page)
  const attempted: string[] = []
  page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/permissions/positions")) attempted.push(request.url()) })
  await page.route("**/api/v1/permissions/catalogue", (route) => route.fulfill({ status: 403, json: { error: "Permission requise", code: "FORBIDDEN", statusCode: 403 } }))
  await page.goto("/settings?tab=personnel")
  await page.getByRole("button", { name: "Nouveau poste" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("alert")).toContainText("Votre poste ne permet pas de consulter ou gérer les permissions.")
  await expect(dialog.getByRole("button", { name: "Créer le poste" })).toBeDisabled()
  expect(attempted).toEqual([])
})

test("l’onglet SMS explique une personnalisation désactivée sans proposer d’écrire le modèle", async ({ page }) => {
  await mockSettings(page)
  await page.route("**/api/v1/permissions/me*", (route) => route.fulfill({ json: {
    // L'onglet Communication exige désormais settings.sms_templates (38267b16) ; l'édition reste coupée côté école.
    permissions: ["settings.school", "settings.positions", "settings.sms_templates"],
  } }))
  // Depuis 38267b16 le panneau lit toujours le modèle : c'est le serveur qui dit si l'école peut le personnaliser.
  const writes: string[] = []
  await page.route("**/api/v1/notifications/templates/student-absence", async (route) => {
    if (route.request().method() !== "GET") writes.push(route.request().method())
    await route.fulfill({ json: { enabledBySuperAdmin: false, source: "default", messageTemplate: "Message système", variables: [], updatedAt: null } })
  })
  await page.goto("/settings?tab=communication")
  await expect(page.getByRole("tab", { name: "Communication" })).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("alert").filter({ hasText: "n'a pas autorisé la personnalisation des modèles SMS pour cette école" })).toBeVisible()
  await expect(page.getByRole("textbox", { name: "Texte du SMS d’absence élève" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "Créer le modèle SMS" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "Ajouter un message" })).toHaveCount(0)
  expect(writes).toEqual([])
})

test("sans modèle SMS enregistré, le directeur peut créer son message", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 850 })
  await mockSettings(page)
  let savedMessage: string | null = null
  await page.route("**/api/v1/notifications/templates/student-absence", async (route) => {
    if (route.request().method() === "PUT") {
      savedMessage = (route.request().postDataJSON() as { message_template: string }).message_template
      await route.fulfill({ json: { success: true } })
      return
    }
    await route.fulfill({ json: {
      enabledBySuperAdmin: true,
      source: savedMessage ? "school" : "default",
      messageTemplate: savedMessage ?? "Message système utilisé par défaut",
      variables: [], updatedAt: null,
    } })
  })
  await page.goto("/settings?tab=communication")
  await expect(page.getByText("Aucun modèle SMS personnalisé")).toBeVisible()
  await expect(page.getByText(/Impossible de charger le modèle SMS/)).toHaveCount(0)
  await page.getByRole("button", { name: "Ajouter un message" }).click()
  const message = page.getByRole("textbox", { name: /Texte du SMS d’absence/ })
  await expect(message).toBeFocused()
  await message.fill("Votre enfant est absent aujourd’hui.")
  await page.getByRole("button", { name: "Créer le modèle SMS" }).click()
  await expect.poll(() => savedMessage).toBe("Votre enfant est absent aujourd’hui.")
  await expect(page.getByText("Aucun modèle SMS personnalisé")).toHaveCount(0)
  await expect(page.getByText("Modèle SMS créé", { exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393)
})
