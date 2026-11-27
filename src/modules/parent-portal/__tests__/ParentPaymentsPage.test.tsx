import { render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const financeMocks = vi.hoisted(() => ({
  status: vi.fn(), payments: vi.fn(), options: vi.fn(), receipt: vi.fn(),
}))
vi.mock("@/modules/finance/finance.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/finance/finance.api")>()),
  getParentFinancialStatus: financeMocks.status,
  getParentAccountStatement: financeMocks.payments,
  getParentPaymentOptions: financeMocks.options,
  requestParentPaymentReceipt: financeMocks.receipt,
}))
vi.mock("../parent.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../parent.api")>()),
  listParentStudents: vi.fn().mockResolvedValue([{ id: "student-1", first_name: "Awa", last_name: "Koné", class_name: "6ème A" }]),
  fetchParentSchoolConfig: vi.fn().mockResolvedValue({ activeSchoolYear: "year-1" }),
}))
vi.mock("@/shared/hooks/usePdfExportJob", () => ({ usePdfExportJob: () => ({ launch: vi.fn(), isRunning: false }) }))

import ParentPaymentsPage from "../ParentPaymentsPage"
import { fetchParentSchoolConfig } from "../parent.api"

describe("ParentPaymentsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchParentSchoolConfig).mockResolvedValue({ activeSchoolYear: "year-1" })
    financeMocks.status.mockResolvedValue({ totalDue: 100000, confirmedPaid: 25000, remainingDue: 75000, cumulativeExpectedAtDate: 20000, standing: "up_to_date", currency: "FCFA" })
    financeMocks.payments.mockResolvedValue({ movements: [{ id: "payment-1", amount: 25000, method: "cash", status: "confirmed", receiptNumber: "REC-1", paymentDate: "2026-08-19", createdAt: "2026-08-19T10:00:00.000Z", balanceAfter: 75000 }] })
    financeMocks.options.mockResolvedValue({ inAppPaymentActive: false, disabledReason: "temporarily_disabled", manualPaymentChannels: [{ provider: "orange_money", merchantNumber: "0700000000" }] })
  })

  it("affiche le solde et les reçus sans bouton Payer", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ParentPaymentsPage /></MemoryRouter></QueryClientProvider>)

    expect(await screen.findByText((_content, element) =>
      element?.tagName === "P" && element.textContent?.replace(/\s/g, "") === "75000FCFA",
    )).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /^Payer$/ })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Télécharger le reçu" })).toBeInTheDocument()
    expect(financeMocks.status).toHaveBeenCalledWith("student-1", "year-1")
  })

  it("dit à quelle date quel montant est en retard et que faire pour régulariser", async () => {
    financeMocks.status.mockResolvedValue({
      totalDue: 300000, confirmedPaid: 80000, remainingDue: 220000, cumulativeExpectedAtDate: 150000,
      standing: "late", currency: "FCFA", asOfDate: "2026-11-17",
    })
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ParentPaymentsPage /></MemoryRouter></QueryClientProvider>)

    const notice = await screen.findByTestId("parent-payments-late-notice")
    expect(notice).toHaveTextContent(/70\s000\sFCFA à régler maintenant/)
    expect(notice).toHaveTextContent(/150\s000\sFCFA étaient attendus selon le calendrier/)
    expect(notice).toHaveTextContent(/80\s000\sFCFA ont été versés/)
    expect(notice).toHaveTextContent(/reste à payer sur toute l’année est de 220\s000\sFCFA/)
    expect(notice).toHaveTextContent("caisse de l’école")
    expect(screen.getByText("En retard")).toBeInTheDocument()
  })

  it("n'ajoute pas le reste annuel quand il est déjà égal au montant en retard", async () => {
    financeMocks.status.mockResolvedValue({
      totalDue: 300000, confirmedPaid: 80000, remainingDue: 220000, cumulativeExpectedAtDate: 300000,
      standing: "late", currency: "FCFA", asOfDate: "2026-11-17",
    })
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ParentPaymentsPage /></MemoryRouter></QueryClientProvider>)

    const notice = await screen.findByTestId("parent-payments-late-notice")
    expect(notice).toHaveTextContent(/220\s000\sFCFA à régler maintenant/)
    expect(notice).not.toHaveTextContent("sur toute l’année")
  })

  it("rassure le parent à jour en rappelant ce qui reste à payer sur l'année", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ParentPaymentsPage /></MemoryRouter></QueryClientProvider>)

    const notice = await screen.findByTestId("parent-payments-up-to-date-notice")
    expect(notice).toHaveTextContent("Vous êtes à jour")
    expect(notice).toHaveTextContent(/75\s000\sFCFA à payer sur l’année/)
    expect(screen.getByText("À jour")).toBeInTheDocument()
  })

  it("signale l’absence d’année active sans annoncer un historique vide", async () => {
    vi.mocked(fetchParentSchoolConfig).mockResolvedValue({ activeSchoolYear: null })
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ParentPaymentsPage /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText(/Aucune année scolaire active/)).toBeInTheDocument()
    expect(financeMocks.status).not.toHaveBeenCalled()
    expect(financeMocks.payments).not.toHaveBeenCalled()
    expect(screen.queryByText("Aucun paiement enregistré")).not.toBeInTheDocument()
  })

  it("annonce le chargement tant que le solde n’est pas disponible", async () => {
    financeMocks.status.mockReturnValue(new Promise(() => undefined))
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ParentPaymentsPage /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole("status")).toHaveTextContent("Chargement du dossier financier")
  })
})
