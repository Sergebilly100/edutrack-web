import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getPaymentHistory: vi.fn(), listClasses: vi.fn(), listLevels: vi.fn() }))
vi.mock("../finance.api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../finance.api")>()), getPaymentHistory: mocks.getPaymentHistory }))
vi.mock("@/modules/academic/academic.api", () => ({ listClasses: mocks.listClasses, listLevels: mocks.listLevels }))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }))
vi.mock("@/shared/hooks/usePdfExportJob", () => ({ usePdfExportJob: () => ({ launch: async () => undefined, isRunning: false }) }))

import { PaymentHistoryPanel } from "../components/PaymentHistoryPanel"

const history = (entries: unknown[]) => ({ entries, pagination: { page: 1, limit: 20, total: entries.length, totalPages: 1 } })
const entry = {
  id: "p1", studentId: "s1", schoolYearId: "y", amount: 10000, method: "cash", source: "cashier_manual", status: "confirmed", paymentDate: "2026-11-05",
  receiptNumber: "REC-20261105-0001", providerReference: null, schoolReceiptReference: null, confirmedByUserId: null, cancelledAt: null, cancelledBy: null, cancellationReason: null,
  studentName: "Fatou Koné", studentMatricule: "M-100", classId: "c1", className: "6ème A", levelId: "l1", levelName: "6ème", financialStatus: "up_to_date",
}

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  <MemoryRouter><PaymentHistoryPanel schoolYearId="y" schoolYearLabel="2026-2027" canCancel={false} /></MemoryRouter></QueryClientProvider>)

describe("Historique & reçus – recherche", () => {
  beforeEach(() => {
    mocks.getPaymentHistory.mockReset().mockResolvedValue(history([entry]))
    mocks.listClasses.mockReset().mockResolvedValue({ classes: [] })
    mocks.listLevels.mockReset().mockResolvedValue([])
  })

  it("envoie le terme saisi après une pause, remet la page à 1 et garde le tableau pendant la requête", async () => {
    mount()
    // La recherche est repliée derrière le lien « Rechercher » : il faut l'ouvrir.
    fireEvent.click(await screen.findByRole("button", { name: "Rechercher" }))
    const input = await screen.findByLabelText("Rechercher un paiement")
    expect((await screen.findAllByText("Fatou Koné")).length).toBeGreaterThan(0)
    expect(mocks.getPaymentHistory).toHaveBeenLastCalledWith(expect.not.objectContaining({ search: expect.anything() }))

    fireEvent.change(input, { target: { value: "REC-2026" } })
    expect(mocks.getPaymentHistory).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(mocks.getPaymentHistory).toHaveBeenLastCalledWith(expect.objectContaining({ search: "REC-2026", page: 1 })), { timeout: 1500 })
    expect(screen.getAllByText("Fatou Koné").length).toBeGreaterThan(0)
  })

  it("explique une recherche sans résultat et se vide avec le bouton dédié", async () => {
    mount()
    // La recherche est repliée derrière le lien « Rechercher » : il faut l'ouvrir.
    fireEvent.click(await screen.findByRole("button", { name: "Rechercher" }))
    const input = await screen.findByLabelText("Rechercher un paiement")
    mocks.getPaymentHistory.mockResolvedValue(history([]))
    fireEvent.change(input, { target: { value: "zzz" } })
    expect(await screen.findByText("Aucun paiement trouvé", {}, { timeout: 1500 })).toBeInTheDocument()
    expect(screen.getByText(/ne correspond à « zzz »/)).toBeInTheDocument()

    mocks.getPaymentHistory.mockResolvedValue(history([entry]))
    fireEvent.click(screen.getByRole("button", { name: "Effacer la recherche" }))
    expect(input).toHaveValue("")
    await waitFor(() => expect(mocks.getPaymentHistory).toHaveBeenLastCalledWith(expect.not.objectContaining({ search: expect.anything() })), { timeout: 1500 })
  })
})
