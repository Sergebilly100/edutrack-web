import { render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({ summary: vi.fn() }))

vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }))
vi.mock("@/shared/hooks/usePendingValidationCount", () => ({ usePendingValidationCount: () => ({ data: { total: 2 } }) }))
vi.mock("@/modules/salaries/salaries.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/salaries/salaries.api")>()),
  getSalarySummary: (month: string) => api.summary(month),
  getSalaryUnpaidAlerts: vi.fn(async () => ({ count: 0, months: [], totalRemainingFcfa: 0 })),
  getSalariesStats: vi.fn(async () => ({
    totalToPay: 0, totalPayroll: 0, totalPaid: 0,
    economy: { plannedHours: 0, completedHours: 0, savedAmount: 0 },
    teacherAttendance: { globalRate: 0, partTime: { rate: 0, present: 0, expected: 0 }, fullTime: { rate: 0, present: 0, expected: 0 } },
  })),
}))

import SalariesPage from "../SalariesPage"

const teacher = (id: string, teacherType: "vacataire" | "permanent") => ({
  teacherId: id, teacherName: `Prof ${id}`, teacherType, hoursPlanned: 10, hoursDone: 8, hourlyRate: 3500,
  totalFcfa: 28000, amountAlreadyPaid: 0, status: "pending", salaryRecordId: `rec-${id}`, isPartiallyPaid: false,
  paidAt: null, needsRecalculation: false,
})
const renderPage = (items: ReturnType<typeof teacher>[], roster?: { vacataire: number; permanent: number }) => {
  api.summary.mockResolvedValue({ month: "2026-12", items, roster })
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><SalariesPage /></MemoryRouter></QueryClientProvider>)
}
const text = () => screen.getByTestId("salaries-page").textContent ?? ""

describe("SalariesPage : interface adaptée aux professeurs présents", () => {
  beforeEach(() => vi.clearAllMocks())

  it("aucun professeur : ni économie, ni présence, ni tableau vacataire", async () => {
    renderPage([])
    expect(await screen.findByTestId("salaries-no-teacher")).toBeInTheDocument()
    expect(await screen.findByText("Total à payer ce mois")).toBeInTheDocument()
    expect(screen.queryByText("Taux de présence profs")).not.toBeInTheDocument()
    expect(screen.queryByTestId("salaries-vacataire-section")).not.toBeInTheDocument()
    expect(text()).not.toMatch(/vacataire|permanent|Économie/i)
  })

  it("aucun vacataire : rien ne parle des vacataires ni de l’économie", async () => {
    renderPage([teacher("p1", "permanent")])
    expect(await screen.findByTestId("salaries-fixed-table")).toBeInTheDocument()
    expect(await screen.findByText("Taux de présence profs")).toBeInTheDocument()
    expect(text()).not.toMatch(/vacataire|Économie/i)
  })

  it("aucun permanent : rien ne parle des permanents", async () => {
    renderPage([teacher("v1", "vacataire")])
    expect(await screen.findByTestId("salaries-vacataire-table")).toBeInTheDocument()
    expect(await screen.findByText(/Économie du mois/)).toBeInTheDocument()
    expect(text()).not.toMatch(/permanent|salaire fixe/i)
  })

  it("vacataires dans l’effectif sans activité ce mois : leur écran reste là", async () => {
    renderPage([], { vacataire: 2, permanent: 0 })
    expect(await screen.findByTestId("salaries-vacataire-section")).toBeInTheDocument()
    expect(await screen.findByText(/Économie du mois/)).toBeInTheDocument()
    expect(screen.queryByTestId("salaries-no-teacher")).not.toBeInTheDocument()
    expect(text()).not.toMatch(/permanent|salaire fixe/i)
  })

  it("effectif des deux types, activité d’un seul : les deux restent accessibles", async () => {
    renderPage([teacher("p1", "permanent")], { vacataire: 1, permanent: 1 })
    expect(await screen.findAllByRole("tab")).toHaveLength(2)
  })

  it("vacataire parti depuis mais payé ce mois : sa fiche reste visible", async () => {
    renderPage([teacher("v1", "vacataire")], { vacataire: 0, permanent: 3 })
    expect(await screen.findAllByRole("tab")).toHaveLength(2)
  })

  it("résumé en échec : message et nouvelle tentative, sans tableau supposé", async () => {
    api.summary.mockRejectedValue(new Error("network"))
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><SalariesPage /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText("Impossible de charger les salaires de ce mois.")).toBeInTheDocument()
    expect(screen.queryByTestId("salaries-vacataire-section")).not.toBeInTheDocument()
  })
})
