import { describe, it, expect, vi, beforeEach } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter } from "react-router-dom"

import TeacherSchedulePage from "../TeacherSchedulePage"
import { teacherScheduleApi, type ScheduleSlot } from "../attendance.api"

vi.mock("@/shared/store/auth.store", () => {
  const authState = { user: { id: "user-123", name: "Diallo Ibrahim", role: "teacher" }, permissions: [] as string[] }
  return { useAuthStore: (selector?: (state: typeof authState) => unknown) => (selector ? selector(authState) : authState) }
})
vi.mock("@/shared/hooks/useNetworkStatus", () => ({ useNetworkStatus: () => ({ isOnline: true }) }))
vi.mock("@/shared/store/rollCall.store", () => {
  const rollCallState = { flows: {}, getFlowState: () => "idle", markDone: vi.fn() }
  const useRollCallStore = Object.assign(
    (selector?: (state: typeof rollCallState) => unknown) => (selector ? selector(rollCallState) : rollCallState),
    { getState: () => rollCallState },
  )
  return { useRollCallStore }
})
vi.mock("@/modules/lesson-log/lesson-log.api", () => ({
  fetchTeacherLessonLogSummary: vi.fn().mockResolvedValue({ toWrite: 0, late: 0, pendingSessions: [] }),
}))
vi.mock("@/modules/academic/academic.api", () => ({ fetchTeacherAcademicContext: vi.fn().mockResolvedValue({ classes: [] }) }))
vi.mock("../attendance.api", () => ({
  teacherScheduleApi: { getMyScheduleWeek: vi.fn(), getMyAttendanceForDate: vi.fn(), getMyCompliance: vi.fn() },
}))
// Cartes et flux simplifiés : le test porte sur la garde de la page, pas sur l'horloge des cours.
vi.mock("../components/CourseCard", () => ({
  default: ({ slot, onStartCourse }: { slot: ScheduleSlot; onStartCourse: (slot: ScheduleSlot) => void }) => (
    <li><span>{slot.subject_name}</span><button type="button" onClick={() => onStartCourse(slot)}>Démarrer {slot.subject_name}</button></li>
  ),
}))
vi.mock("../components/TeacherCheckInFlow", () => ({ default: () => <p>Pointage ouvert</p> }))

// Un créneau chaque jour de la semaine : n'importe quel jour choisi a un cours.
const everyDay = (subject: string): ScheduleSlot[] => [1, 2, 3, 4, 5, 6].map((day) => ({
  id: `slot-${subject}-${day}`, class_id: "class-1", class_name: "6e A", subject_name: subject, room_id: "room-1", room_name: "A1",
  day_of_week: day, start_time: "08:00", end_time: "09:00",
}))

describe("TeacherSchedulePage – changement de jour", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(teacherScheduleApi.getMyAttendanceForDate).mockResolvedValue([])
    vi.mocked(teacherScheduleApi.getMyCompliance).mockResolvedValue(null)
  })

  const renderPage = () => render(
    <BrowserRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TeacherSchedulePage /></QueryClientProvider></BrowserRouter>,
  )
  const otherDay = () => screen.getAllByRole("button", { name: /^Afficher les cours du/ }).find((button) => button.getAttribute("aria-pressed") !== "true")!

  it("garde les cours affichés (atténués) pendant le chargement du jour suivant, puis affiche les nouveaux", async () => {
    let release: (slots: ScheduleSlot[]) => void = () => undefined
    vi.mocked(teacherScheduleApi.getMyScheduleWeek)
      .mockResolvedValueOnce(everyDay("Mathématiques"))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    renderPage()
    expect(await screen.findByText("Mathématiques")).toBeInTheDocument()

    fireEvent.click(otherDay())

    await waitFor(() => expect(screen.getByTestId("teacher-schedule-list")).toHaveAttribute("aria-busy", "true"))
    expect(screen.getByText("Mathématiques")).toBeInTheDocument()
    expect(screen.queryByText("Pas de cours ce jour")).not.toBeInTheDocument()

    release(everyDay("Physique"))
    expect(await screen.findByText("Physique")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId("teacher-schedule-list")).toHaveAttribute("aria-busy", "false"))
  })

  it("garde : démarrer un cours de l'ancien jour est refusé tant que le nouveau n'est pas chargé", async () => {
    vi.mocked(teacherScheduleApi.getMyScheduleWeek)
      .mockResolvedValueOnce(everyDay("Mathématiques"))
      .mockImplementationOnce(() => new Promise(() => undefined))
    renderPage()
    expect(await screen.findByText("Mathématiques")).toBeInTheDocument()

    fireEvent.click(otherDay())
    await waitFor(() => expect(screen.getByTestId("teacher-schedule-list")).toHaveAttribute("aria-busy", "true"))
    fireEvent.click(screen.getByRole("button", { name: "Démarrer Mathématiques" }))

    expect(screen.queryByText("Pointage ouvert")).not.toBeInTheDocument()
  })

  it("hors changement de jour, le démarrage du cours fonctionne", async () => {
    vi.mocked(teacherScheduleApi.getMyScheduleWeek).mockResolvedValue(everyDay("Mathématiques"))
    renderPage()
    fireEvent.click(await screen.findByRole("button", { name: "Démarrer Mathématiques" }))
    expect(await screen.findByText("Pointage ouvert")).toBeInTheDocument()
  })
})
