import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({
  teacherList: vi.fn(), summary: vi.fn(), sessions: vi.fn(), detail: vi.fn(), options: vi.fn(),
  parentList: vi.fn(), parentEntry: vi.fn(), students: vi.fn(), readTarget: vi.fn(),
}))
vi.mock("@/modules/lesson-log/lesson-log.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/lesson-log/lesson-log.api")>()),
  fetchTeacherLessonLog: (...args: unknown[]) => api.teacherList(...args),
  fetchLessonLogSummary: (...args: unknown[]) => api.summary(...args),
  fetchLessonLogSessions: (...args: unknown[]) => api.sessions(...args),
  fetchLessonLogDetail: (...args: unknown[]) => api.detail(...args),
  fetchParentLessonLog: (...args: unknown[]) => api.parentList(...args),
  fetchParentLessonLogEntry: (...args: unknown[]) => api.parentEntry(...args),
  markParentNotificationsReadForTarget: (...args: unknown[]) => api.readTarget(...args),
}))
vi.mock("@/modules/academic/evaluation-review.api", () => ({ fetchReviewOptions: (...args: unknown[]) => api.options(...args) }))
vi.mock("@/modules/parent-portal/parent.api", () => ({ listParentStudents: () => api.students() }))

import LessonLogPage from "@/modules/lesson-log/LessonLogPage"
import ParentLessonLogPage from "@/modules/lesson-log/ParentLessonLogPage"
import TeacherLessonLogPage from "@/modules/lesson-log/TeacherLessonLogPage"
import { useAuthStore, type PermissionKey } from "@/shared/store/auth.store"

const wrap = (ui: ReactNode, path: string, route = "*") => render(
  <MemoryRouter initialEntries={[path]}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Routes><Route path={route} element={ui} /></Routes>
    </QueryClientProvider>
  </MemoryRouter>,
)

const session = (overrides: Record<string, unknown> = {}) => ({
  scheduleId: "s1", sessionDate: "2026-11-23", teacherId: "t1", teacherName: "Koffi N’Guessan", classId: "c1", className: "4ème A",
  levelId: "l1", subjectId: "m1", subjectName: "Mathématiques", startTime: "07:30", endTime: "08:30", roomName: "Salle 2",
  checkedInAt: null, status: "late", daysSinceSession: 4, lastReminderAt: null, entry: null, ...overrides,
})

