import { render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"

const summaryMock = vi.hoisted(() => vi.fn())
vi.mock("../finance.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../finance.api")>()),
  getOverridesSummary: summaryMock,
}))

import { OverridesSummary } from "../components/OverridesSummary"

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <OverridesSummary schoolYearId="y1" />
  </QueryClientProvider>,
)
const nbsp = (value: string) => value.replace(/[\u202f\u00a0]/g, " ")

describe("OverridesSummary", () => {
  beforeEach(() => { summaryMock.mockReset() })

  it("présente total des remises, bénéficiaires, retards et encaissements", async () => {
    summaryMock.mockResolvedValue({ beneficiaries: 12, discountCount: 9, customTotalCount: 3, totalDiscounts: 450_000, lateCount: 2, lateAmount: 80_000, totalPaid: 1_200_000, remainingDue: 600_000 })
    mount()
    expect(await screen.findByText("Remises accordées")).toBeInTheDocument()
    expect(summaryMock).toHaveBeenCalledWith("y1")
    expect(nbsp(document.body.textContent ?? "")).toContain("450 000 FCFA")
    expect(screen.getByText("9 remises sur frais")).toBeInTheDocument()
    expect(screen.getByText("12")).toBeInTheDocument()
    expect(screen.getByText("dont 3 montants personnalisés")).toBeInTheDocument()
    expect(screen.getByText("2 élèves")).toBeInTheDocument()
    expect(nbsp(screen.getByText(/échus et non réglés/).textContent ?? "")).toBe("80 000 FCFA échus et non réglés")
    expect(nbsp(screen.getByText(/Reste à encaisser/).textContent ?? "")).toBe("Reste à encaisser : 600 000 FCFA")
  })

  it("reste lisible sans aucun accord ni retard", async () => {
    summaryMock.mockResolvedValue({ beneficiaries: 0, discountCount: 0, customTotalCount: 0, totalDiscounts: 0, lateCount: 0, lateAmount: 0, totalPaid: 0, remainingDue: 0 })
    mount()
    expect(await screen.findByText("0 remise sur frais")).toBeInTheDocument()
    expect(screen.getByText("Aucun montant personnalisé à l'inscription")).toBeInTheDocument()
    expect(screen.getByText("Aucun retard de paiement")).toBeInTheDocument()
    expect(screen.getByText("0 élève")).toBeInTheDocument()
  })

  it("propose de réessayer quand le chargement échoue", async () => {
    summaryMock.mockRejectedValue(new Error("boom"))
    mount()
    expect(await screen.findByText("Impossible de charger la synthèse des remises.")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole("button", { name: /réessayer/i })).toBeInTheDocument())
  })
})
