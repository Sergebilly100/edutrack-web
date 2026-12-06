import { type ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router-dom"

import type { PermissionKey } from "@/shared/store/auth.store"

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }))

vi.mock("@/shared/api/client", () => ({
  apiClient: {
    get: vi.fn((url: string) => {
      // Audit F-T11-04 : le nom de l'école vient de la requête partagée GET /school/info.
      if (url === "/school/info") {
        return Promise.resolve(fetchSchoolInfoMock()).then((data) => ({ data }))
      }
      if (url === "/grading-periods") {
        return Promise.resolve({
          data: {
            gradingPeriods: [
              { id: "period-current", school_year_id: "school-year-1", label: "Trimestre 1", isCurrent: true, isCompleted: false, notesEntryOpen: true, conductReviewOpen: false, isClosed: false },
              { id: "period-upcoming", school_year_id: "school-year-1", label: "Trimestre 2", isCurrent: false, isCompleted: false, notesEntryOpen: false, conductReviewOpen: false, isClosed: false },
            ],
          },
        })
      }
      if (url === "/dashboard/action-items") {
        return Promise.resolve({
          data: {
            items: [
              {
                id: "item-1",
                type: "validations_pending",
                reference_id: null,
                priority: "high",
                message: "2 décision(s) à prendre sur les pointages.",
              },
            ],
          },
        })
      }
      return Promise.resolve({ data: {} })
    }),
    post: vi.fn().mockResolvedValue({ data: {} }),
  },
}))

const getTodayAttendanceMock = vi.fn()
const getAttendanceHistoryMock = vi.fn()
const getDashboardCountsMock = vi.fn()
const getDashboardPilotageMock = vi.fn()
const getDashboardProgressionMock = vi.fn()
const getDashboardActionItemsMock = vi.fn()
const resolveDashboardActionItemMock = vi.fn()
const getNextWeekCoverageStateMock = vi.fn()
const getSalarySummaryMock = vi.fn()
const getTopRiskTeachersMock = vi.fn()
const getTeacherComplianceMock = vi.fn()
const getCurrentMonthKeyMock = vi.fn()
const getPreviousMonthKeyMock = vi.fn()
const getTeacherTrendFromSummariesMock = vi.fn()
const getTotalPendingSalariesMock = vi.fn()
const getDashboardStatsMock = vi.fn()
const fetchSchoolInfoMock = vi.fn()
const getTodayAbsencesMock = vi.fn()
const getStudentAbsenceStatsMock = vi.fn()
const fetchFinancialSummaryMock = vi.fn()
const listSchoolYearsMock = vi.fn()
const getConductReviewWorkspaceMock = vi.fn()

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom")
  return {
    ...actual,
    useNavigate: () => navigateMock,
  }
})

vi.mock("@/modules/dashboard/dashboard.api", () => {
  return {
    getTodayAttendance: () => getTodayAttendanceMock(),
    getAttendanceHistory: (days: number) => getAttendanceHistoryMock(days),
    getDashboardCounts: () => getDashboardCountsMock(),
    getDashboardPilotage: () => getDashboardPilotageMock(),
    getDashboardProgression: () => getDashboardProgressionMock(),
    getDashboardStats: () => getDashboardStatsMock(),
    getDashboardActionItems: (options?: unknown) => getDashboardActionItemsMock(options),
    resolveDashboardActionItem: (id: string) => resolveDashboardActionItemMock(id),
    getNextWeekCoverageState: () => getNextWeekCoverageStateMock(),
    getSalarySummary: (month: string) => getSalarySummaryMock(month),
    getTopRiskTeachers: (month: string) => getTopRiskTeachersMock(month),
    getTeacherCompliance: (month: string) => getTeacherComplianceMock(month),
    getCurrentMonthKey: () => getCurrentMonthKeyMock(),
    getPreviousMonthKey: () => getPreviousMonthKeyMock(),
    getTeacherTrendFromSummaries: (current: unknown, previous: unknown) =>
      getTeacherTrendFromSummariesMock(current, previous),
    getTotalPendingSalaries: (summary: unknown) => getTotalPendingSalariesMock(summary),
  }
})

vi.mock("@/modules/onboarding/onboarding.api", () => {
  return {
    fetchSchoolInfo: () => fetchSchoolInfoMock(),
  }
})

vi.mock("@/modules/students/students.api", () => {
  return {
    getTodayAbsences: () => getTodayAbsencesMock(),
    getStudentAbsenceStats: () => getStudentAbsenceStatsMock(),
  }
})

vi.mock("@/modules/finance/finance.api", () => ({
  fetchFinancialSummary: () => fetchFinancialSummaryMock(),
}))

