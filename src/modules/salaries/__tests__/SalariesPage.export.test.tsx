import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const permissions = vi.hoisted(() => new Set(["salary.view", "salary.export"]))
const queueBulk = vi.hoisted(() => vi.fn())

vi.mock("@/modules/salaries/components/SalariesStatsCards", () => ({ SalariesStatsCards: () => null }))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (key: string) => permissions.has(key) }) }))
vi.mock("@/modules/salaries/salaries.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/salaries/salaries.api")>()),
  getSalarySummary: vi.fn(async () => ({
    month: "2026-11",
    items: [{ teacherId: "v1", teacherName: "Prof v1", teacherType: "vacataire", hoursPlanned: 10, hoursDone: 8, hourlyRate: 3500, totalFcfa: 28000, amountAlreadyPaid: 0, status: "pending", salaryRecordId: "rec-v1", isPartiallyPaid: false, paidAt: null, needsRecalculation: false }],
  })),
  getSalaryUnpaidAlerts: vi.fn(async () => ({ months: [], totalRemainingFcfa: 0 })),
  getSalariesStats: vi.fn(async () => ({})),
  queueBulkSalaryExport: queueBulk,
}))

import SalariesPage from "../SalariesPage"

const renderPage = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><SalariesPage /></MemoryRouter></QueryClientProvider>)

describe("SalariesPage : export du bilan PDF", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queueBulk.mockResolvedValue({ jobId: "1" })
  })

  it("propose le visa du chef de l'établissement, décoché par défaut, et le transmet quand il est coché", async () => {
    renderPage()
    fireEvent.click(await screen.findByRole("button", { name: "Export bilan PDF" }))
    const option = await screen.findByRole("checkbox", { name: "Ajouter le visa du chef de l’établissement" })
    expect(option).not.toBeChecked()

    fireEvent.click(screen.getByRole("button", { name: "Générer" }))
    await waitFor(() => expect(queueBulk).toHaveBeenLastCalledWith(expect.objectContaining({ includeChiefBox: false })))

    fireEvent.click(screen.getByRole("button", { name: "Export bilan PDF" }))
    fireEvent.click(await screen.findByRole("checkbox", { name: "Ajouter le visa du chef de l’établissement" }))
    fireEvent.click(screen.getByRole("button", { name: "Générer" }))
    await waitFor(() => expect(queueBulk).toHaveBeenLastCalledWith(expect.objectContaining({ includeChiefBox: true })))
  })
})
