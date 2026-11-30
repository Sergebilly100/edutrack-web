import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const getPendingValidationsMock = vi.fn()
const fetchMissingEndScansMock = vi.fn()
const fetchValidationHistoryMock = vi.fn()
const bulkWarnEndScansMock = vi.fn()

vi.mock("../validations.api", () => ({
  getPendingValidations: () => getPendingValidationsMock(),
  fetchMissingEndScans: () => fetchMissingEndScansMock(),
  approveValidation: vi.fn(), rejectValidation: vi.fn(), applyEndScanAction: vi.fn(), cancelEndScanSanction: vi.fn(),
  bulkWarnEndScans: (ids: unknown, month: unknown) => bulkWarnEndScansMock(ids, month),
  bulkValidate: vi.fn(async () => ({ approved: 0, rejected: 0, skipped: 0, results: [] })),
  invalidateSession: vi.fn(),
  fetchValidationHistory: (params: unknown) => fetchValidationHistoryMock(params),
  cancelValidationDecision: vi.fn(),
}))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }))
vi.mock("@/shared/utils/month", () => ({
  getCurrentMonth: () => "2026-05",
  getRecentMonthOptions: () => ["2026-05", "2026-04", "2026-03"],
  formatMonthLabel: (m: string) => m,
}))
vi.mock("@/shared/components", () => ({
  OfflineIndicator: () => null,
  EmptyState: ({ title }: { title: string }) => <div>{title}</div>,
  emptyStateIcons: { allGood: "check" },
  QueryErrorState: ({ message }: { message?: string }) => <div role="alert">{message}</div>,
}))

import ValidationsPage from "../ValidationsPage"

const teacher = (id: string, name: string) => ({
  teacherId: id, teacherName: name, missingEndScanCount: 1, warningCount: 0, sanctionCount: 0,
  sessions: [{ date: "2026-05-03", scheduleId: `sch-${id}`, attendanceId: `att-${id}`, subject: "Sciences", subjectDisplay: "Sciences", timeSlot: "10h-11h", roomName: "Salle C3", endScanAction: null, endScanActionReason: null, endScanActionAt: null, endScanActionCancelledAt: null }],
})

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
)

const openEndScanTab = () => {
  const tab = screen.getByRole("tab", { name: /scan de fin/i })
  fireEvent.mouseDown(tab)
  fireEvent.click(tab)
}

const chooseMonth = async () => {
  fireEvent.click(screen.getAllByRole("combobox", { name: "Mois des scans de fin" })[0]!)
  fireEvent.click(await screen.findByRole("option", { name: "2026-04" }))
}

describe("ValidationsPage – scan de fin : changement de mois", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getPendingValidationsMock.mockResolvedValue({ gps_suspicious: [], short_hours: [] })
    fetchValidationHistoryMock.mockResolvedValue({ items: [], total: 0 })
  })

  it("garde la liste du mois précédent (atténuée) pendant le chargement du nouveau mois", async () => {
    let release: (value: ReturnType<typeof teacher>[]) => void = () => undefined
    fetchMissingEndScansMock
      .mockResolvedValueOnce([teacher("t-1", "M. Diallo")])
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    render(<ValidationsPage />, { wrapper })
    openEndScanTab()
    await waitFor(() => expect(screen.getAllByText("M. Diallo").length).toBeGreaterThan(0))

    await chooseMonth()

    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getAllByText("M. Diallo").length).toBeGreaterThan(0)
    expect(screen.queryByText("Tout est à jour")).not.toBeInTheDocument()

    release([teacher("t-2", "Mme Bah")])
    await waitFor(() => expect(screen.getAllByText("Mme Bah").length).toBeGreaterThan(0))
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
  })

  it("garde : « Tolérer tous » ne s'ouvre pas sur la liste de l'ancien mois", async () => {
    fetchMissingEndScansMock
      .mockResolvedValueOnce([teacher("t-1", "M. Diallo")])
      .mockImplementationOnce(() => new Promise(() => undefined))
    render(<ValidationsPage />, { wrapper })
    openEndScanTab()
    await waitFor(() => expect(screen.getAllByText("M. Diallo").length).toBeGreaterThan(0))

    await chooseMonth()
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())

    const bulk = screen.getByRole("button", { name: /Tolérer tous avec un avertissement/ })
    expect(bulk).toBeDisabled()
    fireEvent.click(bulk)
    expect(screen.queryByText(/Vous êtes sur le point de tolérer/)).not.toBeInTheDocument()
    expect(bulkWarnEndScansMock).not.toHaveBeenCalled()
  })
})