describe("liste du cahier de textes (professeur)", () => {
  beforeEach(() => {
    api.teacherList.mockReset().mockResolvedValue({
      schoolYearId: "y1", periods: [{ id: "p1", label: "Trimestre 3", startDate: "", endDate: "" }], classes: [{ id: "c1", name: "4ème A" }, { id: "c2", name: "6ème A" }],
      gradingPeriodId: "p1", classId: null, validationRequired: true,
      pending: [session({ status: "to_write" })],
      entries: [session({ scheduleId: "s3", status: "published", sessionDate: "2026-11-26", entry: { id: "e1", status: "published", content: "Fractions", homework: { type: "exercises", description: "Ex. 8 et 9 p. 53", dueDate: "2026-11-30" }, attachmentCount: 1, correctionRequested: false, correctionComment: null, modifiedAfterPublication: false, publishedAt: null, submittedAt: null } })],
    })
  })

  it("carte « À rédiger » en haut, puis entrées par jour avec badge et devoir", async () => {
    wrap(<TeacherLessonLogPage />, "/cahier-de-textes")
    expect(await screen.findByRole("heading", { name: "À rédiger" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Rédiger/ })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Jeudi 26 novembre" })).toBeInTheDocument()
    expect(screen.getByText("Publiée")).toBeInTheDocument()
    expect(screen.getByText(/Ex\. 8 et 9 p\. 53/)).toBeInTheDocument()
    expect(screen.getByText(/Trimestre 3 · Toutes les classes/)).toBeInTheDocument()
  })

  it("la liste dépend de la classe choisie (filtre côté serveur)", async () => {
    wrap(<TeacherLessonLogPage />, "/cahier-de-textes?class=c2")
    await screen.findByRole("heading", { name: "À rédiger" })
    expect(api.teacherList).toHaveBeenCalledWith({ gradingPeriodId: undefined, classId: "c2" })
  })
})

describe("suivi direction", () => {
  const setPermissions = (permissions: PermissionKey[]) => useAuthStore.setState({ user: { id: "u1", name: "Directeur", role: "director" } as never, permissions })
  beforeEach(() => {
    api.options.mockReset().mockImplementation(async (params: { schoolYearId?: string }) => ({
      schoolYears: [{ id: "y1", label: "2026-2027", active: true }],
      gradingPeriods: params.schoolYearId ? [{ id: "p1", label: "Trimestre 3", schoolYearId: "y1", isCurrent: true, isFuture: false, hasEvaluations: true, notesEntryOpen: true }] : [],
      levels: [], classes: [{ id: "c1", label: "4ème A", levelId: "l1" }], subjects: [], teachers: [],
    }))
    api.summary.mockReset().mockResolvedValue({ schoolYearId: "y1", gradingPeriodId: "p1", held: 42, written: 31, writtenRate: 74, toWrite: 4, late: 7, toValidate: 2, published: 29, correctionRequested: 0, modifiedAfterPublication: 0, teachersToRemind: 11, lateThresholdHours: 48, validationRequired: true, autoReminderEnabled: false, autoReminderTime: "18:00" })
    api.sessions.mockReset().mockResolvedValue({ items: [session()], page: 1, limit: 100, hasMore: false })
    api.detail.mockReset().mockResolvedValue({
      session: session(), entry: null, history: [], steps: { held: true, reminderSent: false, written: false, published: false },
      lastReminder: null, reminderCount: 0, teacherRecentEntries: [], validationRequired: true,
    })
  })

  it("indicateurs, onglets et détail d'une séance en retard", async () => {
    setPermissions(["cahier_textes.consulter", "cahier_textes.relancer", "cahier_textes.valider"])
    wrap(<LessonLogPage />, "/academic/cahier-de-textes")
    expect(await screen.findByText("42")).toBeInTheDocument()
    expect(screen.getByText("74 % des séances")).toBeInTheDocument()
    for (const tab of ["En retard", "À rédiger", "À valider", "Publiées"]) expect(screen.getByRole("tab", { name: new RegExp(tab) })).toBeInTheDocument()
    expect(await screen.findByText("Aucune entrée au cahier de textes")).toBeInTheDocument()
    expect(screen.getByRole("list", { name: "Avancement de la séance" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Relancer les professeurs/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Envoyer un rappel" })).toBeInTheDocument()
  })

  it("séance rédigée sans rappel : pas d'étape « Rappel envoyé » vide ; notes spontanées du cours affichées", async () => {
    setPermissions(["cahier_textes.consulter", "cahier_textes.valider"])
    const entry = { id: "e1", status: "submitted" as const, content: "Révisions", homework: null, attachments: [], correctionRequested: false, correctionComment: null, correctionRequestedAt: null, modifiedAfterPublication: false, publishedAt: null, submittedAt: "2026-11-23T07:06:00.000Z", teacherName: "Koffi N’Guessan" }
    api.detail.mockResolvedValue({
      session: session({ status: "to_validate" }), entry, history: [], steps: { held: true, reminderSent: false, written: true, published: false },
      lastReminder: null, reminderCount: 0, teacherRecentEntries: [], validationRequired: true,
      spontaneousGrades: [
        { studentId: "st1", studentName: "Aya Koné", kind: "grade", score: 15, maxScore: 20, points: null, comment: "Exposé oral" },
        { studentId: "st2", studentName: "Yao Kouassi", kind: "bonus", score: null, maxScore: null, points: -2, comment: "Bavardage" },
      ],
    })
    wrap(<LessonLogPage />, "/academic/cahier-de-textes")
    const steps = await screen.findByRole("list", { name: "Avancement de la séance" })
    expect(within(steps).getAllByRole("listitem").map((item) => item.textContent?.replace(/ : (fait|à venir)/, ""))).toEqual(["Séance tenue", "Rédigée", "Publiée"])
    const grades = screen.getByRole("region", { name: "Notes spontanées · 2" })
    expect(within(grades).getByText("Aya Koné")).toBeInTheDocument()
    expect(within(grades).getByText("15/20")).toBeInTheDocument()
    expect(within(grades).getByText("−2 pts")).toBeInTheDocument()
    expect(within(grades).getByText(/Bavardage/)).toBeInTheDocument()
  })

  it("sans note spontanée pendant le cours : aucune section vide", async () => {
    setPermissions(["cahier_textes.consulter"])
    wrap(<LessonLogPage />, "/academic/cahier-de-textes")
    expect(await screen.findByText("Aucune entrée au cahier de textes")).toBeInTheDocument()
    expect(screen.queryByText(/Notes spontanées/)).not.toBeInTheDocument()
    // Séance non rédigée : le rappel reste une étape possible.
    expect(within(screen.getByRole("list", { name: "Avancement de la séance" })).getAllByRole("listitem")).toHaveLength(4)
  })

  it("sans le droit de relancer : ni bouton de relance ni sélection multiple", async () => {
    setPermissions(["cahier_textes.consulter"])
    wrap(<LessonLogPage />, "/academic/cahier-de-textes")
    expect(await screen.findByText("Aucune entrée au cahier de textes")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Relancer les professeurs/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Envoyer un rappel" })).not.toBeInTheDocument()
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
  })

  it("la recherche ne relance la liste qu'après la saisie (temporisation), sans squelette", async () => {
    setPermissions(["cahier_textes.consulter"])
    wrap(<LessonLogPage />, "/academic/cahier-de-textes")
    await screen.findByText("Aucune entrée au cahier de textes")
    const calls = api.sessions.mock.calls.length
    const search = screen.getByRole("searchbox")
    for (const value of ["M", "Ma", "Mat", "Math"]) fireEvent.change(search, { target: { value } })
    expect(api.sessions.mock.calls.length).toBe(calls)
    await waitFor(() => expect(api.sessions).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Math" })))
    expect(api.sessions.mock.calls.length).toBe(calls + 1)
    expect(screen.queryByRole("status", { name: "Chargement des séances" })).not.toBeInTheDocument()
  })

  it("la sélection est mémorisée dans l'URL", async () => {
    setPermissions(["cahier_textes.consulter", "cahier_textes.relancer"])
    wrap(<LessonLogPage />, "/academic/cahier-de-textes?pick=s1_2026-11-23")
    const list = await screen.findByRole("list", { name: /Séances : En retard/ })
    expect(within(list).getByRole("checkbox")).toBeChecked()
    expect(screen.getByText("1 séance sélectionnée")).toBeInTheDocument()
  })
})

describe("cahier de textes (parent)", () => {
  beforeEach(() => {
    api.students.mockReset().mockResolvedValue([{ id: "st1", first_name: "Aya", last_name: "KONÉ", class_name: "6ème A" }])
    api.readTarget.mockReset().mockResolvedValue(undefined)
    api.parentList.mockReset().mockResolvedValue({
      student: null, weekHomeworkCount: 2, nextDueDate: "2026-11-30", counts: { all: 1, homework: 1, attachments: 1 },
      periods: [{ id: "p1", label: "Trimestre 1", startDate: "2026-09-01", endDate: "2026-12-15" }, { id: "p2", label: "Trimestre 2", startDate: "2027-01-05", endDate: "2027-03-31" }],
      months: ["2026-11", "2026-10"], gradingPeriodId: null, month: null,
      entries: [{ id: "e1", sessionDate: "2026-11-26", startTime: "08:30", endTime: "09:30", subjectName: "Mathématiques", teacherName: "Koffi N’Guessan", content: "Fractions", homework: { type: "exercises", description: "Ex. 8", dueDate: "2026-11-30" }, attachmentCount: 1 }],
    })
    api.parentEntry.mockReset().mockResolvedValue({ id: "e1", sessionDate: "2026-11-26", startTime: "08:30", endTime: "09:30", subjectName: "Mathématiques", teacherName: "Koffi N’Guessan", content: "Fractions", homework: { type: "exercises", description: "Exercices 8 et 9 page 53", dueDate: "2026-11-30" }, attachments: [] })
  })

  it("devoirs de la semaine, filtres, marque lues les notifications du cahier", async () => {
    wrap(<ParentLessonLogPage />, "/parent/cahier-de-textes")
    expect(await screen.findByText("Travail à la maison cette semaine")).toBeInTheDocument()
    expect(screen.getByText("Prochain : lundi 30 novembre")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Travail à la maison · 1" })).toBeInTheDocument()
    await waitFor(() => expect(api.readTarget.mock.calls[0]?.[0]).toEqual({ studentId: "st1", target: "lesson_log" }))
    fireEvent.click(screen.getByRole("button", { name: "Travail à la maison · 1" }))
    await waitFor(() => expect(api.parentList).toHaveBeenCalledWith("st1", "homework", { gradingPeriodId: undefined, month: undefined }))
  })

  it("ouvre le détail par lien direct (?entry=) et se ferme par Échap", async () => {
    wrap(<ParentLessonLogPage />, "/parent/cahier-de-textes?entry=e1")
    const dialog = await screen.findByRole("dialog")
    expect(await within(dialog).findByText("Exercices 8 et 9 page 53")).toBeInTheDocument()
    fireEvent.keyDown(dialog, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  })

  it("période : filtre côté serveur, mémorisée dans l'adresse, et garde la liste (atténuée) pendant le chargement", async () => {
    wrap(<ParentLessonLogPage />, "/parent/cahier-de-textes")
    expect(await screen.findByText("Mathématiques")).toBeInTheDocument()
    let release: (value: unknown) => void = () => undefined
    api.parentList.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))

    fireEvent.click(screen.getByRole("combobox", { name: "Période" }))
    fireEvent.click(await screen.findByRole("option", { name: "Trimestre 2" }))

    await waitFor(() => expect(api.parentList).toHaveBeenLastCalledWith("st1", "all", { gradingPeriodId: "p2", month: undefined }))
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getByText("Mathématiques")).toBeInTheDocument()
    expect(screen.queryByLabelText("Chargement des séances")).not.toBeInTheDocument()

    release({ student: null, weekHomeworkCount: 0, nextDueDate: null, counts: { all: 0, homework: 0, attachments: 0 }, periods: [], months: [], gradingPeriodId: "p2", month: null, entries: [] })
    expect(await screen.findByText("Aucune séance publiée")).toBeInTheDocument()
    expect(screen.getByText(/Essayez une autre période ou un autre mois/)).toBeInTheDocument()
  })

  it("mois : filtre côté serveur et remplace la période (sélecteur de période désactivé)", async () => {
    wrap(<ParentLessonLogPage />, "/parent/cahier-de-textes")
    expect(await screen.findByText("Mathématiques")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("combobox", { name: "Mois" }))
    fireEvent.click(await screen.findByRole("option", { name: "Octobre 2026" }))

    await waitFor(() => expect(api.parentList).toHaveBeenLastCalledWith("st1", "all", { gradingPeriodId: undefined, month: "2026-10" }))
    expect(screen.getByRole("combobox", { name: "Période" })).toBeDisabled()
  })

  it("lien direct (?period= / ?month=) : les filtres sont appliqués dès le premier chargement", async () => {
    wrap(<ParentLessonLogPage />, "/parent/cahier-de-textes?period=p1")
    await waitFor(() => expect(api.parentList).toHaveBeenCalledWith("st1", "all", { gradingPeriodId: "p1", month: undefined }))
  })

  it("les sélecteurs de période et de mois sont présents (désactivés) avant l'arrivée des données : la page ne se décale pas", async () => {
    api.parentList.mockReset().mockReturnValue(new Promise(() => undefined))
    wrap(<ParentLessonLogPage />, "/parent/cahier-de-textes")
    expect(await screen.findByRole("combobox", { name: "Période" })).toBeDisabled()
    expect(screen.getByRole("combobox", { name: "Mois" })).toBeDisabled()
  })
})
