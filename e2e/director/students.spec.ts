import { expect, test } from "@playwright/test"

import { returningUser, showsLoginForm, touchTargetSize } from "../ui-helpers"

const STUDENT_ID = "student-e2e-1"

const STUDENT = {
  id: STUDENT_ID,
  firstName: "Amara",
  lastName: "Koné",
  matricule: "MAT-001",
  classId: "class-e2e-1",
  className: "3ème A",
  parentName: "M. Koné Jean",
  parentPhone: "0700000001",
  parentPhone2: null,
  parentEmail: null,
  parentName2: null,
  birthDate: null,
  note: null,
  isActive: true,
  createdAt: "2026-01-01T00:00:00Z",
}

async function setupStudentsPage(page: import("@playwright/test").Page, students: typeof STUDENT[] = [STUDENT]) {
  await returningUser(page)
  await page.setViewportSize({ width: 1280, height: 900 })

  // Un seul catch-all qui gère toutes les routes par path - pas de conflits de priorité
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    const method = route.request().method()

    if (path.endsWith("/auth/refresh")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ accessToken: "director-e2e-token" }) })
    }
    if (path.endsWith("/auth/me") && method === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({
          user: { id: "director-e2e-user", role: "director", name: "Directeur E2E", phone: null,
            email: "directeur@sainte-marie.ci", profilePhotoUrl: null, mustChangePassword: false },
          tenant: { id: "tenant-e2e", status: "active", trialEndsAt: null },
        }) })
    }
    if (path.endsWith("/permissions/me")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ permissions: [
          "teachers.view", "teachers.edit", "teachers.block", "teachers.documents",
          "students.view", "students.create", "enrollments.create", "enrollments.view",
          "payments.view",
          "schedule.view", "schedule.edit",
          "attendance.view",
          "salary.view", "salary.mark_paid", "salary.export",
          "validations.view",
          "rooms.view", "rooms.create", "rooms.edit", "rooms.delete",
          "import.students", "import.teachers", "import.schedule",
          "settings.school", "settings.positions", "settings.sms_templates",
          "subscriptions.view", "subscriptions.revenue",
        ] }) })
    }
    if (path.endsWith("/school/info")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ onboarding_completed: true }) })
    }
    if (path.endsWith("/levels")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ levels: [
        { id: "level-e2e-1", name: "3ème", orderIndex: 1 },
        { id: "level-e2e-2", name: "4ème", orderIndex: 2 },
      ] }) })
    }
    if (path.endsWith("/classes")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
        classes: [
          { id: "class-e2e-1", name: "3ème A", level: { id: "level-e2e-1", name: "3ème", orderIndex: 1 }, schoolYear: { id: "year-e2e", label: "2026" } },
          { id: "class-e2e-2", name: "4ème A", level: { id: "level-e2e-2", name: "4ème", orderIndex: 2 }, schoolYear: { id: "year-e2e", label: "2026" } },
        ],
      }) })
    }
    if (path.endsWith("/subjects")) {
      const levelId = url.searchParams.get("levelId")
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ subjects:
        levelId === "level-e2e-1"
          ? [{ id: "subject-e2e-1", name: "Math", levelId }]
          : [{ id: "subject-e2e-2", name: "SVT", levelId }],
      }) })
    }
    if (path.endsWith("/students/absence-stats")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) })
    }
    if (path.endsWith("/validations/pending/count")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ total: 0, gps_suspicious: 0, short_hours: 0, missing_end_scan: 0 }) })
    }
    // Liste élèves - chemin exact /students (avec ou sans query params)
    if (/\/students$/.test(path) && method === "GET") {
      const requestedPage = Number(url.searchParams.get("page") ?? "1")
      const limit = Number(url.searchParams.get("limit") ?? "20")
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({
          data: students.slice((requestedPage - 1) * limit, requestedPage * limit),
          pagination: { page: requestedPage, limit, total: students.length, totalPages: Math.ceil(students.length / limit) },
        }) })
    }
    // Détail élève
    if (path.endsWith("/school-profile")) {
      if (path.includes("/students/pending-e2e/")) {
        return route.fulfill({ status: 404, contentType: "application/json",
          body: JSON.stringify({ error: "L’élève n’est pas inscrit pour l’année scolaire active.", code: "STUDENT_NOT_CURRENTLY_ENROLLED", statusCode: 404 }) })
      }
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ data: {
          ...STUDENT, activeSchoolYear: { id: "year-e2e", label: "2026-2027" },
          absenceSummary: { total: 0, excused: 0, thisMonth: 0, thisWeek: 0 },
          recentAbsences: [], documents: [], parentSms: [],
        } }) })
    }
    if (path.endsWith("/financial-status")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ financialStatus: {
          studentId: STUDENT_ID, schoolYearId: "year-e2e", asOfDate: "2026-09-30", currency: "FCFA",
          totalDue: 100000, confirmedPaid: 65000, waivedAmount: 5000,
          remainingDue: 30000, cumulativeExpectedAtDate: 80000, standing: "late",
        } }) })
    }
    if (path.endsWith("/absences") && path.includes(`/students/${STUDENT_ID}/`)) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) })
    }
    if (path.endsWith("/dossier") && path.includes(`/students/${STUDENT_ID}/`)) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ student: STUDENT, events: [] }) })
    }
    if (path.includes(`/students/${STUDENT_ID}`)) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ data: STUDENT }) })
    }
    if (path.endsWith("/schedule/weekly")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ date: "2026-06-06", period: null, schedules: [],
          teachers: [], classes: [{ id: "class-e2e-1", name: "3ème A" }], rooms: [], time_slots: [] }) })
    }
    if (path.endsWith("/schedule/periods")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ periods: [] }) })
    }
    if (path.includes("/attendance")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ data: [], presentCount: 0, absentCount: 0, unmarkedCount: 0, courses: [] }) })
    }
    if (path.endsWith("/dashboard/stats")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({
          teacherAttendance: { globalRate: 0, partTime: { present: 0, expected: 0, rate: 0 }, fullTime: { present: 0, expected: 0, rate: 0 } },
          studentAttendance: { rate: 0, present: 0, absent: 0, notMarked: 0, total: 0 },
          salaries: { monthlyTotal: 0, toPayCurrentPeriod: 0, totalPaid: 0, remainingToPay: 0, economy: { label: "", plannedHours: 0, completedHours: 0, savedAmount: 0 } },
          subscriptions: { isEnabled: false, collectedAmount: 0, activeSubscribers: 0, collectionRate: 0, expectedAmount: 0 },
        }) })
    }
    if (path.includes("/billing/salary")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ month: "2026-06", lastComputedAt: null, items: [], referenceMonth: "2026-06", count: 0, totalRemainingFcfa: 0, months: [] }) })
    }
    if (path.includes("/teachers")) {
      return route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ data: [], pagination: { page: 1, limit: 200, total: 0, totalPages: 0 } }) })
    }
    // Catch-all pour tout le reste
    return route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ data: [] }) })
  })

  await page.goto("/login")
  // Depuis le 02/12 l'écran d'ouverture précède /login puis la session simulée renvoie au tableau de bord.
  if (await showsLoginForm(page)) {
    await page.getByLabel("Identifiant").fill("directeur@sainte-marie.ci")
    await page.getByLabel("Mot de passe").fill("Test1234!")
    await page.getByRole("button", { name: "Se connecter" }).click()
    await page.waitForURL(/\/dashboard/, { timeout: 25000 })
  }

  await page.goto("/students")
  await expect(page).toHaveURL(/\/students/)
}