vi.mock("@/modules/academic/academic.api", () => ({
  listSchoolYears: () => listSchoolYearsMock(),
  fetchConductDecisionWorkspace: () => getConductReviewWorkspaceMock(),
}))

import DashboardPage from "@/modules/dashboard/DashboardPage"
import { useAuthStore } from "@/shared/store/auth.store"

function renderWithQueryClient(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
      },
    },
  })

  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>
  )
}

function setAuth(role: "director" | "staff", permissions: PermissionKey[] = []) {
  useAuthStore.setState({
    user: {
      id: "user-1",
      name: role === "director" ? "Directeur Test" : "Staff Test",
      role,
      phone: null,
      email: "user@example.com",
      profilePhotoUrl: null,
      mustChangePassword: false,
      tenantId: "tenant-1",
      schemaName: "school_sainte_marie",
      plan: "standard",
    },
    permissions,
    accessToken: null,
  })
}

const VALIDATIONS_PRIORITY = "Validations horaires en attente"

describe("DashboardPage", () => {
  it("affiche les cours au fil des heures puis toute la journée avec « Afficher tout »", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-05-12T10:30:00"))
    getTodayAttendanceMock.mockResolvedValue({
      date: "2026-05-12",
      courses: Array.from({ length: 7 }, (_, index) => ({
        id: `course-${index + 1}`,
        startTime: `${String(7 + index).padStart(2, "0")}:00:00`,
        endTime: `${String(8 + index).padStart(2, "0")}:00:00`,
        teacherName: `Professeur ${index + 1}`,
        subject: "Mathématiques",
        className: "6A",
        status: "present",
      })),
    })
    renderWithQueryClient(<DashboardPage />)

    // 10h30 : extrait de 8h30 à 12h30 → cours de 8h à 12h ; ceux de 7h et 13h restent masqués.
    expect(await screen.findByRole("button", { name: /Afficher tout \(2 autres\)/ })).toBeInTheDocument()
    expect(screen.getByText("Professeur 2")).toBeInTheDocument()
    expect(screen.getByText("Professeur 6")).toBeInTheDocument()
    expect(screen.queryByText("Professeur 1")).not.toBeInTheDocument()
    expect(screen.queryByText("Professeur 7")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: /Afficher tout/ }))
    expect(await screen.findByText("Professeur 7")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Afficher moins" })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Afficher moins" }))
    expect(screen.queryByText("Professeur 7")).not.toBeInTheDocument()
    vi.useRealTimers()
  })

  it("affiche les horaires exacts sans secondes dans les présences professeurs", async () => {
    // 8h : le cours de 7h30 est dans l'extrait (± 2 h autour de l'heure actuelle).
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-05-12T08:00:00"))
    getTodayAttendanceMock.mockResolvedValue({
      date: "2026-05-12", presentCount: 0,
      courses: [{
        id: "course-1", startTime: "07:30:00", endTime: "08:30:00",
        teacherName: "Professeur Test", subject: "Mathématiques", className: "6A",
        roomName: "Salle A1", status: null,
      }],
    })
    renderWithQueryClient(<DashboardPage />)
    // Liste (mobile) et tableau (≥ 640 px) portent le même horaire.
    expect(await screen.findAllByText("07:30 – 08:30")).toHaveLength(2)
    expect(screen.queryByText("07:30:00 – 08:30:00")).not.toBeInTheDocument()
    vi.useRealTimers()
  })
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()

    setAuth("director", ["dashboard.progression.consulter", "cahier_textes.consulter"])
    getDashboardProgressionMock.mockResolvedValue({
      period: { id: "period-current", label: "Trimestre 1" }, previousPeriod: null, passThreshold: 10, provisional: true, hasEvaluations: true,
      totals: {
        studentsGraded: 30, average: 11.8, evolution: null,
        subjects: { completed: 9, total: 12, toClose: 3, levelsToClose: ["6e"] },
        gradesAtLeastTen: { count: 82, total: 120, rate: 68 },
        lessonLog: { held: 10, written: 8, late: 1, rate: 80 },
      },
      levels: [{
        levelId: "level-1", levelName: "6e", classCount: 2, studentsGraded: 30, gradeCount: 120, average: 11.8, evolution: null,
        subjects: { completed: 9, total: 12, toClose: 3 }, gradesAtLeastTen: { count: 82, total: 120, rate: 68 },
        lessonLog: { held: 10, written: 8, late: 1, rate: 80 },
      }],
    })

    getTodayAttendanceMock.mockResolvedValue({
      date: "2026-05-12",
      presentCount: 12,
      courses: [],
    })
    getAttendanceHistoryMock.mockResolvedValue([])
    getDashboardCountsMock.mockResolvedValue({
      students: { total: 320, active: 312 },
      teachers: { total: 14, active: 13 },
    })
    getDashboardPilotageMock.mockResolvedValue({
      population: { activeStudents: 312, activeTeachers: 13, activeClasses: 14 },
      academic: [{ levelId: "level-1", levelName: "6e", classCount: 2, expectedSubjects: 12, completedSubjects: 9, completionRate: 75, studentsWithAverage: 30, averageScore: 11.8, performingStudents: 21, attentionStudents: 6, criticalStudents: 3, gradeCount: 120, gradesAtLeastTen: 82 }],
      risks: { studentAbsences: 0, studentGrades: 0, studentPayments: 0, teacherAbsences: 0 },
    })
    getDashboardStatsMock.mockResolvedValue({
      teacherAttendance: {
        globalRate: 90,
        partTime: { rate: 88, present: 10, expected: 12 },
        fullTime: { rate: 92, present: 11, expected: 12 },
      },
      studentAttendance: { rate: 95, present: 300, absent: 12, excused: 0, total: 320, notMarked: 8, courses: { total: 12, rollcallDone: 10, notHeld: 1, pending: 1 } },
      salaries: {
        remainingToPay: 1000000,
        totalPaid: 500000,
        economy: { plannedHours: 100, completedHours: 95, savedAmount: 50000 },
      },
      subscriptions: {
        isEnabled: false,
        collectedAmount: 0,
        activeSubscribers: 0,
        collectionRate: 0,
        expectedAmount: 0,
      },
    })
    getDashboardActionItemsMock.mockResolvedValue([
      {
        id: "item-1",
        type: "validations_pending",
        referenceId: null,
        priority: "high",
        message: "2 décision(s) à prendre sur les pointages.",
        generatedAt: "2026-05-12T08:00:00.000Z",
        dismissible: false,
      },
    ])
    resolveDashboardActionItemMock.mockResolvedValue(undefined)
    getNextWeekCoverageStateMock.mockResolvedValue({ nextWeekHasCoverage: true })
    getSalarySummaryMock.mockResolvedValue({ items: [] })
    getTopRiskTeachersMock.mockResolvedValue([])
    getTeacherComplianceMock.mockResolvedValue([])
    getCurrentMonthKeyMock.mockReturnValue("2026-05")
    getPreviousMonthKeyMock.mockReturnValue("2026-04")
    getTeacherTrendFromSummariesMock.mockReturnValue(null)
    getTotalPendingSalariesMock.mockReturnValue({ totalFcfa: 1000000, count: 8 })
    getTodayAbsencesMock.mockResolvedValue([])
    getStudentAbsenceStatsMock.mockResolvedValue([])
    fetchSchoolInfoMock.mockResolvedValue({
      id: "school-1",
      name: "École Sainte Marie",
      address: "Abidjan",
      phone: "2250700000000",
      email: "school@example.com",
      logoUrl: null,
    })
    fetchFinancialSummaryMock.mockResolvedValue({
      school: { total_expected_to_date: "1200000", total_paid: "840000", remaining_to_collect: "360000", annual_total_due: "1000000", annual_remaining: "160000", upcoming_due: "-200000", recovery_rate: "0.7", students_late_count: 4 },
      levels: [{ level_id: "level-1", level_name: "6e", total_expected_to_date: "600000", total_paid: "420000", remaining_to_collect: "180000", annual_total_due: "500000", annual_remaining: "80000", upcoming_due: "-100000", students_late_count: 2 }],
      upcomingInstallments: [{ due_date: "2026-06-15", expected_amount: "350000", student_count: 42 }],
    })
    listSchoolYearsMock.mockResolvedValue([
      { id: "school-year-1", label: "2025-2026", status: "active" },
    ])
    getConductReviewWorkspaceMock.mockResolvedValue({ teacherActions: [], decisionScopes: [], decisionActions: [] })
  })

  it("affiche les KPI, le graphique distinct et les libellés financiers à date", async () => {
    getAttendanceHistoryMock.mockResolvedValue([
      { date: "2026-05-11", presentCount: 10, lateCount: 1, absentCount: 2, notCheckedCount: 0, totalCount: 13, attendanceRate: 84.62 },
      { date: "2026-05-12", presentCount: 12, lateCount: 0, absentCount: 1, notCheckedCount: 0, totalCount: 13, attendanceRate: 92.31 },
    ])
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Bonjour, Directeur Test")).toBeInTheDocument()
    expect(await screen.findByText("Présence des professeurs, 7 derniers jours", {}, { timeout: 5000 })).toBeInTheDocument()
    expect(await screen.findByText("Présences professeurs aujourd’hui")).toBeInTheDocument()
    // Carte « Progression pédagogique » (remplace « Performance académique de la période »).
    await waitFor(() => expect(screen.getByText("Provisoire : moyennes non clôturées")).toBeInTheDocument(), { timeout: 5000 })
    expect(screen.getAllByText("Notes ≥ 10/20").length).toBeGreaterThan(0)
    expect(screen.getByRole("link", { name: /Voir les 1 séances en retard/ })).toHaveAttribute("href", "/academic/cahier-de-textes?tab=late")
    expect(screen.getByLabelText("Légende du graphique")).toHaveTextContent("Présents")
    expect(screen.getByLabelText("Légende du graphique")).toHaveTextContent("Retards")
    expect(screen.getByLabelText("Légende du graphique")).toHaveTextContent("Absents")
    expect(await screen.findByText("Suivi financier")).toBeInTheDocument()
    expect(screen.getByText("Recouvrement à date").parentElement).toHaveTextContent("70%")
    expect(screen.getByText("Impayé à date").parentElement).toHaveTextContent(/360\s*000/)
    expect(screen.getByText("Solde annuel restant").parentElement).toHaveTextContent(/160\s*000 FCFA/)
    expect(screen.getByRole("progressbar", { name: "Recouvrement à date 6e, 70 %" })).toHaveClass("[&>div]:bg-primary")
    expect(screen.getByRole("link", { name: /Élèves confirmés : 312/ })).toHaveAttribute("href", "/students")
    expect(screen.getByRole("link", { name: /Professeurs : 13/ })).toHaveAttribute("href", "/teachers")
    expect(await screen.findByRole("link", { name: /Baisse de moyenne/ })).toHaveAttribute(
      "href",
      "/dashboard/risks?tab=students&category=grades&schoolYearId=school-year-1&gradingPeriodId=period-current",
    )
    expect(screen.queryByRole("tab")).not.toBeInTheDocument()
  })

  it("conserve les indicateurs à date si le total annuel du niveau manque", async () => {
    fetchFinancialSummaryMock.mockResolvedValueOnce({
      school: {
        total_expected_to_date: "1200000",
        total_paid: "840000",
        annual_total_due: "1000000",
      },
      levels: [{
        level_id: "level-1",
        level_name: "6e",
        total_expected_to_date: "600000",
        total_paid: "420000",
      }],
    })

    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Suivi financier")).toBeInTheDocument()
    const levelRate = await screen.findByText("70 % à date")
    expect(levelRate.closest("tr")).toHaveTextContent(/180\s*000 FCFA/)
    expect(screen.getByText("Solde annuel restant").parentElement).toHaveTextContent(/160\s*000 FCFA/)
  })

  it("affiche l’état vide de la progression quand la période n’a ni évaluation ni séance", async () => {
    getDashboardProgressionMock.mockResolvedValue({
      period: { id: "period-current", label: "Trimestre 1" }, previousPeriod: null, passThreshold: 10, provisional: false, hasEvaluations: false,
      totals: {
        studentsGraded: 0, average: null, evolution: null,
        subjects: { completed: 0, total: 0, toClose: 0, levelsToClose: [] },
        gradesAtLeastTen: { count: 0, total: 0, rate: null },
        lessonLog: { held: 0, written: 0, late: 0, rate: null },
      },
      levels: [],
    })
    renderWithQueryClient(<DashboardPage />)
    // La période par défaut se règle après le chargement : on attend l'état stabilisé.
    await waitFor(() => expect(screen.getByText("Aucune évaluation sur la période")).toBeInTheDocument(), { timeout: 5000 })
  })

  it("garde la progression chez le directeur même si la liste de ses droits n'est pas arrivée", async () => {
    setAuth("director", [])
    renderWithQueryClient(<DashboardPage />)
    expect(await screen.findByText("Progression pédagogique", {}, { timeout: 5000 })).toBeInTheDocument()
    expect(getDashboardProgressionMock).toHaveBeenCalled()
  })

  it("masque la progression à un membre du personnel sans le droit dashboard.progression.consulter", async () => {
    getDashboardProgressionMock.mockClear()
    setAuth("staff", ["students.view", "attendance.view"])
    renderWithQueryClient(<DashboardPage />)
    expect(await screen.findByText("Bonjour, Staff Test")).toBeInTheDocument()
    expect(await screen.findByText("Risques élèves et professeurs", {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText("Progression pédagogique")).not.toBeInTheDocument()
    expect(getDashboardProgressionMock).not.toHaveBeenCalled()
  })

  it("montre la progression à un membre du personnel qui n'a que ce droit-là", async () => {
    setAuth("staff", ["dashboard.progression.consulter"])
    renderWithQueryClient(<DashboardPage />)
    expect(await screen.findByText("Progression pédagogique", {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText("Risques élèves et professeurs")).not.toBeInTheDocument()
  })

  it("signale le total enseignant sans additionner deux fois les signaux", async () => {
    getDashboardPilotageMock.mockResolvedValue({
      population: { activeStudents: 10, activeTeachers: 1, activeClasses: 1 },
      academic: [],
      risks: { studentAbsences: 8, studentGrades: 8, studentPayments: 8, teacherAbsences: 1, teacherLateness: 1, teachersAtRisk: 1 },
    })
    renderWithQueryClient(<DashboardPage />)
    expect(await screen.findByRole("link", { name: /Retards répétés/ })).toHaveAttribute("href", "/dashboard/risks?tab=teachers&signal=lateness")
    expect(await screen.findByText("1 à risque")).toBeInTheDocument()
  })

  it("actualise toutes les données visibles du dashboard", async () => {
    renderWithQueryClient(<DashboardPage />)

    const refreshButton = await screen.findByRole("button", { name: "Mettre à jour les données" })
    const initialCalls = {
      pilotage: getDashboardPilotageMock.mock.calls.length,
      stats: getDashboardStatsMock.mock.calls.length,
      financial: fetchFinancialSummaryMock.mock.calls.length,
      actionItems: getDashboardActionItemsMock.mock.calls.length,
      schoolYears: listSchoolYearsMock.mock.calls.length,
    }
    fireEvent.click(refreshButton)

    await waitFor(() => {
      expect(getDashboardPilotageMock.mock.calls.length).toBeGreaterThan(initialCalls.pilotage)
      expect(getDashboardStatsMock.mock.calls.length).toBeGreaterThan(initialCalls.stats)
      expect(fetchFinancialSummaryMock.mock.calls.length).toBeGreaterThan(initialCalls.financial)
      expect(getDashboardActionItemsMock.mock.calls.length).toBeGreaterThan(initialCalls.actionItems)
      expect(listSchoolYearsMock.mock.calls.length).toBeGreaterThan(initialCalls.schoolYears)
    })
    expect(await screen.findByText(/Mis à jour :/)).toBeInTheDocument()
  })

  it("conserve la dernière actualisation après le rechargement de la page", async () => {
    window.localStorage.setItem("edutrack.dashboard.last-refresh:tenant-1", "2026-10-17T08:30:00.000Z")

    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Mis à jour : 17 oct. 2026 à 08:30")).toBeInTheDocument()
  })

  it("garde la cloche et les priorités synchronisées après une résolution serveur", async () => {
    const actions = [
      {
        id: "absence-item",
        type: "teacher_absences_high",
        referenceId: null,
        priority: "high" as const,
        message: "4 absences de professeurs sur les 7 derniers jours",
        generatedAt: "2026-05-12T08:00:00.000Z",
      },
      {
        id: "salary-item",
        type: "salary_pending",
        referenceId: null,
        priority: "medium" as const,
        message: "1 fiche de salaire à terminer",
        generatedAt: "2026-05-12T08:00:00.000Z",
      },
    ]
    getDashboardActionItemsMock
      .mockResolvedValueOnce(actions)
      .mockResolvedValueOnce([actions[1]])

    renderWithQueryClient(<DashboardPage />)

    await screen.findByText("Bonjour, Directeur Test")
    const notificationButton = screen.getByRole("button", { name: "Voir les notifications" })
    await waitFor(() => expect(notificationButton.querySelector("span")?.textContent).toBe("2"))
    fireEvent.click(notificationButton)
    expect((await screen.findAllByText("Absences profs élevées")).length).toBeGreaterThan(0)
    expect(await screen.findByText("2 points à suivre")).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole("button", { name: "Masquer cette notification" })[0]!)

    await waitFor(() => {
      expect(resolveDashboardActionItemMock).toHaveBeenCalledWith("absence-item")
      expect(screen.queryByText("Absences profs élevées")).not.toBeInTheDocument()
    })
    expect(screen.getByText("1 point à suivre")).toBeInTheDocument()
    expect(notificationButton.querySelector("span")?.textContent).toBe("1")
  })

  it("masque les données non autorisées pour un staff (validations seulement)", async () => {
    setAuth("staff", ["validations.view"])
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Bonjour, Staff Test")).toBeInTheDocument()
    // L'action est visible dans la zone « À surveiller » et aucune donnée financière n'est chargée.
    expect(await screen.findByRole("link", { name: new RegExp(VALIDATIONS_PRIORITY) })).toBeInTheDocument()
    expect(getSalarySummaryMock).not.toHaveBeenCalled()
    expect(fetchFinancialSummaryMock).not.toHaveBeenCalled()
  })

  it("un staff sans permission ne voit aucun chiffre de paiements, de professeurs ni de moyennes (règle Q8)", async () => {
    // L'API ne communique plus ces chiffres (null) : l'écran ne doit rien afficher à leur place.
    getDashboardPilotageMock.mockResolvedValue({
      population: { activeStudents: null, activeTeachers: null, activeClasses: 3 },
      academic: [],
      risks: { studentAbsences: null, studentGrades: null, studentPayments: null, teacherAbsences: null, teacherLateness: null, teachersAtRisk: null },
    })
    setAuth("staff", ["validations.view"])
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Bonjour, Staff Test")).toBeInTheDocument()
    await screen.findByRole("link", { name: new RegExp(VALIDATIONS_PRIORITY) })
    expect(screen.queryByText("Paiements en retard")).not.toBeInTheDocument()
    expect(screen.queryByText("Absentéisme à surveiller")).not.toBeInTheDocument()
    expect(screen.queryByText("Absences répétées")).not.toBeInTheDocument()
    expect(screen.queryByText("Présence professeurs")).not.toBeInTheDocument()
    expect(screen.queryByText("Présence élèves")).not.toBeInTheDocument()
    expect(screen.queryByText("Élèves confirmés")).not.toBeInTheDocument()
    expect(screen.queryByText("Professeurs")).not.toBeInTheDocument()
    expect(screen.queryByText("Progression pédagogique")).not.toBeInTheDocument()
  })

  it("un staff sans accès aux présences voit ses accès rapides, pas un graphique vide", async () => {
    setAuth("staff", ["students.view", "schedule.view"])
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Bonjour, Staff Test")).toBeInTheDocument()
    const access = await screen.findByRole("region", { name: "Vos accès" })
    expect(within(access).getByRole("link", { name: /Élèves/ })).toHaveAttribute("href", "/students")
    expect(within(access).getByRole("link", { name: /Emploi du temps/ })).toHaveAttribute("href", "/schedule")
    expect(within(access).queryByRole("link", { name: /Salaires/ })).not.toBeInTheDocument()
    expect(screen.queryByText("Présence des professeurs, 7 derniers jours")).not.toBeInTheDocument()
    expect(screen.queryByText("Aucune tendance de présence")).not.toBeInTheDocument()
  })

  it("à l'ouverture, demande un calcul frais des actions prioritaires (pas de décalage d'une à trois minutes)", async () => {
    renderWithQueryClient(<DashboardPage />)

    await screen.findByText("Actions prioritaires")
    await waitFor(() => expect(getDashboardActionItemsMock).toHaveBeenCalled())
    expect(getDashboardActionItemsMock.mock.calls[0]![0]).toEqual({ fresh: true })
  })

  it("le directeur garde le graphique de présence et n'a pas d'accès rapides", async () => {
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Présence des professeurs, 7 derniers jours")).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Vos accès" })).not.toBeInTheDocument()
  })

  it("ne mélange pas la permission salaire avec les données financières", async () => {
    setAuth("staff", ["salary.view"])
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Bonjour, Staff Test")).toBeInTheDocument()
    expect(screen.queryByText(VALIDATIONS_PRIORITY)).not.toBeInTheDocument()
    expect(screen.queryByText("Suivi financier")).not.toBeInTheDocument()
    expect(fetchFinancialSummaryMock).not.toHaveBeenCalled()
  })

  it("n'affiche pas les anciens onglets de présence ou de salaire", async () => {
    setAuth("staff", ["validations.view"])
    renderWithQueryClient(<DashboardPage />)

    await screen.findByText("Bonjour, Staff Test")
    expect(screen.queryByRole("tab")).not.toBeInTheDocument()
    expect(getSalarySummaryMock).not.toHaveBeenCalled()
  })

  it("travaille sur l'année active : ligne de contexte en lecture seule, sans sélecteur d'année, avec la pastille du nom de l'école", async () => {
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText(/Année scolaire 2025-2026/)).toBeInTheDocument()
    expect(screen.queryByRole("combobox", { name: "Année scolaire" })).not.toBeInTheDocument()
    expect(await screen.findByText("École Sainte Marie")).toBeInTheDocument()
    expect(await screen.findByRole("combobox", { name: "Période" })).toBeInTheDocument()
    expect(screen.getByText("Trimestre 1 · en cours")).toBeInTheDocument()
  })

  it("sans année active : message clair avec lien de configuration, sans erreur", async () => {
    listSchoolYearsMock.mockResolvedValue([{ id: "school-year-0", label: "2024-2025", status: "closed" }])
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText(/Aucune année scolaire active/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Configurer l'année scolaire" })).toHaveAttribute("href", "/academic/school-years")
    expect(screen.queryByRole("combobox", { name: "Période" })).not.toBeInTheDocument()
    expect(screen.queryByText("Tableau de bord indisponible")).not.toBeInTheDocument()
  })

  it("rend une période à venir indisponible à la sélection", async () => {
    renderWithQueryClient(<DashboardPage />)

    await screen.findByText("Trimestre 1 · en cours")
    fireEvent.click(await screen.findByRole("combobox", { name: "Période" }))

    expect(screen.getByRole("option", { name: /trimestre 2.*à venir/i })).toHaveAttribute("aria-disabled", "true")
  })

  it("trie les présences professeurs du cours le plus ancien au plus récent", async () => {
    // 9h : les trois cours (7h, 8h, 9h) sont dans l'extrait glissant.
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-05-12T09:00:00"))
    getTodayAttendanceMock.mockResolvedValue({
      date: "2026-05-12",
      courses: [
        { id: "present", startTime: "09:00:00", endTime: "10:00:00", teacherName: "Présent", subject: "Maths", className: "6A", status: "present" },
        { id: "pending", startTime: "08:00:00", endTime: "09:00:00", teacherName: "À pointer", subject: "Maths", className: "6A", status: null },
        { id: "absent", startTime: "07:00:00", endTime: "08:00:00", teacherName: "Absent", subject: "Maths", className: "6A", status: "absent" },
      ],
    })
    renderWithQueryClient(<DashboardPage />)

    const rows = await screen.findAllByRole("row")
    const attendanceRows = rows.filter((row) => /Présent|À pointer|Absent/.test(row.textContent ?? ""))
    // 07:00 (Absent) → 08:00 (À pointer) → 09:00 (Présent) : chronologique, l'heure prime sur le statut.
    expect(attendanceRows.map((row) => /Absent|À pointer|Présent/.exec(row.textContent ?? "")?.[0])).toEqual(["Absent", "À pointer", "Présent"])
    expect(screen.queryByRole("button", { name: "Contacter" })).not.toBeInTheDocument()
    vi.useRealTimers()
  })

  it("affiche dans les actions prioritaires les alertes à action (validations, salaires, bulletins bloqués), pas celles de consultation", async () => {
    getDashboardActionItemsMock.mockResolvedValue([
      { id: "validations", type: "validations_pending", referenceId: null, priority: "high", message: "2 décisions à prendre sur les pointages", generatedAt: "2026-05-12", dismissible: false },
      { id: "salary", type: "salary_pending", referenceId: null, priority: "medium", message: "3 fiches de salaire à terminer", generatedAt: "2026-05-12", dismissible: false },
      { id: "blocked", type: "report_cards_blocked", referenceId: "class-1", priority: "medium", message: "En 6ème A (Trimestre 1), les moyennes de 2 matières ne sont pas validées", generatedAt: "2026-05-12", dismissible: false, href: "/academic/report-cards?classId=class-1" },
      { id: "students", type: "student_at_risk", referenceId: null, priority: "high", message: "10 élèves à suivre", generatedAt: "2026-05-12", dismissible: true },
      { id: "teachers", type: "teacher_at_risk", referenceId: null, priority: "high", message: "6 professeurs à suivre pour leur assiduité", generatedAt: "2026-05-12", dismissible: true },
      { id: "absence", type: "teacher_absences_high", referenceId: null, priority: "high", message: "52 absences de professeurs sur les 7 derniers jours", generatedAt: "2026-05-12", dismissible: true },
    ])
    renderWithQueryClient(<DashboardPage />)

    const actions = await screen.findByText("Actions prioritaires")
    const actionCard = actions.closest("div[class*='rounded-lg']")
    await waitFor(() => expect(actionCard).toHaveTextContent("3 sujets"))
    expect(actionCard).toHaveTextContent("Validations horaires en attente")
    expect(actionCard).toHaveTextContent("Salaires à terminer")
    expect(actionCard).toHaveTextContent("Bulletins bloqués")
    expect(screen.getByRole("link", { name: /Bulletins bloqués/ })).toHaveAttribute("href", "/academic/report-cards?classId=class-1")
    expect(actionCard).not.toHaveTextContent("Élèves à risque")
    expect(actionCard).not.toHaveTextContent("Professeurs à suivre")
    expect(actionCard).not.toHaveTextContent("Absences profs élevées")
  })

  it("validations à traiter : ni bouton « Masquer », ni clôture par « Tout marquer comme traité », la carte les garde", async () => {
    getDashboardActionItemsMock.mockResolvedValue([
      { id: "validations", type: "validations_pending", referenceId: null, priority: "high", message: "5 décisions à prendre sur les pointages", generatedAt: "2026-11-23", dismissible: false },
      { id: "absence", type: "teacher_absences_high", referenceId: null, priority: "medium", message: "4 absences de professeurs sur les 7 derniers jours", generatedAt: "2026-11-23", dismissible: true },
    ])
    resolveDashboardActionItemMock.mockResolvedValue(undefined)
    renderWithQueryClient(<DashboardPage />)

    await screen.findByText("Bonjour, Directeur Test")
    const bell = screen.getByRole("button", { name: "Voir les notifications" })
    await waitFor(() => expect(bell.querySelector("span")?.textContent).toBe("2"))
    fireEvent.click(bell)

    expect(await screen.findByText("2 points à suivre")).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Masquer cette notification" })).toHaveLength(1)
    fireEvent.click(screen.getByRole("button", { name: "Tout marquer comme traité" }))

    await waitFor(() => expect(resolveDashboardActionItemMock).toHaveBeenCalledTimes(1))
    expect(resolveDashboardActionItemMock).toHaveBeenCalledWith("absence")
    expect(screen.getAllByText("5 décisions à prendre sur les pointages").length).toBeGreaterThan(0)
  })

  it("actions prioritaires : un échec de chargement n'affiche pas « Aucun sujet prioritaire »", async () => {
    getDashboardActionItemsMock.mockRejectedValue(new Error("boom"))
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Actions prioritaires indisponibles")).toBeInTheDocument()
    expect(screen.queryByText("Aucun sujet prioritaire pour le moment.")).not.toBeInTheDocument()
  })

  it("actions prioritaires : pendant le chargement, pas de message rassurant", async () => {
    getDashboardActionItemsMock.mockReturnValue(new Promise(() => undefined))
    renderWithQueryClient(<DashboardPage />)

    await screen.findByText("Actions prioritaires")
    expect(screen.queryByText("Aucun sujet prioritaire pour le moment.")).not.toBeInTheDocument()
  })

  it("aucune action ouverte : message « Aucun sujet prioritaire pour le moment. »", async () => {
    getDashboardActionItemsMock.mockResolvedValue([])
    renderWithQueryClient(<DashboardPage />)

    expect(await screen.findByText("Aucun sujet prioritaire pour le moment.")).toBeInTheDocument()
  })

  it("affiche dans les actions prioritaires le QR de salle à régénérer, avec un lien vers Salles & QR", async () => {
    getDashboardActionItemsMock.mockResolvedValue([
      { id: "qr", type: "room_qr_regenerate", referenceId: "room-1", priority: "medium", message: "Le QR de la salle Salle 101 a été scanné 2 600 fois : régénérez-le puis imprimez le nouveau code.", generatedAt: "2026-05-12", dismissible: false },
    ])
    renderWithQueryClient(<DashboardPage />)

    const actions = await screen.findByText("Actions prioritaires")
    const actionCard = actions.closest("div[class*='rounded-lg']")
    expect(actionCard).toHaveTextContent("1 sujet")
    expect(actionCard).toHaveTextContent("QR de salle à régénérer")
    expect(actionCard).toHaveTextContent("Salle 101")
    expect(screen.getByRole("link", { name: /QR de salle à régénérer/ })).toHaveAttribute("href", "/rooms")
  })

  it("mise en route : les étapes sont numérotées dans l'ordre reçu, même si une suivante est plus urgente", async () => {
    getDashboardActionItemsMock.mockResolvedValue([
      { id: "documents", type: "config_required_documents", referenceId: null, priority: "medium", message: "Documents d'inscription à définir", generatedAt: "2026-12-03", dismissible: true, setupOrder: 8 },
      { id: "classes", type: "config_classes", referenceId: null, priority: "high", message: "Aucune classe ouverte", generatedAt: "2026-12-03", dismissible: false, setupOrder: 10 },
    ])
    renderWithQueryClient(<DashboardPage />)

    const first = await screen.findByRole("link", { name: /Étape 1 :/ })
    expect(first).toHaveTextContent("Documents d'inscription à définir")
    expect(screen.getByRole("link", { name: /Étape 2 :/ })).toHaveTextContent("Aucune classe ouverte")
  })

  it("hors mise en route, aucun numéro dans le repère : le nombre de cas reste dans le texte (audit UI du 06/12)", async () => {
    getDashboardActionItemsMock.mockResolvedValue([
      { id: "qr", type: "room_qr_regenerate", referenceId: "room-1", priority: "medium", message: "3 salles ont un QR à régénérer.", generatedAt: "2026-05-12", dismissible: false },
    ])
    renderWithQueryClient(<DashboardPage />)

    const link = await screen.findByRole("link", { name: /Priorité moyenne :/ })
    expect(link).toHaveTextContent("3 salles ont un QR à régénérer.")
    expect(link.querySelector("[aria-hidden='true']")).not.toHaveTextContent(/\d/)
    expect(screen.queryByRole("link", { name: /Étape \d/ })).not.toBeInTheDocument()
  })

})
