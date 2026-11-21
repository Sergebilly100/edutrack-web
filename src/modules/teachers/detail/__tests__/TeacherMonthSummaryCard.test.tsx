import { render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { getTeacherMonthlyAttendance, getTeacherSalaryDetails } from "@/modules/teachers/teachers.api"

import { TeacherMonthSummaryCard } from "../TeacherMonthSummaryCard"

vi.mock("@/modules/teachers/teachers.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/modules/teachers/teachers.api")>(),
  getTeacherMonthlyAttendance: vi.fn(),
  getTeacherSalaryDetails: vi.fn(),
}))

const row = (over: Record<string, unknown>) => ({
  date: "2026-11-02", startTime: "08:00", endTime: "09:00", attendanceStatus: "absent",
  validationStatus: null, hoursPlanned: 1, hoursDone: 0, ...over,
})

const renderCard = (props: { canViewAttendance: boolean; canViewSalary: boolean; teacherType?: "vacataire" | "permanent" }) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><TeacherMonthSummaryCard teacherId="t1" teacherType="vacataire" {...props} /></QueryClientProvider>)
}

describe("TeacherMonthSummaryCard", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date("2026-11-10T12:00:00"))
    vi.mocked(getTeacherSalaryDetails).mockResolvedValue({ summary: { status: "pending", isPartiallyPaid: false } } as never)
  })

  it("affiche la répartition, le statut salaire, et aucun taux de présence", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({
      month: "2026-11", summary: { hoursPlanned: 2, hoursDone: 0 },
      rows: [row({}), row({ date: "2026-11-20", attendanceStatus: "not_marked" })],
    } as never)
    renderCard({ canViewAttendance: true, canViewSalary: true })
    expect(await screen.findByText("Faites (hors heures à valider)")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "0h faites, 1h d'absence, 1h restantes sur 2h" })).toBeInTheDocument()
    expect(await screen.findByText("En attente")).toBeInTheDocument()
    expect(screen.queryByText(/Taux de présence/)).not.toBeInTheDocument()
    expect(screen.queryByText("À valider / en cours")).not.toBeInTheDocument()
  })

  it("masque la barre quand faites + absence + restantes dépassent les heures prévues", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({
      month: "2026-11", summary: { hoursPlanned: 1, hoursDone: 1 }, rows: [row({})],
    } as never)
    renderCard({ canViewAttendance: true, canViewSalary: false })
    expect(await screen.findByText("Absence")).toBeInTheDocument()
    expect(screen.queryByRole("img")).not.toBeInTheDocument()
    expect(screen.queryByText("Statut salaire")).not.toBeInTheDocument()
  })

  it("affiche la ligne « À valider / en cours » quand un écart existe", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({
      month: "2026-11", summary: { hoursPlanned: 2, hoursDone: 0 },
      rows: [row({ attendanceStatus: "present", validationStatus: "pending" }), row({})],
    } as never)
    renderCard({ canViewAttendance: true, canViewSalary: false })
    expect(await screen.findByText("À valider / en cours")).toBeInTheDocument()
  })

  it("propose de réessayer si le chargement échoue", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockRejectedValue(new Error("x"))
    renderCard({ canViewAttendance: true, canViewSalary: false })
    expect(await screen.findByRole("button", { name: /Réessayer/ })).toBeInTheDocument()
  })

  it("permanent : explique que le salaire fixe ne change pas (assiduité, heure réelle)", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({
      month: "2026-11", summary: { hoursPlanned: 2, hoursDone: 0 }, rows: [row({}), row({ date: "2026-11-20", attendanceStatus: "not_marked" })],
    } as never)
    renderCard({ canViewAttendance: true, canViewSalary: true, teacherType: "permanent" })
    expect(await screen.findByTestId("teacher-hours-impact")).toHaveTextContent(/salaire fixe.*assiduité/i)
    expect(await screen.findByText("Statut du salaire fixe")).toBeInTheDocument()
  })

  it("vacataire : seules les heures faites et validées entrent dans le salaire", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({
      month: "2026-11", summary: { hoursPlanned: 2, hoursDone: 0 }, rows: [row({}), row({ date: "2026-11-20", attendanceStatus: "not_marked" })],
    } as never)
    renderCard({ canViewAttendance: true, canViewSalary: false })
    expect(await screen.findByTestId("teacher-hours-impact")).toHaveTextContent(/payé à l'heure/i)
  })
})
