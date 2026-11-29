import { render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

vi.mock("../salaries.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../salaries.api")>()),
  getSalariesStats: vi.fn(async () => ({
    totalToPay: 540000,
    totalPayroll: 540000,
    totalPaid: 0,
    economy: { plannedHours: 0, completedHours: 0, savedAmount: 0 },
    teacherAttendance: {
      globalRate: 4,
      partTime: { rate: 0, present: 0, expected: 0 },
      fullTime: { rate: 4, present: 7, expected: 180 },
    },
  })),
}))

import { SalariesStatsCards } from "../components/SalariesStatsCards"

const renderCards = (props: { hasVacataire?: boolean; hasPermanent?: boolean }) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SalariesStatsCards month="2026-11" {...props} />
    </QueryClientProvider>
  )

describe("SalariesStatsCards – types de professeurs présents", () => {
  it("sans vacataire : pas de carte Économie, présence limitée aux permanents", async () => {
    renderCards({ hasVacataire: false, hasPermanent: true })
    expect(await screen.findByText("Taux de présence profs")).toBeInTheDocument()
    expect(screen.queryByText(/Économie du mois/)).toBeNull()
    expect(screen.queryByText(/Vacataires :/)).toBeNull()
    expect(screen.getByText(/Permanents :/)).toBeInTheDocument()
  })

  it("sans permanent : carte Économie conservée, présence limitée aux vacataires", async () => {
    renderCards({ hasVacataire: true, hasPermanent: false })
    expect(await screen.findByText(/Économie du mois/)).toBeInTheDocument()
    expect(screen.getByText(/Vacataires :/)).toBeInTheDocument()
    expect(screen.queryByText(/Permanents :/)).toBeNull()
  })

  it("types inconnus : tout reste affiché", async () => {
    renderCards({})
    expect(await screen.findByText(/Économie du mois/)).toBeInTheDocument()
    expect(screen.getByText(/Vacataires :/)).toBeInTheDocument()
    expect(screen.getByText(/Permanents :/)).toBeInTheDocument()
  })
})
