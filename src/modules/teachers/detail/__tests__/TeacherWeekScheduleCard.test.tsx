import { render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { fetchWeeklySchedule, getTeacherMonthlyAttendance } from "@/modules/teachers/teachers.api"

import { TeacherWeekScheduleCard } from "../TeacherWeekScheduleCard"

vi.mock("@/modules/teachers/teachers.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/modules/teachers/teachers.api")>(),
  fetchWeeklySchedule: vi.fn(),
  getTeacherMonthlyAttendance: vi.fn(),
}))

const slot = (id: string, dayOfWeek: number, subject: string, start: string, sortOrder: number, teacherId = "t1") => ({
  id,
  dayOfWeek,
  subject,
  teacher: { id: teacherId },
  class: { name: "6ème A" },
  room: { name: "Salle 1" },
  timeSlot: { startTime: start, endTime: "09:30", sortOrder },
})

const renderCard = (canViewAttendance = false) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><TeacherWeekScheduleCard teacherId="t1" canViewAttendance={canViewAttendance} /></MemoryRouter>
    </QueryClientProvider>
  )
}

describe("TeacherWeekScheduleCard", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ["Date"] })
    // Mardi 10 novembre 2026, midi (heure locale) : le lundi est passé, l'après-midi du mardi est à venir.
    vi.setSystemTime(new Date(2026, 10, 10, 12, 0, 0))
  })
  afterEach(() => vi.useRealTimers())

  it("affiche la matière dans le titre, sans pastille par créneau, avec une seule matière", async () => {
    vi.mocked(fetchWeeklySchedule).mockResolvedValue({ schedules: [slot("a", 1, "Français", "08:30", 1), slot("b", 4, "Français", "08:30", 1)] } as never)
    renderCard()
    expect(await screen.findByText("· Français")).toBeInTheDocument()
    expect(screen.queryAllByText("Français")).toHaveLength(0)
  })

  it("affiche une pastille de matière sur chaque créneau et la légende avec plusieurs matières", async () => {
    vi.mocked(fetchWeeklySchedule).mockResolvedValue({ schedules: [slot("a", 1, "Anglais", "07:30", 1), slot("b", 2, "Français", "10:45", 2)] } as never)
    renderCard()
    const monday = await screen.findByRole("region", { name: "Lundi" })
    expect(within(monday).getByText("Anglais")).toBeInTheDocument()
    expect(screen.getAllByText("Français").length).toBe(2)
  })

  it("surligne le jour courant, ignore les autres professeurs et trie par heure", async () => {
    vi.mocked(fetchWeeklySchedule).mockResolvedValue({
      schedules: [slot("late", 2, "Français", "14:00", 5), slot("early", 2, "Français", "08:30", 1), slot("other", 2, "Maths", "10:00", 3, "t2")],
    } as never)
    renderCard()
    const tuesday = await screen.findByRole("region", { name: "Mardi" })
    expect(within(tuesday).getByText("Aujourd'hui")).toBeInTheDocument()
    const times = within(tuesday).getAllByText(/–/).map((node) => node.textContent)
    expect(times).toEqual(["08:30 – 09:30", "14:00 – 09:30"])
  })

  describe("états des cours (présent, à valider, absent, à venir)", () => {
    const attendanceRow = (scheduleId: string, date: string, start: string, end: string, attendanceStatus: string, validationStatus: string | null = "not_required", lateMinutes: number | null = null) => ({
      scheduleId, date, startTime: start, endTime: end, attendanceStatus, validationStatus, lateMinutes,
    })

    it("colore chaque carte et affiche la mention de son état", async () => {
      vi.mocked(fetchWeeklySchedule).mockResolvedValue({
        schedules: [slot("a", 1, "Français", "08:00", 1), slot("b", 1, "Français", "10:00", 2), slot("c", 2, "Français", "08:00", 1), slot("d", 2, "Français", "14:00", 5)],
      } as never)
      vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({
        rows: [
          attendanceRow("a", "2026-11-09", "08:00", "09:00", "present", "not_required", null),
          attendanceRow("b", "2026-11-09", "10:00", "11:00", "late", "pending", 12),
          attendanceRow("c", "2026-11-10", "08:00", "09:00", "absent"),
          attendanceRow("d", "2026-11-10", "14:00", "15:00", "not_marked"),
        ],
      } as never)
      renderCard(true)
      const monday = await screen.findByRole("region", { name: "Lundi" })
      const tuesday = screen.getByRole("region", { name: "Mardi" })
      // L'état d'un cours se lit à la couleur de sa carte (la légende donne le sens) : plus de pastille de texte par créneau.
      expect(await within(monday).findByText("08:00 – 09:30")).toBeInTheDocument()
      expect(within(monday).queryByText("Présent")).not.toBeInTheDocument()
      expect(within(monday).getByText("08:00 – 09:30").parentElement).toHaveClass("bg-green-50")
      expect(within(monday).getByText("10:00 – 09:30").parentElement).toHaveClass("bg-amber-50")
      expect(within(tuesday).getByText("08:00 – 09:30").parentElement).toHaveClass("bg-red-50")
      expect(within(tuesday).getByText("14:00 – 09:30").parentElement).toHaveClass("bg-muted/40")
    })

    it("indique le retard d'un professeur présent", async () => {
      vi.mocked(fetchWeeklySchedule).mockResolvedValue({ schedules: [slot("a", 1, "Français", "08:00", 1)] } as never)
      vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({
        rows: [attendanceRow("a", "2026-11-09", "08:00", "09:00", "late", "not_required", 10)],
      } as never)
      renderCard(true)
      expect(await screen.findByText(/Retard 10 min/)).toBeInTheDocument()
      expect(within(screen.getByRole("region", { name: "Lundi" })).getByText("08:00 – 09:30").parentElement).toHaveClass("bg-green-50")
    })

    it("n'affiche aucun état et ne charge pas les pointages sans permission", async () => {
      vi.mocked(fetchWeeklySchedule).mockResolvedValue({ schedules: [slot("a", 1, "Français", "08:00", 1)] } as never)
      renderCard(false)
      await screen.findByRole("region", { name: "Lundi" })
      expect(getTeacherMonthlyAttendance).not.toHaveBeenCalled()
      expect(screen.queryByText("Présent")).not.toBeInTheDocument()
      expect(screen.queryByRole("list", { name: "Légende des états de cours" })).not.toBeInTheDocument()
    })
  })

  it("affiche un message quand la semaine est vide", async () => {
    vi.mocked(fetchWeeklySchedule).mockResolvedValue({ schedules: [] } as never)
    renderCard()
    expect(await screen.findByText(/Aucun créneau cette semaine/)).toBeInTheDocument()
  })

  it("propose de réessayer en cas d'erreur", async () => {
    vi.mocked(fetchWeeklySchedule).mockRejectedValue(new Error("boom"))
    renderCard()
    expect(await screen.findByRole("button", { name: /Réessayer/ })).toBeInTheDocument()
  })
})
