import { expect, test } from "@playwright/test"
import { loginAsDirectorUI } from "../director/helpers"

test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })

// Audit UI du 06/12 : graphiques sans données (3.6), lien d'évitement (2.8), focus au changement d'écran.
test("directeur mobile : graphiques lisibles, lien d'évitement et focus au changement d'écran", async ({ page }) => {
  test.setTimeout(120_000)
  await page.route("**/api/v1/finance/financial-summary*", async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    const months = ["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"]
    const target = body.data ?? body
    target.collections = months.map((month_key, i) => ({ month_key, total_paid: String((i + 1) * 425000) }))
    await route.fulfill({ response, json: body })
  })
  await loginAsDirectorUI(page)
  await page.waitForTimeout(1500)
  await expect(page.getByText("Aucune présence enregistrée")).toBeVisible()
  await page.getByText("Aucune présence enregistrée").scrollIntoViewIfNeeded()

  // Lien d'évitement : premier arrêt du clavier sur une page chargée directement, puis le contenu.
  await page.goto("/dashboard")
  await page.waitForTimeout(1000)
  await page.keyboard.press("Tab")
  const skip = page.getByRole("link", { name: "Aller au contenu" })
  await expect(skip).toBeFocused()
  await expect(skip).toBeVisible()
  await page.keyboard.press("Enter")
  await expect(page.locator("#contenu")).toBeFocused()

  await page.goto("/finance")
  await page.waitForTimeout(2000)
  const chart = page.getByRole("img", { name: /encaissements confirmés par mois/ })
  await chart.scrollIntoViewIfNeeded()
  const overflow = await page.evaluate(() => Array.from(document.querySelectorAll("main, main *")).filter((el) => el.scrollWidth > el.clientWidth + 1 && ["auto", "scroll"].includes(getComputedStyle(el).overflowX)).map((el) => `${el.tagName}.${el.className.toString().slice(0, 60)}`))
  expect(overflow).toEqual([])

  // Focus au changement d'écran : sur le titre de la nouvelle page.
  await page.goto("/dashboard")
  await page.getByRole("link", { name: /Élèves confirmés/ }).click()
  await expect(page).toHaveURL(/\/students/)
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("H1")
  // Un rechargement du résumé financier peut encore être en vol : il ne doit pas faire échouer le test à sa fermeture.
  await page.unrouteAll({ behavior: "ignoreErrors" })
})
