import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ grantTuitionOverride: vi.fn(), saveStudentTuitionSchedule: vi.fn(), getStudentTuitionSchedule: vi.fn() }))
vi.mock("../finance.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../finance.api")>()),
  grantTuitionOverride: mocks.grantTuitionOverride,
  replaceTuitionOverride: vi.fn(),
  saveStudentTuitionSchedule: mocks.saveStudentTuitionSchedule,
  getStudentTuitionSchedule: mocks.getStudentTuitionSchedule,
}))
vi.mock("../components/StudentSearch", () => ({ StudentSearch: ({ ariaLabel }: { ariaLabel?: string }) => <input role="combobox" aria-label={ariaLabel ?? "Recherche élève"} /> }))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))

import { NewOverrideModal, NewScheduleModal } from "../components/AgreementDialogs"

const pendingStudent = { id: "student-1", label: "KONÉ Awa · 6e A", pendingEnrollment: true }
const confirmedStudent = { ...pendingStudent, pendingEnrollment: false }

const mount = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>)

describe("NewOverrideModal – montant personnalisé à l’inscription", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.grantTuitionOverride.mockResolvedValue(undefined)
    mocks.getStudentTuitionSchedule.mockResolvedValue({ agreement: null, totalTuitionAmount: 300000, confirmedPaid: 0, remainingToPlan: 300000, currency: "FCFA" })
  })

  it("propose l’option pour un élève en attente de caisse et envoie le montant choisi avec la remise", async () => {
    mount(<NewOverrideModal schoolYearId="year-1" editing={null} open onChange={vi.fn()} lockedStudent={pendingStudent} />)
    expect(screen.getByText("KONÉ Awa · 6e A")).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText("Montant FCFA"), { target: { value: "100000" } })
    fireEvent.change(screen.getByLabelText("Motif obligatoire"), { target: { value: "Famille nombreuse" } })
    fireEvent.click(screen.getByRole("checkbox", { name: "Montant personnalisé à l’inscription" }))
    // Option cochée sans montant : l'accord ne part pas.
    expect(screen.getByRole("button", { name: "Accorder" })).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Montant à verser pour confirmer (FCFA)"), { target: { value: "20000" } })
    fireEvent.click(screen.getByRole("button", { name: "Accorder" }))
    await waitFor(() => expect(mocks.grantTuitionOverride).toHaveBeenCalledWith({
      studentId: "student-1", schoolYearId: "year-1", discountAmount: 100000, enrollmentMinimumAmount: 20000, reason: "Famille nombreuse",
    }))
  })

  it("laisse le minimum du plan (aucun montant envoyé) quand l’option reste décochée", async () => {
    mount(<NewOverrideModal schoolYearId="year-1" editing={null} open onChange={vi.fn()} lockedStudent={pendingStudent} />)
    fireEvent.change(screen.getByLabelText("Montant FCFA"), { target: { value: "50000" } })
    fireEvent.change(screen.getByLabelText("Motif obligatoire"), { target: { value: "Bourse" } })
    fireEvent.click(screen.getByRole("button", { name: "Accorder" }))
    await waitFor(() => expect(mocks.grantTuitionOverride).toHaveBeenCalledTimes(1))
    expect(mocks.grantTuitionOverride.mock.calls[0]![0]).not.toHaveProperty("enrollmentMinimumAmount")
  })

  it("n’affiche pas l’option pour un élève dont l’inscription est déjà confirmée", () => {
    mount(<NewOverrideModal schoolYearId="year-1" editing={null} open onChange={vi.fn()} lockedStudent={confirmedStudent} />)
    expect(screen.queryByRole("checkbox", { name: "Montant personnalisé à l’inscription" })).not.toBeInTheDocument()
  })
})

