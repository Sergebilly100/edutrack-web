import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  getCashJournal: vi.fn(), exportCashJournalExcel: vi.fn(), exportCashJournalPdf: vi.fn(), requestPaymentReceipt: vi.fn(), listClasses: vi.fn(),
}))
vi.mock("../finance.api", () => ({
  getCashJournal: mocks.getCashJournal, exportCashJournalExcel: mocks.exportCashJournalExcel, exportCashJournalPdf: mocks.exportCashJournalPdf, requestPaymentReceipt: mocks.requestPaymentReceipt,
}))
vi.mock("@/modules/academic/academic.api", () => ({ listClasses: mocks.listClasses }))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (key: string) => key === "payments.view" }) }))
vi.mock("@/shared/hooks/useStudentLabel", () => ({ useStudentLabels: () => ({ singular: "Élève", plural: "Élèves", singularLower: "élève", pluralLower: "élèves" }) }))
vi.mock("@/shared/hooks/useCanExportData", () => ({ useCanExportData: () => true }))
vi.mock("@/shared/hooks/usePdfExportJob", () => ({ usePdfExportJob: () => ({ launch: async (run: () => Promise<unknown>) => { await run() }, isRunning: false }) }))

import { CashJournalPanel } from "../components/CashJournalPanel"

const entry = (id: string, studentName: string) => ({
  id, studentId: `s-${id}`, schoolYearId: "y", method: "cash", source: "cashier_manual", confirmedByUserId: null, providerReference: null, schoolReceiptReference: null,
  cancelledAt: null, cancellationReason: null, createdAt: "2026-11-05T10:00:00Z", studentMatricule: "DEMO-1", classId: "c", className: "6ème A", cancelledBy: null,
  amount: 100000, status: "confirmed", paymentDate: "2026-11-05", receiptNumber: `REC-000000000${id}`, studentName,
})
const journal = (entries: unknown[], page = 1) => ({
  entries, totals: { cash: 100000, mobile_money: 0, bank_transfer: 0, grandTotal: 100000 }, counts: { confirmed: entries.length, cancelled: 0 }, count: entries.length,
  pagination: { page, limit: 20, total: 40, totalPages: 2 },
})

const renderPanel = () => render(
  <MemoryRouter initialEntries={["/finance/journal"]}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CashJournalPanel schoolYearId="year" /></QueryClientProvider>
  </MemoryRouter>,
)

describe("CashJournalPanel – changement de période ou de page", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    mocks.listClasses.mockResolvedValue({ classes: [{ id: "c", name: "6ème A" }] })
  })

  it("période : garde le journal affiché (atténué, sans squelette) puis affiche le nouveau", async () => {
    let release: (value: ReturnType<typeof journal>) => void = () => undefined
    mocks.getCashJournal
      .mockResolvedValueOnce(journal([entry("1", "Mohamed Koffi")]))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    renderPanel()
    expect((await screen.findAllByText("Mohamed Koffi")).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole("button", { name: "Aujourd'hui" }))

    await waitFor(() => expect(document.querySelector('[data-tour="finance-journal-list"]')).toHaveAttribute("aria-busy", "true"))
    expect(screen.getAllByText("Mohamed Koffi").length).toBeGreaterThan(0)
    expect(screen.queryByLabelText("Chargement du journal")).not.toBeInTheDocument()
    expect(screen.queryByText("Aucun paiement sur cette période")).not.toBeInTheDocument()

    release(journal([entry("2", "Serge Kouamé")]))
    expect((await screen.findAllByText("Serge Kouamé")).length).toBeGreaterThan(0)
    await waitFor(() => expect(document.querySelector('[data-tour="finance-journal-list"]')).toHaveAttribute("aria-busy", "false"))
  })

  it("page suivante : la page demandée n'est pas ramenée en arrière par les données de la page précédente", async () => {
    mocks.getCashJournal
      .mockResolvedValueOnce(journal([entry("1", "Mohamed Koffi")], 1))
      .mockResolvedValueOnce(journal([entry("2", "Serge Kouamé")], 2))
    renderPanel()
    expect((await screen.findAllByText("Mohamed Koffi")).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole("button", { name: /Suivant/ }))

    expect((await screen.findAllByText("Serge Kouamé")).length).toBeGreaterThan(0)
    expect(mocks.getCashJournal).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
    expect(mocks.getCashJournal).toHaveBeenCalledTimes(2)
  })

  it("garde : ni reçu ni export ne partent sur des lignes de l'ancienne période", async () => {
    mocks.getCashJournal
      .mockResolvedValueOnce(journal([entry("1", "Mohamed Koffi")]))
      .mockImplementationOnce(() => new Promise(() => undefined))
    renderPanel()
    expect((await screen.findAllByText("Mohamed Koffi")).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole("button", { name: "Aujourd'hui" }))
    await waitFor(() => expect(document.querySelector('[data-tour="finance-journal-list"]')).toHaveAttribute("aria-busy", "true"))

    fireEvent.click(screen.getAllByRole("button", { name: /Télécharger le reçu/ })[0]!)
    expect(mocks.requestPaymentReceipt).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: /Exporter/ })).toBeDisabled()
  })
})
