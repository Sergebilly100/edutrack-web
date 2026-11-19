import { fireEvent, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { getTeacherMonthlyAttendance } from "@/modules/teachers/teachers.api"

import { TeacherAttendanceTab } from "../TeacherAttendanceTab"
import { countAbsencesToWatch, formatShortDate, sortAttendanceRows } from "../teacher-detail.helpers"

vi.mock("@/modules/teachers/teachers.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/modules/teachers/teachers.api")>(),
  getTeacherMonthlyAttendance: vi.fn(),
}))
vi.mock("@/shared/hooks/useStudentLabel", () => ({ useStudentLabels: () => ({ pluralLower: "élèves" }) }))

const row = (day: number, status: string, over: Record<string, unknown> = {}) => ({
  date: `2026-11-${String(day).padStart(2, "0")}`, startTime: "08:00:00", endTime: "09:00:00", slotLabel: "S",
  subject: "Français", className: "6ème A", attendanceStatus: status, validationStatus: null,
  checkedInAt: null, checkedOutAt: null, lateMinutes: null, roomMismatch: false, rollcallDone: false,
  rollcallMissing: false, hoursPlanned: 1, hoursDone: 0, ...over,
})

const renderTab = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><TeacherAttendanceTab teacherId="t1" canViewAttendance /></QueryClientProvider>)
}

describe("helpers de présences", () => {
  it("formate la date, trie du plus récent au plus ancien et exclut le futur", () => {
    expect(formatShortDate("2026-11-10")).toBe("Mar. 10 nov.")
    const sorted = sortAttendanceRows([row(3, "absent"), row(9, "absent"), row(20, "not_marked")], "2026-11-10")
    expect(sorted.map((r) => r.date)).toEqual(["2026-11-09", "2026-11-03"])
  })

  it("compte les absences à regarder (créneaux terminés absents ou non marqués)", () => {
    const rows = [row(3, "absent"), row(4, "not_marked"), row(5, "present"), row(30, "not_marked")]
    expect(countAbsencesToWatch(rows, new Date("2026-11-10T12:00:00"))).toBe(2)
    expect(countAbsencesToWatch([row(5, "present")], new Date("2026-11-10T12:00:00"))).toBe(0)
  })
})

describe("TeacherAttendanceTab", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    vi.setSystemTime(new Date("2026-11-10T12:00:00Z"))
  })

  it("affiche les cartes, les compteurs de filtres, « — » pour les valeurs absentes et la pagination", async () => {
    const rows = [
      ...Array.from({ length: 13 }, (_, i) => row((i % 10) + 1, "absent")),
      row(9, "late", { lateMinutes: 7, checkedInAt: "2026-11-09 08:07:00+00", roomMismatch: true, rollcallMissing: true }),
    ]
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({ month: "2026-11", summary: { hoursPlanned: 14, hoursDone: 0 }, rows } as never)
    renderTab()
    expect(await screen.findByText("Heures prévues")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Tous (14)" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Absent (13)" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Non marqué (0)" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retard (1)" })).toBeInTheDocument()
    expect(screen.getByText(/1 – 12 sur 14 créneaux/)).toBeInTheDocument()
    expect(screen.getAllByText("—").length).toBeGreaterThan(0)
    expect(screen.getAllByRole("columnheader")[0]).toHaveAttribute("scope", "col")

    fireEvent.click(screen.getByRole("button", { name: /Suivant/ }))
    expect(screen.getByText(/13 – 14 sur 14 créneaux/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Retard (1)" }))
    expect(screen.getByText(/1 – 1 sur 1 créneaux/)).toBeInTheDocument()
    const table = screen.getByRole("table")
    expect(within(table).getByText("Incorrecte")).toBeInTheDocument()
    expect(within(table).getByText("Manquant")).toBeInTheDocument()
  })

  it("masque le filtre Retard quand il n'y en a pas", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({ month: "2026-11", summary: { hoursPlanned: 1, hoursDone: 0 }, rows: [row(3, "absent")] } as never)
    renderTab()
    await screen.findByRole("button", { name: "Tous (1)" })
    expect(screen.queryByRole("button", { name: /Retard/ })).not.toBeInTheDocument()
  })

  it("affiche un état vide quand le mois n'a aucun créneau", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({ month: "2026-11", summary: { hoursPlanned: 0, hoursDone: 0 }, rows: [] } as never)
    renderTab()
    expect(await screen.findByText("Aucun créneau sur ce mois")).toBeInTheDocument()
  })

  it("recharge cartes et tableau quand le mois change", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({ month: "2026-11", summary: { hoursPlanned: 1, hoursDone: 0 }, rows: [row(3, "absent")] } as never)
    renderTab()
    await screen.findByText("Heures prévues")
    expect(getTeacherMonthlyAttendance).toHaveBeenCalledWith("t1", "2026-11")
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Mois analysé" }), { key: "Enter" })
    const options = await screen.findAllByRole("option")
    fireEvent.click(options[1])
    await screen.findByText("Heures prévues")
    expect(vi.mocked(getTeacherMonthlyAttendance).mock.calls.some(([, month]) => month === "2026-10")).toBe(true)
  })

  it("filtre le tableau par date dans le mois et recalcule les compteurs", async () => {
    const rows = [row(3, "absent"), row(3, "present", { startTime: "10:00:00" }), row(5, "absent")]
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({ month: "2026-11", summary: { hoursPlanned: 3, hoursDone: 1 }, rows } as never)
    renderTab()
    await screen.findByRole("button", { name: "Tous (3)" })

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Filtrer par date" }), { key: "Enter" })
    const options = await screen.findAllByRole("option")
    expect(options.map((option) => option.textContent)).toEqual(["Toutes les dates", formatShortDate("2026-11-05"), formatShortDate("2026-11-03")])
    fireEvent.click(options[2])

    expect(await screen.findByRole("button", { name: "Tous (2)" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Absent (1)" })).toBeInTheDocument()
    expect(screen.getByText(/1 – 2 sur 2 créneaux/)).toBeInTheDocument()
  })

  it("propose de réessayer en cas d'erreur", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockRejectedValue(new Error("x"))
    renderTab()
    expect(await screen.findByRole("button", { name: /Réessayer/ })).toBeInTheDocument()
  })
})
