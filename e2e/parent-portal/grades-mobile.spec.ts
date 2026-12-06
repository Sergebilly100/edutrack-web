import { expect, test } from "@playwright/test"
import { loginParentUI, returningUser } from "../ui-helpers"

const studentId = "00000000-0000-4000-8000-000000000001"
const otherStudentId = "00000000-0000-4000-8000-000000000002"
const periodOneId = "00000000-0000-4000-8000-000000000011"
const periodTwoId = "00000000-0000-4000-8000-000000000012"

const studentList = [
  { id: studentId, first_name: "Aya", last_name: "Koné", class_name: "6ème A" },
  { id: otherStudentId, first_name: "Yao", last_name: "Koné", class_name: "5ème B" },
]

test.describe("Parent grades mobile", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("résultats, périodes, révision et paiement restent accessibles sur petit écran", async ({ page }) => {
    await returningUser(page)
    let revision = false

    await page.route("**/api/v1/parent/students", (route) => route.fulfill({
      json: { data: studentList },
    }))
    // Élèves fictifs : leurs bulletins viennent du mock, pas du serveur (qui refuserait des identifiants inconnus).
    await page.route("**/api/v1/parent/students/*/report-cards**", (route) => route.fulfill({
      json: { reportCards: [], availableSchoolYears: [], inRevision: false },
    }))
    await page.route("**/api/v1/parent/students/*/grades**", async (route) => {
      const requestedPeriod = new URL(route.request().url()).searchParams.get("gradingPeriodId")
      const selectedPeriod = requestedPeriod ?? periodTwoId
      await route.fulfill({
        json: {
          schoolYear: { id: "00000000-0000-4000-8000-000000000021", label: "2026-2027" },
          periods: [
            { id: periodTwoId, label: "Trimestre 2", isCurrent: true },
            { id: periodOneId, label: "Trimestre 1", isCurrent: false },
          ],
          conductGrade: null,
          selectedGradingPeriodId: selectedPeriod,
          resultsInRevision: revision && selectedPeriod === periodTwoId,
          subjects: selectedPeriod === periodOneId || revision ? [] : [{
            id: "00000000-0000-4000-8000-000000000031",
            name: "Mathématiques et sciences appliquées",
            average: 16.25,
            evaluations: [{
              id: "00000000-0000-4000-8000-000000000041",
              label: "Composition écrite",
              date: "2026-10-15",
              type: "scheduled",
              coefficient: 2,
              score: 8.5,
              maxScore: 10,
            }],
          }],
        },
      })
    })

    await loginParentUI(page)
    await page.goto("/parent/grades")
    await expect(page.getByRole("heading", { name: "Notes", exact: true })).toBeVisible()
    // Chaque matière est repliée : son en-tête ouvre le détail des notes.
    await page.getByRole("button", { name: "Notes et évaluations de Mathématiques et sciences appliquées" }).click()
    await expect(page.getByText("8,5 / 10")).toBeVisible()

    for (const width of [320, 360, 393]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(page.getByText("Mathématiques et sciences appliquées")).toBeVisible()
      const documentWidth = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(documentWidth).toBeLessThanOrEqual(width)
    }

    await page.getByRole("combobox", { name: "Période" }).click()
    await page.getByRole("option", { name: "Trimestre 1" }).click()
    await expect(page.getByRole("heading", { name: "Aucun résultat disponible" })).toBeVisible()
    await expect(page.getByText(
      "Les évaluations apparaissent ici après la saisie complète des notes. La moyenne de matière s’affiche après validation.",
    )).toBeVisible()

    await page.getByRole("combobox", { name: "Période" }).click()
    await page.getByRole("option", { name: "Trimestre 2" }).click()
    await expect(page.getByText("16,25")).toBeVisible()
    revision = true
    await page.reload()
    await expect(page.getByText("Résultats en cours de révision par l’établissement")).toBeVisible()
    await expect(page.getByText("Mathématiques et sciences appliquées")).not.toBeVisible()

    const parentNav = page.getByRole("navigation", { name: "Navigation principale" })
    await expect(parentNav.getByRole("link", { name: "Notes" })).toHaveAttribute("aria-current", "page")
    await expect(parentNav.getByRole("link", { name: "Paiements" })).toHaveCount(0)
    await parentNav.getByRole("link", { name: "Accueil" }).click()
    await page.getByRole("link", { name: "Frais et paiements" }).click()
    await expect(page).toHaveURL(new RegExp(`/parent/payments\\?student=${studentId}`))
    // Le choix de l'enfant est un groupe de boutons radio (refonte mobile du portail parent).
    await expect(page.getByRole("radiogroup", { name: "Sélectionner un enfant" }).getByRole("radio", { name: /KONÉ Aya/ })).toBeChecked()
  })
})
