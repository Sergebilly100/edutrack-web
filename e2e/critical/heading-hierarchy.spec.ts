import { expect, test } from "@playwright/test"

// Audit UI du 06/12 (2.6) : un seul h1 par écran, en premier, et aucun saut de niveau (h1 → h3, h2 → h5).
import { loginAsDirectorUI } from "../director/helpers"
import { loginAsTeacherUI } from "../teacher/helpers"
import { loginParentUI, returningUser } from "../ui-helpers"

const DIRECTOR = ["/dashboard", "/students", "/teachers", "/finance", "/finance?view=journal", "/finance?view=recovery", "/academic/report-cards", "/academic/evaluations", "/academic/classes", "/schedule", "/salaries", "/subscriptions", "/enrollments", "/validations", "/rooms", "/settings", "/records", "/end-of-year", "/academic/school-years", "/academic/subjects", "/academic/levels", "/academic/report-card-claims", "/academic/cahier-de-textes", "/aide", "/dashboard/risks", "/import"]
const TEACHER = ["/dashboard", "/attendance", "/academic/notes", "/cahier-de-textes", "/account"]
const PARENT = ["/parent/dashboard", "/parent/grades", "/parent/absences", "/parent/payments", "/parent/schedule", "/parent/report-cards", "/parent/cahier-de-textes", "/parent/account"]

async function audit(page: import("@playwright/test").Page, paths: string[], who: string) {
  for (const path of paths) {
    await page.goto(path)
    await page.waitForLoadState("networkidle").catch(() => {})
    await page.waitForTimeout(800)
    const headings = await page.evaluate(() => Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6,[role=heading]"))
      .filter((el) => (el as HTMLElement).offsetParent !== null || getComputedStyle(el).position === "fixed")
      .map((el) => ({ level: Number(el.getAttribute("aria-level") ?? el.tagName.slice(1)), text: (el.textContent ?? "").trim().slice(0, 50) })))
    const issues: string[] = []
    let prev = 0
    for (const h of headings) {
      if (prev && h.level > prev + 1) issues.push(`h${prev}→h${h.level} « ${h.text} »`)
      prev = h.level
    }
    const h1 = headings.filter((h) => h.level === 1).length
    if (h1 !== 1) issues.push(`${h1} h1`)
    if (headings[0] && headings[0].level !== 1) issues.push(`premier titre h${headings[0].level} « ${headings[0].text} »`)
    expect.soft(issues, `${who} ${path}`).toEqual([])
  }
}

test.describe.configure({ mode: "serial" })
test("hiérarchie des titres : direction", async ({ page }) => { test.setTimeout(240_000); await page.setViewportSize({ width: 1280, height: 900 }); await loginAsDirectorUI(page); await audit(page, DIRECTOR, "dir") })
test("hiérarchie des titres : professeur", async ({ page }) => { test.setTimeout(120_000); await returningUser(page); await loginAsTeacherUI(page); await audit(page, TEACHER, "prof") })
test("hiérarchie des titres : parent", async ({ page }) => { test.setTimeout(120_000); await loginParentUI(page); await audit(page, PARENT, "parent") })
