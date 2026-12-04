import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/shared/api/client"

const { recordMock, statusMock, toastMock } = vi.hoisted(() => ({ recordMock: vi.fn(), statusMock: vi.fn(), toastMock: vi.fn() }))
vi.mock("../finance.api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../finance.api")>()), recordPayment: recordMock, getFinancialStatus: statusMock }))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: toastMock }) }))
vi.mock("../components/StudentSearch", () => ({
  StudentSearch: ({ onChange, onSelected }: { onChange: (student: unknown) => void; onSelected?: (student: unknown) => void }) => <>
    <button type="button" onClick={() => { const student = { id: "student-1", firstName: "Awa", lastName: "Koné", className: "6ème A", matricule: "MAT-1" }; onChange(student); onSelected?.(student) }}>Choisir Awa Koné</button>
    <button type="button" onClick={() => onChange({ id: "student-blocked", firstName: "Aya", lastName: "Yao", className: "5ème A", matricule: "MAT-2", blockedReEnrollment: true, paymentSchoolYearId: "year-previous", paymentSchoolYearLabel: "2025-2026" })}>Choisir Aya Yao</button>
  </>,
}))

import { QuickPaymentEntry } from "../components/QuickPaymentEntry"

describe("QuickPaymentEntry", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    recordMock.mockResolvedValue({ payment: { id: "payment-1" }, financialStatus: { remainingDue: 0 } })
    statusMock.mockResolvedValue({ remainingDue: 50000 })
  })

  it("enregistre une ligne à Entrée puis prépare la suivante", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><QuickPaymentEntry schoolYearId="year-1" schoolYearLabel="2026-2027" /></QueryClientProvider>)

    fireEvent.click(screen.getAllByRole("button", { name: "Choisir Awa Koné" })[0]!)
    const amount = screen.getByLabelText("Montant ligne 1")
    fireEvent.change(amount, { target: { value: "25000" } })
    fireEvent.keyDown(amount, { key: "Enter" })
    fireEvent.keyDown(amount, { key: "Enter" })

    await waitFor(() => expect(recordMock).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "student-1", schoolYearId: "year-1", amount: 25000, method: "cash",
    })))
    expect(recordMock).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByText((_content, element) =>
      element?.tagName === "SPAN" && element.textContent === "1 paiement enregistré",
    )).toBeInTheDocument())
    expect(screen.getAllByRole("button", { name: "Choisir Awa Koné" }).length).toBeGreaterThan(1)
  })

  it("affecte le règlement d’une réinscription bloquée à l’année de la dette", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><QuickPaymentEntry schoolYearId="year-current" schoolYearLabel="2026-2027" /></QueryClientProvider>)
    fireEvent.click(screen.getAllByRole("button", { name: "Choisir Aya Yao" })[0]!)
    await waitFor(() => expect(statusMock).toHaveBeenCalledWith("student-blocked", "year-previous"))
    await waitFor(() => expect(screen.getByLabelText("Montant ligne 1")).toHaveValue("50000"))
    fireEvent.click(screen.getByRole("button", { name: "Valider" }))
    await waitFor(() => expect(recordMock).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "student-blocked", schoolYearId: "year-previous", amount: 50000,
    })))
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Dette soldée, réinscription débloquée" })))
  })

  it("retour Serge (14/11) : le choix de l'élève passe au montant, une ligne incomplète renvoie au champ fautif", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><QuickPaymentEntry schoolYearId="year-1" schoolYearLabel="2026-2027" /></QueryClientProvider>)
    fireEvent.click(screen.getAllByRole("button", { name: "Choisir Awa Koné" })[0]!)
    const amount = screen.getByLabelText("Montant ligne 1")
    await waitFor(() => expect(amount).toHaveFocus())

    fireEvent.change(amount, { target: { value: "" } })
    amount.blur()
    fireEvent.click(screen.getByRole("button", { name: "Valider" }))
    expect((await screen.findAllByText("Sélectionnez un élève et saisissez un montant positif.")).length).toBeGreaterThan(0)
    await waitFor(() => expect(amount).toHaveFocus())
    expect(recordMock).not.toHaveBeenCalled()
  })

  describe("date du paiement (Lot 3, demande du 26/11)", () => {
    const mount = (props: Record<string, unknown> = {}) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <QuickPaymentEntry schoolYearId="year-1" schoolYearLabel="2026-2027" schoolYearStartDate="2000-01-01" {...props} /></QueryClientProvider>)
    const enter = async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Choisir Awa Koné" })[0]!)
      const amount = screen.getByLabelText("Montant ligne 1")
      fireEvent.change(amount, { target: { value: "25000" } })
      fireEvent.keyDown(amount, { key: "Enter" })
    }
    const isoDaysAgo = (days: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - days); return d.toISOString().slice(0, 10) }

    it("par défaut : date du jour, aucune date envoyée (l'heure réelle est conservée)", async () => {
      mount()
      const input = screen.getByLabelText("Date du paiement") as HTMLInputElement
      expect(input.max).toBe(input.value)
      await enter()
      await waitFor(() => expect(recordMock).toHaveBeenCalledTimes(1))
      expect(recordMock.mock.calls[0]![0]).not.toHaveProperty("paymentDate")
    })

    it("date antérieure : envoyée avec le paiement et signalée comme rétrodatée", async () => {
      mount()
      const date = isoDaysAgo(3)
      fireEvent.change(screen.getByLabelText("Date du paiement"), { target: { value: date } })
      expect(screen.getByText(/seront marqués « rétrodaté »/)).toBeInTheDocument()
      await enter()
      await waitFor(() => expect(recordMock).toHaveBeenCalledWith(expect.objectContaining({ amount: 25000, paymentDate: date })))
    })

    it("fenêtre bornée : au plus 30 jours en arrière et pas avant le début de l'année ; date invalide = rien n'est envoyé", async () => {
      mount({ schoolYearStartDate: isoDaysAgo(10) })
      const input = screen.getByLabelText("Date du paiement") as HTMLInputElement
      expect(input.min).toBe(isoDaysAgo(10))
      fireEvent.change(input, { target: { value: isoDaysAgo(15) } })
      expect(screen.getByRole("alert")).toHaveTextContent("La date doit être comprise entre")
      await enter()
      await waitFor(() => expect(screen.getAllByText(/Choisissez une date de paiement valide/).length).toBeGreaterThan(0))
      expect(recordMock).not.toHaveBeenCalled()
    })
  })
})


