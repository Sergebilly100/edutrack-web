import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import ParentAbsenceHistoryPage from "../ParentAbsenceHistoryPage"

const { listStudentsMock, getAbsencesMock } = vi.hoisted(() => ({
  listStudentsMock: vi.fn(),
  getAbsencesMock: vi.fn(),
}))

vi.mock("@/modules/parent-portal/parent.api", () => ({
  listParentStudents: listStudentsMock,
  getParentAbsences: getAbsencesMock,
}))
vi.mock("@/modules/parent-portal/useParentSchoolYearMonths", () => ({
  useParentSchoolYearMonths: () => ({ months: [] }),
}))
vi.mock("@/shared/pwa/InstallPwaCard", () => ({ InstallPwaCard: () => null }))

const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter><ParentAbsenceHistoryPage /></MemoryRouter>
    </QueryClientProvider>
  )
}

// Audit F-T11-01 : une erreur ne doit jamais s'afficher comme « Aucune absence ce mois. Bravo ! ».
describe("ParentAbsenceHistoryPage - erreurs de chargement", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    listStudentsMock.mockResolvedValue([
      { id: "student-1", first_name: "Yao", last_name: "Kouassi", class_name: "6e A" },
    ])
  })

  it("absences en erreur : message d'erreur et « Réessayer », jamais « aucune absence »", async () => {
    getAbsencesMock.mockRejectedValueOnce(new Error("Network Error"))
    renderPage()

    expect(await screen.findByText("Absences indisponibles")).toBeInTheDocument()
    expect(screen.queryByText(/Aucune absence ce mois/)).not.toBeInTheDocument()

    getAbsencesMock.mockResolvedValueOnce([])
    fireEvent.click(screen.getByRole("button", { name: /Réessayer/ }))
    expect(await screen.findByText(/Aucune absence ce mois/)).toBeInTheDocument()
  })

  it("liste des enfants en erreur : message d'erreur", async () => {
    listStudentsMock.mockRejectedValueOnce(new Error("Network Error"))
    renderPage()

    expect(await screen.findByText("Absences indisponibles")).toBeInTheDocument()
    expect(screen.queryByText(/Aucune absence ce mois/)).not.toBeInTheDocument()
  })

  it("absences chargées et vides : « aucune absence »", async () => {
    getAbsencesMock.mockResolvedValue([])
    renderPage()

    expect(await screen.findByText(/Aucune absence ce mois/)).toBeInTheDocument()
  })
})

describe("ParentAbsenceHistoryPage - absences justifiées et non justifiées", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    listStudentsMock.mockResolvedValue([
      { id: "student-1", first_name: "Yao", last_name: "Kouassi", class_name: "6e A" },
    ])
  })

  it("affiche les deux sortes d'absences, distinguées, avec le motif de la justification", async () => {
    getAbsencesMock.mockResolvedValue([
      { date: "2026-11-12", time_label: "08:00-09:00", subject: "Mathématiques", teacher_name: "KONE Ali", room_name: "A1", status: "excused", excuse_reason: "Certificat médical" },
      { date: "2026-11-10", time_label: "10:00-11:00", subject: "Français", teacher_name: "BAMBA Ines", room_name: "A2", status: "absent", excuse_reason: null },
    ])
    renderPage()

    expect(await screen.findByText(/absence\(s\) en .* dont 1 justifiée\(s\)/)).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()
    expect(screen.getByText("Justifiée")).toBeInTheDocument()
    expect(screen.getByText("Non justifiée")).toBeInTheDocument()
    expect(screen.getByText("Motif : Certificat médical")).toBeInTheDocument()
  })
})
