import { type ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { navigateMock, scheduleMock, contextMock, claimsMock, scopeMock, lessonLogMock } = vi.hoisted(() => ({
  lessonLogMock: vi.fn(),
  navigateMock: vi.fn(),
  scheduleMock: vi.fn(),
  contextMock: vi.fn(),
  claimsMock: vi.fn(),
  scopeMock: vi.fn(),
}))

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom")
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock("@/modules/schedule/schedule.api", () => ({
  fetchTeacherSchedule: () => scheduleMock(),
}))

vi.mock("@/modules/academic/academic.api", () => ({
  fetchTeacherAcademicContext: () => contextMock(),
  fetchConductTeacherActions: () => Promise.resolve({ teacherActions: [] }),
  // Réclamations de bulletin confiées au professeur (aucune par défaut).
  TEACHER_CLAIMS_QUERY_KEY: ["academic", "teacher-claims"],
  listTeacherReportCardClaims: () => claimsMock(),
  fetchEvaluationsScope: () => scopeMock(),
}))

vi.mock("@/modules/lesson-log/lesson-log.api", async () => ({
  ...await vi.importActual<typeof import("@/modules/lesson-log/lesson-log.api")>("@/modules/lesson-log/lesson-log.api"),
  fetchTeacherLessonLogSummary: () => lessonLogMock(),
}))

vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }))

vi.mock("@/shared/api/client", () => ({
  apiClient: { get: vi.fn().mockResolvedValue({ data: [] }) },
}))

import TeacherDashboardPage from "@/modules/dashboard/TeacherDashboardPage"
import { useAuthStore } from "@/shared/store/auth.store"

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<MemoryRouter><QueryClientProvider client={client}>{ui}</QueryClientProvider></MemoryRouter>)
}