test.describe("Gestion élèves - directeur", () => {
  for (const width of [320, 360, 393]) {
    test(`filtres niveau et classe sans débordement à ${width}px`, async ({ page }) => {
      await setupStudentsPage(page, [])
      await page.setViewportSize({ width, height: 800 })
      for (const name of ["Niveau de la liste", "Classe de la liste", "Statut de la liste"]) {
        const { height } = await touchTargetSize(page.getByRole("combobox", { name }))
        expect(height).toBeGreaterThanOrEqual(48)
      }
      await page.getByRole("combobox", { name: "Niveau de la liste" }).click()
      await page.getByRole("option", { name: "3ème", exact: true }).click()
      await expect(page).toHaveURL(/list_level=level-e2e-1/)
      await page.getByRole("combobox", { name: "Classe de la liste" }).click()
      await expect(page.getByRole("option", { name: "3ème A" })).toBeVisible()
      await expect(page.getByRole("option", { name: "4ème A" })).toHaveCount(0)
      await page.getByRole("option", { name: "3ème A" }).click()
      await page.getByRole("combobox", { name: "Niveau de la liste" }).click()
      await page.getByRole("option", { name: "4ème", exact: true }).click()
      await expect(page).not.toHaveURL(/list_class=/)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

      await page.getByRole("tab", { name: "Absences" }).click()
      for (const name of ["Niveau des absences", "Classe des absences", "Matière des absences"]) {
        const { height } = await touchTargetSize(page.getByRole("combobox", { name }))
        expect(height).toBeGreaterThanOrEqual(48)
      }
      await page.getByRole("combobox", { name: "Niveau des absences" }).click()
      await page.getByRole("option", { name: "3ème", exact: true }).click()
      await page.getByRole("combobox", { name: "Classe des absences" }).click()
      await expect(page.getByRole("option", { name: "4ème A" })).toHaveCount(0)
      await page.getByRole("option", { name: "3ème A" }).click()
      await page.getByRole("combobox", { name: "Matière des absences" }).click()
      await expect(page.getByRole("option", { name: "Math" })).toBeVisible()
      await expect(page.getByRole("option", { name: "SVT" })).toHaveCount(0)
      await page.getByRole("option", { name: "Math" }).click()
      await page.getByRole("combobox", { name: "Niveau des absences" }).click()
      await page.getByRole("option", { name: "4ème", exact: true }).click()
      await page.getByRole("combobox", { name: "Matière des absences" }).click()
      await expect(page.getByRole("option", { name: "SVT" })).toBeVisible()
      await expect(page.getByRole("option", { name: "Math" })).toHaveCount(0)
      await page.keyboard.press("Escape")
      await page.getByRole("button", { name: "Analyser" }).click()
      await expect(page).toHaveURL(/level_id=level-e2e-2/)
      await expect(page).not.toHaveURL(/class_id=/)
      await expect(page).not.toHaveURL(/subject=/)
      await page.getByRole("button", { name: "Réinitialiser" }).click()
      await expect(page).not.toHaveURL(/level_id=/)
      await expect(page).toHaveURL(/list_level=level-e2e-2/)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await page.getByRole("tab", { name: "Liste" }).click()
      await page.getByRole("button", { name: "Réinitialiser les filtres" }).click()
      await expect(page).not.toHaveURL(/list_level=/)
      await expect(page).not.toHaveURL(/list_class=/)
    })
  }
  test("la page élèves s'affiche avec le titre", async ({ page }) => {
    await setupStudentsPage(page, [])
    await expect(page.getByRole("heading", { name: /élèves/i }).first()).toBeVisible({ timeout: 10000 })
  })

  test("la liste affiche un élève avec son nom et sa classe", async ({ page }) => {
    await setupStudentsPage(page)
    // Le nom est construit : lastName + " " + firstName → "Koné Amara"
    // .last() car le premier match peut être dans un élément caché (mobile card)
    await expect(page.getByText("Koné Amara").last()).toBeVisible({ timeout: 10000 })
    await expect(page.getByText("3ème A").last()).toBeVisible()
  })

  test("le total confirmé et la page suivante viennent de l'API", async ({ page }) => {
    const students = Array.from({ length: 21 }, (_, index) => ({
      ...STUDENT,
      id: `student-e2e-${index + 1}`,
      firstName: `Élève ${index + 1}`,
    }))
    await setupStudentsPage(page, students)
    await page.setViewportSize({ width: 320, height: 800 })
    // Refonte de la liste : le total de l'API est la carte « Effectif total » (plus le libellé « N confirmés »).
    await expect(page.getByText("Effectif total", { exact: true }).locator("xpath=..")).toContainText("21")
    await expect(page.getByRole("navigation", { name: "Pagination" }).getByText("1 - 20 sur 21 élèves")).toBeVisible()
    await page.getByRole("button", { name: "Page suivante" }).click()
    await expect(page).toHaveURL(/list_page=2/)
    await expect(page.getByRole("navigation", { name: "Pagination" }).getByText("21 - 21 sur 21 élèves")).toBeVisible()
    await expect(page.getByText("Koné Élève 21").first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

  test("l'état vide s'affiche quand aucun élève n'est trouvé", async ({ page }) => {
    await setupStudentsPage(page, [])
    await expect(page.getByRole("heading", { name: /aucun élève/i }).first()).toBeVisible({ timeout: 10000 })
  })

  test("navigation vers le détail d'un élève", async ({ page }) => {
    await setupStudentsPage(page)
    await expect(page.getByText("Koné Amara").last()).toBeVisible({ timeout: 10000 })
    await page.getByText("Koné Amara").last().click()
    await expect(page).toHaveURL(new RegExp(`/students/${STUDENT_ID}`))
  })

  test("la fiche confirmée montre sa situation financière sans débordement mobile", async ({ page }) => {
    await setupStudentsPage(page)
    await page.goto(`/students/${STUDENT_ID}`)
    for (const width of [320, 360, 393]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(page.getByText("Situation financière · 2026-2027")).toBeVisible()
      await expect(page.getByText("Échéances en retard")).toBeVisible()
      await expect(page.getByText(/30\s*000 FCFA/)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
  })

  test("un dossier en attente ouvert directement ne montre pas de fiche scolaire", async ({ page }) => {
    await setupStudentsPage(page)
    await page.goto("/students/pending-e2e")
    await expect(page.getByText(/ne fait pas partie des élèves scolarisés confirmés dans l’année scolaire active/)).toBeVisible()
    // Depuis 317deb53 la fiche hors année active renvoie à l'historique scolaire (plus aux réinscriptions).
    await expect(page.getByText("Situation financière · 2026-2027")).toHaveCount(0)
    await page.getByRole("button", { name: "Historique scolaire" }).click()
    await expect(page).toHaveURL(/\/students\/pending-e2e\/history$/)
  })

  test("la liste vide ouvre le parcours d’inscription", async ({ page }) => {
    await setupStudentsPage(page, [])
    await expect(page.getByRole("heading", { name: /élèves/i }).first()).toBeVisible({ timeout: 10000 })
    await page.getByRole("button", { name: /inscrire un élève/i }).click()
    await expect(page).toHaveURL(/\/enrollments\/new$/)
    await expect(page.getByRole("heading", { name: "Nouvelle inscription" })).toBeVisible()
  })
})
