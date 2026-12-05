import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ profile: vi.fn(), analyze: vi.fn(), save: vi.fn(), preview: vi.fn(), confirm: vi.fn() }))
vi.mock("../finance.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../finance.api")>()),
  getPaymentMappingProfile: mocks.profile, analyzePaymentImport: mocks.analyze, savePaymentMappingProfile: mocks.save,
  previewPaymentImport: mocks.preview, confirmPaymentImport: mocks.confirm,
}))

import { PaymentImportPanel } from "../components/PaymentImportPanel"

const fields = ["matricule", "montant", "date", "reference", "method"].map((targetField) => ({
  sourceColumnLabel: targetField, targetField, isRequired: true,
  translations: targetField === "method" ? [{ sourceValue: "Caisse", targetValue: "cash" }] : [],
}))

describe("PaymentImportPanel - doublons de paiement", () => {
  afterEach(cleanup)

  it("écarte par défaut un paiement déjà dans le système et l’importe seulement s’il est coché", async () => {
    mocks.profile.mockResolvedValue(null)
    mocks.analyze.mockResolvedValue({ headers: fields.map((field) => field.sourceColumnLabel), matchedFields: fields, distinctValuesByColumn: { method: ["Caisse"] } })
    mocks.save.mockResolvedValue({})
    mocks.preview.mockResolvedValue({
      schoolYearId: "year-1", validRows: [], errors: [], totalRows: 1,
      possibleDuplicates: [{ rowNumber: 2, matricule: "M1", studentName: "KONÉ Awa", className: "6ème A", amount: 40000, paymentDate: "2026-12-04", reference: "X1", method: "cash", reason: "Paiement similaire déjà dans le système pour cet élève" }],
    })
    mocks.confirm.mockResolvedValue({ createdCount: 1, errors: [], totalRows: 1 })
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PaymentImportPanel /></QueryClientProvider>)
    await waitFor(() => expect(mocks.profile).toHaveBeenCalled())
    fireEvent.change(document.getElementById("payment-import-file")!, { target: { files: [new File(["x"], "caisse.xlsx")] } })
    fireEvent.click(await screen.findByRole("button", { name: /générer l’aperçu/ }))
    expect(await screen.findByText("Paiement similaire déjà dans le système pour cet élève")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Importer 0 paiement" })).toBeDisabled()
    fireEvent.click(screen.getByRole("checkbox", { name: /Ligne 2/ }))
    fireEvent.click(screen.getByRole("button", { name: "Importer 1 paiement" }))
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith(expect.any(File), [2]))
  })
})