describe("TeacherDashboardPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-10-15T12:00:00.000Z"))
    vi.clearAllMocks()
    useAuthStore.setState({
      user: {
        id: "teacher-1", name: "Mariam Coulibaly", role: "teacher", phone: null, email: "mariam@example.com",
        profilePhotoUrl: null, mustChangePassword: false, tenantId: "tenant-1", schemaName: "school_sainte_marie", plan: "standard",
      },
      permissions: [], accessToken: null,
    })
    claimsMock.mockResolvedValue([])
    lessonLogMock.mockResolvedValue({ held: 0, toWrite: 0, late: 0, pendingSessions: [] })
    scopeMock.mockResolvedValue({
      preparation: [{
        subjectId: "subject-1", subjectName: "Mathématiques", status: "in_progress", calculationStarted: false, noEvaluation: false,
        correctionStatus: null, evaluationCount: 2, expectedGrades: 24, enteredGrades: 22, missingGrades: 2, reasons: [],
        canStartCalculation: false, canRecalculate: false, canFinalize: false,
      }],
      // Deux devoirs passés : 12 notes sur 12, puis 10 sur 12 (2 notes dues).
      evaluations: [
        { id: "ev-1", label: "Devoir 1", type: "scheduled", subjectId: "subject-1", evaluationDate: "2026-10-01", grades: Array.from({ length: 12 }), statuses: [] },
        { id: "ev-2", label: "Devoir 2", type: "scheduled", subjectId: "subject-1", evaluationDate: "2026-10-15", grades: Array.from({ length: 10 }), statuses: [] },
      ],
      periodState: { isClosed: false },
    })
    scheduleMock.mockResolvedValue([{
      id: "slot-1", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques", room_id: "room-1", room_name: "A1",
      start_at: "2099-01-01T08:00:00.000Z", end_at: "2099-01-01T09:00:00.000Z",
    }])
    contextMock.mockResolvedValue({
      classes: [{ id: "class-1", name: "6ème A", levelId: "level-1", levelName: "6ème", schoolYearId: "year-1", schoolYearLabel: "2098-2099" }],
      gradingPeriods: [{ id: "period-1", schoolYearId: "year-1", label: "1er trimestre", startDate: "2098-09-01", endDate: "2098-12-20", isCompleted: false, isCurrent: true, notesEntryOpen: true }],
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it("place les corrections demandées par la direction en tête et ouvre la classe concernée", async () => {
    claimsMock.mockResolvedValue([{
      id: "claim-1", classId: "class-1", className: "6ème A", subjectId: "subject-1", subjectName: "Anglais",
      gradingPeriodId: "period-1", periodLabel: "1er trimestre", studentId: "student-1", studentName: "KOUAMÉ Serge",
      reason: "Note de 8 au lieu de 18", decidedAt: "2026-10-15T08:00:00.000Z", phase: "before",
    }])
    renderWithClient(<TeacherDashboardPage />)
    expect(await screen.findByRole("heading", { name: "À faire" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /Anglais · 6ème A/ }))
    expect(navigateMock).toHaveBeenCalledWith("/academic/notes?tab=evaluations&classId=class-1&gradingPeriodId=period-1&claimId=claim-1")
  })

  it("rappelle sur le prochain cours qu'une évaluation y est prévue", async () => {
    scheduleMock.mockResolvedValue([{
      id: "slot-1", class_id: "class-1", class_name: "6ème A", subject_name: "Maths", subject_id: "subject-1",
      room_id: "room-1", room_name: "A1", start_at: "2026-10-15T14:00:00.000Z", end_at: "2026-10-15T15:00:00.000Z",
    }])
    contextMock.mockResolvedValue({
      classes: [{ id: "class-1", name: "6ème A", levelId: "level-1", levelName: "6ème", schoolYearId: "year-1", schoolYearLabel: "2026-2027" }],
      gradingPeriods: [{ id: "period-1", schoolYearId: "year-1", label: "1er trimestre", startDate: "2026-09-01", endDate: "2026-12-20", isCompleted: false, isCurrent: true, notesEntryOpen: true }],
    })
    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByText("Prochain cours")).toBeInTheDocument()
    expect(await screen.findByText("Évaluation prévue")).toBeInTheDocument()
  })

  it("donne accès au cours du jour et aux notes de la classe attribuée", async () => {
    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByText("Prochain cours")).toBeInTheDocument()
    // L'aide s'ouvre depuis « Aide et support » (menu profil du bandeau commun), plus depuis un bouton de la page.
    expect(screen.queryByRole("button", { name: "Ouvrir l'aide de la page" })).not.toBeInTheDocument()
    // La cloche vit dans le bandeau commun (TeacherTopBar), plus dans la page.
    expect(screen.queryByRole("button", { name: /Mes notifications/ })).not.toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Bonjour, Mariam" })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: "Saisir les notes" }))
    expect(navigateMock).toHaveBeenCalledWith("/academic/notes?classId=class-1&gradingPeriodId=period-1")
    fireEvent.click(screen.getAllByRole("button", { name: /6ème A/ })[1])
    expect(navigateMock).toHaveBeenCalledWith("/academic/notes?classId=class-1&gradingPeriodId=period-1")
  })

  it("résume l'avancement de chaque classe et liste les notes manquantes à faire", async () => {
    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByRole("heading", { name: "À faire" })).toBeInTheDocument()
    expect(screen.getByText("2 notes manquantes · 6ème A")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Mes classes · 1er trimestre" })).toBeInTheDocument()
    expect(screen.getByText("Notes 22/24 · saisie en cours")).toBeInTheDocument()
    expect(screen.getByRole("progressbar", { name: "Notes saisies en 6ème A" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /2 notes manquantes · 6ème A/ }))
    expect(navigateMock).toHaveBeenCalledWith("/academic/notes?tab=evaluations&classId=class-1&gradingPeriodId=period-1&evaluationId=ev-2")
  })

  it("début d’année : ni cahier de textes sans séance tenue, ni barre de notes vide", async () => {
    scopeMock.mockResolvedValue({
      preparation: [{
        subjectId: "subject-1", subjectName: "Mathématiques", status: "in_progress", calculationStarted: false, noEvaluation: false,
        correctionStatus: null, evaluationCount: 0, expectedGrades: 0, enteredGrades: 0, missingGrades: 0, reasons: ["NO_EVALUATIONS"],
        canStartCalculation: false, canRecalculate: false, canFinalize: false,
      }],
      periodState: { isClosed: false },
    })
    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByText(/Aucune évaluation pour le moment/)).toBeInTheDocument()
    expect(screen.queryByRole("progressbar", { name: "Notes saisies en 6ème A" })).not.toBeInTheDocument()
    expect(screen.queryByText("Sans évaluation")).not.toBeInTheDocument()
    await waitFor(() => expect(lessonLogMock).toHaveBeenCalled())
    expect(screen.queryByRole("link", { name: /Cahier de textes/ })).not.toBeInTheDocument()
  })

  it("n’affiche pas l’alerte du cahier de textes quand il est à jour", async () => {
    lessonLogMock.mockResolvedValue({ held: 3, toWrite: 0, late: 0, pendingSessions: [], corrections: 0, correctionSessions: [] })
    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByText("Prochain cours")).toBeInTheDocument()
    await waitFor(() => expect(lessonLogMock).toHaveBeenCalled())
    expect(screen.queryByRole("link", { name: /Cahier de textes/ })).not.toBeInTheDocument()
  })

  it("affiche l’alerte du cahier de textes avec la mention quand une correction est demandée", async () => {
    lessonLogMock.mockResolvedValue({
      held: 3, toWrite: 0, late: 0, pendingSessions: [],
      corrections: 1, correctionSessions: [{ scheduleId: "slot-0", sessionDate: "2026-10-14" }],
    })
    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByRole("link", { name: /Cahier de textes/ })).toHaveTextContent("1 correction demandée")
  })

  it("annonce ensemble les séances à rédiger et les corrections demandées", async () => {
    lessonLogMock.mockResolvedValue({ held: 5, toWrite: 2, late: 0, pendingSessions: [], corrections: 2, correctionSessions: [] })
    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByRole("link", { name: /Cahier de textes/ })).toHaveTextContent("2 à rédiger · 2 corrections demandées")
  })

  it("masque « Saisir les notes » quand la classe du cours n’a aucune note à saisir", async () => {
    scopeMock.mockResolvedValue({
      preparation: [{
        subjectId: "subject-1", subjectName: "Mathématiques", status: "in_progress", calculationStarted: false, noEvaluation: false,
        correctionStatus: null, evaluationCount: 1, expectedGrades: 12, enteredGrades: 12, missingGrades: 0, reasons: [],
        canStartCalculation: true, canRecalculate: false, canFinalize: false,
      }],
      evaluations: [
        { id: "ev-1", label: "Devoir 1", type: "scheduled", subjectId: "subject-1", evaluationDate: "2026-10-01", grades: Array.from({ length: 12 }), statuses: [] },
      ],
      periodState: { isClosed: false },
    })
    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByRole("button", { name: /Préparer le cours/ })).toBeInTheDocument()
    await waitFor(() => expect(scopeMock).toHaveBeenCalled())
    expect(screen.queryByRole("button", { name: "Saisir les notes" })).not.toBeInTheDocument()
  })

  it("ouvre T2 pour la saisie pendant la revue de T1", async () => {
    contextMock.mockResolvedValue({
      classes: [{ id: "class-1", name: "6ème A", levelId: "level-1", levelName: "6ème", schoolYearId: "year-1", schoolYearLabel: "2098-2099" }],
      gradingPeriods: [
        { id: "period-1", schoolYearId: "year-1", label: "1er trimestre", isCurrent: true, notesEntryOpen: false, conductReviewOpen: true },
        { id: "period-2", schoolYearId: "year-1", label: "2e trimestre", isCurrent: true, notesEntryOpen: true, conductReviewOpen: false },
      ],
    })
    renderWithClient(<TeacherDashboardPage />)

    fireEvent.click(await screen.findByRole("button", { name: "Saisir les notes" }))
    expect(navigateMock).toHaveBeenCalledWith("/academic/notes?classId=class-1&gradingPeriodId=period-2")
  })

  it("affiche une journée terminée avec les statuts de chaque cours", async () => {
    scheduleMock.mockResolvedValue([{
      id: "slot-past", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques", room_id: "room-1", room_name: "A1",
      start_at: "2026-10-15T08:00:00.000Z", end_at: "2026-10-15T09:00:00.000Z",
    }, {
      id: "slot-absent", class_id: "class-1", class_name: "6ème A", subject_name: "Français", room_id: "room-1", room_name: "A1",
      start_at: "2026-10-15T10:17:00.000Z", end_at: "2026-10-15T11:23:00.000Z", attendance_status: "absent",
    }])

    renderWithClient(<TeacherDashboardPage />)

    expect(await screen.findByRole("heading", { name: "Journée terminée" })).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Résumé des cours du jour" })).toHaveTextContent("Vos 2 cours prévus aujourd’hui sont terminés. Consultez leur statut ci-dessous.")
    expect(screen.getByText("Terminé")).toBeInTheDocument()
    // Audit F2-U7-07 : même libellé que « Mon planning ».
    expect(screen.getByText("Non pointé")).toBeInTheDocument()
    expect(screen.getByText("10:17")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Ouvrir le cours" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Préparer le cours" })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("region", { name: "Résumé des cours du jour" }).querySelector("button")!)
    expect(navigateMock).toHaveBeenCalledWith("/attendance")
  })

  it("accorde le résumé au singulier", async () => {
    scheduleMock.mockResolvedValue([{ id: "slot-1", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques", start_at: "2026-10-15T08:00:00.000Z", end_at: "2026-10-15T09:00:00.000Z" }])
    renderWithClient(<TeacherDashboardPage />)
    expect(await screen.findByText("Votre cours prévu aujourd’hui est terminé. Consultez son statut ci-dessous.")).toBeInTheDocument()
  })

  it("réserve journée libre à une vraie journée sans cours", async () => {
    scheduleMock.mockResolvedValue([])
    renderWithClient(<TeacherDashboardPage />)
    expect(await screen.findByRole("heading", { name: "Journée libre" })).toBeInTheDocument()
    expect(screen.getByText(/Aucun cours prévu aujourd’hui/)).toBeInTheDocument()
    // Journée libre : pas de section « Planning du jour » vide sous la carte.
    expect(screen.queryByRole("heading", { name: "Planning du jour" })).not.toBeInTheDocument()
    expect(screen.queryByText("Vos cours apparaîtront ici lorsqu’ils seront planifiés.")).not.toBeInTheDocument()
    expect(screen.queryByText("Journée terminée")).not.toBeInTheDocument()
  })

  it("conserve les actions du cours en cours", async () => {
    scheduleMock.mockResolvedValue([{ id: "slot-1", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques", start_at: "2026-10-15T11:17:00.000Z", end_at: "2026-10-15T12:43:00.000Z" }])
    renderWithClient(<TeacherDashboardPage />)
    expect(await screen.findByText("Cours en cours")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le cours" }))
    expect(navigateMock).toHaveBeenCalledWith("/attendance")
  })

  it("passe automatiquement de prochain à en cours puis à terminée", async () => {
    const ticks: Array<() => void> = []
    vi.spyOn(window, "setInterval").mockImplementation((callback) => {
      if (typeof callback === "function") ticks.push(callback)
      return ticks.length
    })
    vi.setSystemTime(new Date("2026-10-15T08:59:00.000Z"))
    scheduleMock.mockResolvedValue([{ id: "slot-1", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques", start_at: "2026-10-15T09:00:00.000Z", end_at: "2026-10-15T10:00:00.000Z" }])

    renderWithClient(<TeacherDashboardPage />)
    expect(await screen.findByText("Prochain cours")).toBeInTheDocument()
    await act(async () => {
      vi.setSystemTime(new Date("2026-10-15T09:00:00.000Z"))
      ticks.forEach((tick) => tick())
    })
    expect(screen.getByText("Cours en cours")).toBeInTheDocument()
    await act(async () => {
      vi.setSystemTime(new Date("2026-10-15T10:01:00.000Z"))
      ticks.forEach((tick) => tick())
    })
    expect(screen.getByRole("heading", { name: "Journée terminée" })).toBeInTheDocument()
  })

  it("recharge les cours du nouveau jour métier après minuit", async () => {
    const ticks: Array<() => void> = []
    vi.spyOn(window, "setInterval").mockImplementation((callback) => {
      if (typeof callback === "function") ticks.push(callback)
      return ticks.length
    })
    vi.setSystemTime(new Date("2026-10-15T23:59:00.000Z"))
    scheduleMock.mockReset()
    scheduleMock.mockResolvedValueOnce([{ id: "slot-1", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques", start_at: "2026-10-15T08:00:00.000Z", end_at: "2026-10-15T09:00:00.000Z" }])
      .mockResolvedValue([])

    renderWithClient(<TeacherDashboardPage />)
    expect(await screen.findByRole("heading", { name: "Journée terminée" })).toBeInTheDocument()
    await act(async () => {
      vi.setSystemTime(new Date("2026-10-16T00:01:00.000Z"))
      ticks.forEach((tick) => tick())
    })
    expect(ticks.length).toBeGreaterThan(0)
    expect(scheduleMock.mock.calls.length).toBeGreaterThanOrEqual(2)
    await waitFor(() => expect(screen.getByRole("heading", { name: "Journée libre" })).toBeInTheDocument())
  })
})
