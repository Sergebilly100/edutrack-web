import { expect, test } from "@playwright/test"
import { mockDirectorAuth } from "./helpers"

test("la direction autorise une correction publiée et voit la matière réouverte", async ({ page }) => {
  await mockDirectorAuth(page)
  const yearId = "year-c30"
  const periodId = "period-c30"
  const classId = "class-c30"
  const subjectId = "subject-c30"
  let status = "pending_exceptional_authorization"
  let decisionPayload: { decision: string; reason: string } | null = null
  let claimPayload: { studentId?: string; reason: string } | null = null

  await page.route("**/api/v1/school-years*", (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      schoolYears: [{ id: yearId, label: "2026-2027", startDate: "2026-09-01", endDate: "2027-07-01", status: "active" }],
    }),
  }))
  await page.route("**/api/v1/grading-periods*", (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      gradingPeriods: [{ id: periodId, schoolYearId: yearId, label: "Trimestre 1", startDate: "2026-09-01", endDate: "2026-12-01" }],
    }),
  }))
  await page.route("**/api/v1/classes*", (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      classes: [{ id: classId, name: "6ème A", level: { id: "level-c30", name: "6ème" }, schoolYear: { id: yearId, label: "2026-2027" } }],
    }),
  }))
  await page.route("**/api/v1/report-cards/classes*", (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      classes: [{ id: classId, name: "6ème A", isActive: true, level: { id: "level-c30", name: "6ème" } }],
    }),
  }))
  await page.route("**/api/v1/subjects*", (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({
      subjects: [{ id: subjectId, levelId: "level-c30", name: "Mathématiques", coefficient: 4 }],
    }),
  }))
  await page.route("**/api/v1/report-cards/claims*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ claims: [{
      id: "claim-c30", class_id: classId, class_name: "6ème A", student_id: "student-c30", student_name: "Aya Test", subject_id: subjectId,
      subject_name: "Mathématiques", grading_period_id: periodId, school_year_id: yearId, period_label: "Trimestre 1",
      teacher_names: ["KONÉ Awa"], requested_by_name: "KONÉ Awa", teacher_outcome: null,
      status, phase: "published", reason: "Une note publiée est incorrecte",
      requested_by_user_id: "teacher-c30", decided_by_user_id: status === "approved" ? "director-c30" : null,
      decision_reason: status === "approved" ? "Erreur confirmée après vérification" : null,
      created_at: "2026-10-01T00:00:00Z", decided_at: null, revalidated_at: null,
      regenerated_at: null, republished_at: null,
    }] }) })
  })
  await page.route("**/api/v1/report-cards/claims/claim-c30", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ claim: {}, timeline: [] }) }))
  await page.route("**/api/v1/report-cards/claims/students*", (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ students: [{ id: "student-c30", fullName: "Aya Test" }] }),
  }))
  await page.route("**/api/v1/report-cards/claims", async (route) => {
    claimPayload = route.request().postDataJSON() as { studentId?: string; reason: string }
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ claim: { id: "claim-new-c30" } }) })
  })
  await page.route("**/api/v1/report-cards/claims/claim-c30/decision", async (route) => {
    decisionPayload = route.request().postDataJSON() as { decision: string; reason: string }
    status = "approved"
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ claim: { id: "claim-c30", status, phase: "published" } }) })
  })
  await page.route("**/api/v1/report-cards/versions*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ versions: [] }) }))
  await page.route("**/api/v1/report-cards/audit*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entries: [] }) }))

  // La session est simulée : la page s’ouvre directement, sans passer par l’écran de connexion.
  await page.goto(`/academic/report-card-claims?schoolYearId=${yearId}&gradingPeriodId=${periodId}&classId=${classId}&subjectId=${subjectId}`)
  // Le lien depuis les bulletins ouvre le formulaire prérempli : l’élève se choisit dans la période visée.
  const form = page.getByRole("dialog", { name: "Nouvelle réclamation" })
  await expect(form).toBeVisible()
  await form.getByRole("combobox", { name: "Élève concerné" }).click()
  await page.getByRole("option", { name: "Aya Test" }).click()
  await form.getByLabel("Motif détaillé").fill("Erreur sur le devoir d’Aya")
  await form.getByRole("button", { name: "Envoyer au professeur" }).click()
  await expect.poll(() => claimPayload).toMatchObject({ studentId: "student-c30", reason: "Erreur sur le devoir d’Aya" })
  await expect(form).toBeHidden()

  await expect(page.getByRole("heading", { name: "Réclamation de moyennes" })).toBeVisible()
  await page.getByRole("tab", { name: /À traiter/ }).click()
  await page.getByRole("button", { name: "Voir la réclamation Mathématiques, Aya Test" }).click()
  const detail = page.getByRole("dialog", { name: "Détail de la réclamation" })
  await expect(detail.getByText("Aya Test · Trimestre 1")).toBeVisible()
  await expect(detail.getByText(/retire tous les bulletins publiés de 6ème A/)).toBeVisible()
  await detail.getByLabel("Message de décision").fill("Erreur confirmée après vérification")
  await detail.getByRole("button", { name: "Envoyer au professeur" }).click()
  await expect.poll(() => decisionPayload).toEqual({ decision: "approved", reason: "Erreur confirmée après vérification" })
  // La matière est rouverte : la réclamation passe chez le professeur.
  await expect(page.getByText(/KONÉ Awa a été prévenu/)).toBeVisible()
})
