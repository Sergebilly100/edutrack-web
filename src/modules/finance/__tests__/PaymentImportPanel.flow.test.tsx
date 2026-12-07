import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ profile: vi.fn(), analyze: vi.fn(), save: vi.fn(), preview: vi.fn(), confirm: vi.fn() }))
vi.mock("../finance.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../finance.api")>()),
  getPaymentMappingProfile: mocks.profile, analyzePaymentImport: mocks.analyze, savePaymentMappingProfile: mocks.save,
  previewPaymentImport: mocks.preview, confirmPaymentImport: mocks.confirm,
}))

import { PaymentImportPanel } from "../components/PaymentImportPanel"

const fields = ["matricule", "montant", "date", "reference", "method"].map((targetField) => ({
  sourceColumnLabel: `Col ${targetField}`, targetField, isRequired: true,
  translations: targetField === "method" ? [{ sourceValue: "Caisse", targetValue: "cash" }] : [],
}))
const profile = { id: "p1", importType: "payments", label: "Export caisse", isActive: true, fields }
const analysis = {
  sheetName: "Caisse", headers: fields.map((field) => field.sourceColumnLabel), rowCount: 2, sampleRows: [], profile,
  matchedFields: fields, unmatchedHeaders: [], missingRequiredTargets: [], distinctValuesByColumn: { "Col method": ["Caisse"] },
}
const validRow = { rowNumber: 2, matricule: "M1", studentName: "KONÉ Awa", className: "6ème A", amount: 25000, paymentDate: "2026-12-01", reference: "R-1", method: "cash" as const }

const renderPanel = (props: Parameters<typeof PaymentImportPanel>[0] = {}) => render(
  <MemoryRouter>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PaymentImportPanel {...props} />
    </QueryClientProvider>
  </MemoryRouter>
)
const chooseFile = (name = "caisse-decembre.xlsx") =>
  fireEvent.change(document.getElementById("payment-import-file")!, { target: { files: [new File(["x"], name)] } })

describe("PaymentImportPanel - parcours", () => {
  beforeEach(() => {
    mocks.profile.mockResolvedValue(profile)
    mocks.analyze.mockResolvedValue(analysis)
    mocks.save.mockResolvedValue(profile)
  })
  afterEach(() => { cleanup(); vi.clearAllMocks() })

  it("annonce la règle de dates : de l’ouverture de l’année à aujourd’hui", () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-07T10:00:00Z"))
    try {
      renderPanel({ activeYear: { label: "2026-2027", startDate: "2026-09-01", endDate: "2027-06-30" } })
      expect(screen.getByText(/Paiements datés du/)).toHaveTextContent("Paiements datés du 01/09/2026 au 07/12/2026 (aujourd’hui) : jamais dans le futur.")
    } finally {
      vi.useRealTimers()
    }
  })

  it("prévient quand l’année affichée n’est pas l’année active, et bloque sans année active", () => {
    renderPanel({ activeYear: { label: "2026-2027", startDate: "2026-09-01", endDate: "2027-06-30" }, displayedYearLabel: "2025-2026" })
    expect(screen.getByText(/pas dans l’année affichée \(2025-2026\)/)).toBeInTheDocument()
    cleanup()
    renderPanel({ activeYear: null })
    expect(screen.getByText(/Aucune année scolaire active/)).toBeInTheDocument()
    expect(document.getElementById("payment-import-file")).toBeDisabled()
  })

  it("montre clairement le fichier chargé, puis les lignes écartées (date future) et le compte rendu", async () => {
    mocks.preview.mockResolvedValue({
      schoolYearId: "y1", totalRows: 2, possibleDuplicates: [], validRows: [validRow],
      errors: [{ rowNumber: 3, reason: "date de paiement dans le futur" }],
    })
    mocks.confirm.mockResolvedValue({ createdCount: 1, totalRows: 2, errors: [{ rowNumber: 3, reason: "date de paiement dans le futur" }] })
    renderPanel()
    await waitFor(() => expect(mocks.profile).toHaveBeenCalled())
    chooseFile()

    expect(await screen.findByText("Fichier chargé")).toBeInTheDocument()
    expect(screen.getByText("caisse-decembre.xlsx")).toBeInTheDocument()
    expect(screen.getByText(/2 lignes de paiement · feuille « Caisse »/)).toBeInTheDocument()
    // Profil reconnu en entier : la correspondance est résumée, pas redemandée.
    expect(screen.getByText("Correspondances enregistrées : elles seront reprises automatiquement au prochain import.")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: /générer l’aperçu/ }))
    expect(await screen.findByRole("button", { name: "Importer 1 paiement" })).toBeEnabled()
    expect(screen.getByText(/sera enregistré/)).toHaveTextContent(/1 paiement pour 25.000 FCFA sera enregistré, avec son reçu\./)
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Écartées (1)" }))
    const rejected = await screen.findByText("date de paiement dans le futur")
    expect(within(rejected.closest("li")!).getByText("Ligne 3")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Importer 1 paiement" }))
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith(expect.any(File), []))
    expect(await screen.findByRole("heading", { name: "1 paiement importé" })).toBeInTheDocument()
    expect(screen.getByText("1 ligne non importée")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Importer un autre fichier" }))
    expect(await screen.findByText("Choisir le fichier Excel de la caisse")).toBeInTheDocument()
  })

  it("refuse un fichier qui n’est pas un .xlsx sans l’envoyer", async () => {
    renderPanel()
    await waitFor(() => expect(mocks.profile).toHaveBeenCalled())
    chooseFile("caisse.csv")
    expect(await screen.findByRole("alert")).toHaveTextContent("« caisse.csv » n’est pas un fichier Excel .xlsx.")
    expect(mocks.analyze).not.toHaveBeenCalled()
  })

  it("demande la traduction d’un nouveau mode de paiement avant l’aperçu", async () => {
    mocks.analyze.mockResolvedValue({ ...analysis, distinctValuesByColumn: { "Col method": ["Caisse", "Wave"] } })
    renderPanel()
    await waitFor(() => expect(mocks.profile).toHaveBeenCalled())
    chooseFile()
    expect(await screen.findByText("« Wave »")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /générer l’aperçu/ })).toBeDisabled()
  })
})