describe("NewScheduleModal – montant personnalisé à l’inscription", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.saveStudentTuitionSchedule.mockResolvedValue({})
    mocks.getStudentTuitionSchedule.mockResolvedValue({ agreement: null, totalTuitionAmount: 300000, confirmedPaid: 0, remainingToPlan: 300000, currency: "FCFA" })
  })

  it("étiquette chaque échéance (date, montant, suppression) et le champ élève", async () => {
    mount(<NewScheduleModal schoolYearId="year-1" editing={null} open onChange={vi.fn()} />)
    expect(await screen.findByRole("combobox", { name: "Élève (nom ou matricule)" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }))
    for (const index of [1, 2]) {
      const step = screen.getByRole("group", { name: `Échéance ${index}` })
      expect(within(step).getByLabelText(`Date de l’échéance ${index}`)).toHaveAttribute("type", "date")
      expect(within(step).getByLabelText(`Montant de l’échéance ${index} (FCFA)`)).toBeInTheDocument()
      expect(within(step).getByRole("button", { name: `Supprimer l’échéance ${index}` })).toBeEnabled()
    }
  })

  it("plafonne le minimum au reste à planifier puis l’envoie avec l’échéancier", async () => {
    const { container } = mount(<NewScheduleModal schoolYearId="year-1" editing={null} open onChange={vi.fn()} lockedStudent={pendingStudent} />)
    fireEvent.click(await screen.findByRole("checkbox", { name: "Montant personnalisé à l’inscription" }))
    fireEvent.change(container.ownerDocument.querySelector('input[type="date"]')!, { target: { value: "2026-10-15" } })
    fireEvent.change(screen.getByPlaceholderText("Montant FCFA"), { target: { value: "300000" } })
    fireEvent.change(screen.getByLabelText("Motif obligatoire"), { target: { value: "Paiement en une fois" } })
    fireEvent.change(screen.getByLabelText("Montant à verser pour confirmer (FCFA)"), { target: { value: "300001" } })
    expect(screen.getByRole("alert")).toHaveTextContent("dépasse le reste de scolarité")
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Montant à verser pour confirmer (FCFA)"), { target: { value: "50000" } })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }))
    await waitFor(() => expect(mocks.saveStudentTuitionSchedule).toHaveBeenCalledWith({
      studentId: "student-1", schoolYearId: "year-1", reason: "Paiement en une fois",
      installments: [{ dueDate: "2026-10-15", amount: 300000 }], enrollmentMinimumAmount: 50000,
    }))
  })
})

describe("montant personnalisé déjà accordé à l’inscription", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.saveStudentTuitionSchedule.mockResolvedValue({})
    mocks.grantTuitionOverride.mockResolvedValue(undefined)
    mocks.getStudentTuitionSchedule.mockResolvedValue({ agreement: null, totalTuitionAmount: 200000, confirmedPaid: 0, remainingToPlan: 200000, currency: "FCFA", enrollmentMinimumAmount: 20000 })
  })

  it("annonce le montant en place dans l’échéancier et ne le modifie pas sans demande", async () => {
    const { container } = mount(<NewScheduleModal schoolYearId="year-1" editing={null} open onChange={vi.fn()} lockedStudent={pendingStudent} />)
    expect(await screen.findByRole("status")).toHaveTextContent(/déjà accordé à cet élève : 20\s000 FCFA/)
    expect(screen.queryByRole("checkbox", { name: "Montant personnalisé à l’inscription" })).not.toBeInTheDocument()
    fireEvent.change(container.ownerDocument.querySelector('input[type="date"]')!, { target: { value: "2026-10-15" } })
    fireEvent.change(screen.getByPlaceholderText("Montant FCFA"), { target: { value: "200000" } })
    fireEvent.change(screen.getByLabelText("Motif obligatoire"), { target: { value: "Paiement en une fois" } })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }))
    await waitFor(() => expect(mocks.saveStudentTuitionSchedule).toHaveBeenCalledTimes(1))
    expect(mocks.saveStudentTuitionSchedule.mock.calls[0]![0]).not.toHaveProperty("enrollmentMinimumAmount")
  })

  it("propose la mise à jour en partant du montant en place", async () => {
    mount(<NewOverrideModal schoolYearId="year-1" editing={null} open onChange={vi.fn()} lockedStudent={pendingStudent} />)
    fireEvent.click(await screen.findByRole("checkbox", { name: "Mettre à jour ce montant" }))
    const field = screen.getByLabelText("Nouveau montant à verser pour confirmer (FCFA)")
    expect(field).toHaveValue("20000")
    fireEvent.change(field, { target: { value: "35000" } })
    fireEvent.change(screen.getByLabelText("Montant FCFA"), { target: { value: "50000" } })
    fireEvent.change(screen.getByLabelText("Motif obligatoire"), { target: { value: "Nouvel accord" } })
    fireEvent.click(screen.getByRole("button", { name: "Accorder" }))
    await waitFor(() => expect(mocks.grantTuitionOverride).toHaveBeenCalledWith(expect.objectContaining({ enrollmentMinimumAmount: 35000 })))
  })
})