describe("QuickPaymentEntry - doublons de paiement", () => {
  beforeEach(() => { cleanup(); vi.clearAllMocks() })

  it("signale un paiement similaire déjà enregistré et ne l’enregistre que sur confirmation explicite", async () => {
    recordMock
      .mockRejectedValueOnce(new ApiError("Un paiement similaire est déjà dans le système pour cet élève.", { status: 409, code: "PAYMENT_POSSIBLE_DUPLICATE" }))
      .mockResolvedValue({ payment: { id: "payment-2" }, financialStatus: { remainingDue: 0 } })
    render(<QueryClientProvider client={new QueryClient()}><QuickPaymentEntry schoolYearId="year-1" schoolYearLabel="2026-2027" /></QueryClientProvider>)
    fireEvent.click(screen.getAllByRole("button", { name: "Choisir Awa Koné" })[0]!)
    fireEvent.change(screen.getAllByLabelText("Montant ligne 1")[0]!, { target: { value: "25000" } })
    fireEvent.click(screen.getByRole("button", { name: "Valider" }))
    const confirm = (await screen.findAllByRole("button", { name: "C’est un second versement : enregistrer" }))[0]!
    expect(screen.getAllByText("Un paiement similaire est déjà dans le système pour cet élève.").length).toBeGreaterThan(0)
    expect(recordMock).toHaveBeenLastCalledWith(expect.not.objectContaining({ confirmDuplicate: true }))
    fireEvent.click(confirm)
    await waitFor(() => expect(recordMock).toHaveBeenLastCalledWith(expect.objectContaining({ amount: 25000, confirmDuplicate: true })))
  })

  it("une référence déjà utilisée ne propose aucun passage en force", async () => {
    recordMock.mockRejectedValue(new ApiError("Ce paiement est déjà dans le système.", { status: 409, code: "PAYMENT_REFERENCE_ALREADY_USED" }))
    render(<QueryClientProvider client={new QueryClient()}><QuickPaymentEntry schoolYearId="year-1" schoolYearLabel="2026-2027" /></QueryClientProvider>)
    fireEvent.click(screen.getAllByRole("button", { name: "Choisir Awa Koné" })[0]!)
    fireEvent.change(screen.getAllByLabelText("Montant ligne 1")[0]!, { target: { value: "25000" } })
    fireEvent.click(screen.getByRole("button", { name: "Valider" }))
    expect((await screen.findAllByText("Ce paiement est déjà dans le système.")).length).toBeGreaterThan(0)
    expect(screen.queryByRole("button", { name: /second versement/ })).not.toBeInTheDocument()
  })
})
