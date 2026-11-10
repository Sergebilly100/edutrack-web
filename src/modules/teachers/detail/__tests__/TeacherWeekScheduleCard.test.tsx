import { render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { fetchWeeklySchedule } from "@/modules/teachers/teachers.api"

import { TeacherWeekScheduleCard } from "../TeacherWeekScheduleCard"

vi.mock("@/modules/teachers/teachers.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/modules/teachers/teachers.api")>(),
  fetchWeeklySchedule: vi.fn(),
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

const renderCard = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><TeacherWeekScheduleCard teacherId="t1" /></MemoryRouter>
    </QueryClientProvider>
  )
}

describe("TeacherWeekScheduleCard", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-11-10T09:00:00Z"))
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
