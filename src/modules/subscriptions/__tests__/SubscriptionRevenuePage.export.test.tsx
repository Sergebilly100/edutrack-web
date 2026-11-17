import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  exportSubscriptionsRevenue: vi.fn(),
  launch: vi.fn(),
}))

vi.mock("@/modules/subscriptions/subscriptions.api", () => ({
  exportSubscriptionsRevenue: mocks.exportSubscriptionsRevenue,
  getCommissionOverdueAlerts: vi.fn().mockResolvedValue([]),
  getSubscriptionsRevenueHistory: vi.fn().mockResolvedValue([]),
  getSubscriptionsRevenueDetails: vi.fn().mockResolvedValue([]),
  getSubscriptionsRevenuePayments: vi.fn().mockResolvedValue([]),
  getSubscriptionsRevenueSummary: vi.fn().mockResolvedValue(null),
}))
vi.mock("@/shared/hooks/usePdfExportJob", () => ({
  usePdfExportJob: () => ({ launch: mocks.launch, isRunning: false }),
}))
vi.mock("@/shared/hooks/useSchoolYearMonths", () => ({
  useSchoolYearMonths: () => ({ monthsInYear: ["2026-09", "2026-10", "2026-11"], isLoading: false }),
}))
vi.mock("@/shared/hooks/useTourGuide", () => ({ useTourGuide: () => ({ isOpen: false, start: vi.fn(), close: vi.fn(), complete: vi.fn() }) }))
vi.mock("@/shared/components/TourGuide", () => ({ TourGuide: () => null }))
vi.mock("@/shared/hooks/useStudentLabel", () => ({ useStudentLabels: () => ({}) }))
vi.mock("@/shared/components", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/shared/components")
  return { ...actual, OfflineGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }
})

import SubscriptionRevenuePage from "../SubscriptionRevenuePage"

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><SubscriptionRevenuePage /></MemoryRouter>
    </QueryClientProvider>
  )

describe("SubscriptionRevenuePage : export du bilan des reversements", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.launch.mockImplementation(async (start: () => Promise<unknown>) => { await start() })
    mocks.exportSubscriptionsRevenue.mockResolvedValue({ jobId: "1" })
  })

  it("propose le visa du chef de l'établissement, décoché par défaut, et le transmet quand il est coché", async () => {
    renderPage()
    fireEvent.click(await screen.findByRole("button", { name: "Exporter bilan" }))
    const option = await screen.findByRole("checkbox", { name: "Ajouter le visa du chef de l’établissement" })
    expect(option).not.toBeChecked()

    fireEvent.click(screen.getByRole("button", { name: "Exporter" }))
    await waitFor(() => expect(mocks.exportSubscriptionsRevenue).toHaveBeenLastCalledWith(expect.objectContaining({ includeChiefBox: false })))

    fireEvent.click(await screen.findByRole("button", { name: "Exporter bilan" }))
    fireEvent.click(await screen.findByRole("checkbox", { name: "Ajouter le visa du chef de l’établissement" }))
    fireEvent.click(screen.getByRole("button", { name: "Exporter" }))
    await waitFor(() => expect(mocks.exportSubscriptionsRevenue).toHaveBeenLastCalledWith(expect.objectContaining({ includeChiefBox: true })))
  })
})
