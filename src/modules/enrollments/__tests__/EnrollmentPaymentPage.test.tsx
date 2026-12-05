import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useAuthStore } from "@/shared/store/auth.store"
import { readTuitionRecovery } from "@/modules/finance/tuition-recovery"
import { ApiError } from "@/shared/api/client"

const apiMocks = vi.hoisted(() => ({ summary: vi.fn(), confirm: vi.fn(), confirmWithout: vi.fn(), resetAccess: vi.fn(), statuses: vi.fn() }))

vi.mock("@/modules/subscriptions/subscriptions.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/subscriptions/subscriptions.api")>()),
  resetParentSubscriptionPassword: apiMocks.resetAccess,
  getParentAccessStatuses: apiMocks.statuses,
}))

vi.mock("../enrollments.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../enrollments.api")>()),
  getEnrollmentPaymentSummary: apiMocks.summary,
  confirmEnrollmentPayment: apiMocks.confirm,
  confirmEnrollmentWithoutPayment: apiMocks.confirmWithout,
}))

import EnrollmentPaymentPage from "../EnrollmentPaymentPage"

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })

describe("EnrollmentPaymentPage", () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ permissions: [] })
    apiMocks.summary.mockResolvedValue({
      enrollment: {
        id: "enrollment-1",
        studentId: "student-1",
        classId: "class-1",
        schoolYearId: "year-1",
        className: "6ème A",
        schoolYearLabel: "2026-2027",
        status: "pending_cashier",
        type: "new",
      },
      amountDue: 125000,
      firstTuitionInstallment: 0,
      minimumToConfirm: 0,
      parentAlerts: {
        required: false,
        monthlyPriceFcfa: 0,
        durationMonths: null,
        amountFcfa: 0,
        showOnSchoolReceipt: false,
        parentContactMissing: false,
        parentName: null,
        parentPhone: null,
      },
      totalDue: 150000,
      confirmedPaid: 25000,
      currency: "FCFA",
    })
    apiMocks.confirm.mockResolvedValue({ enrollment: { id: "enrollment-1", status: "confirmed" } })
  })

  it.each([true, false])("affiche l’aide contextualisée et respecte tuition.edit (%s)", async (canEdit) => {
    const enrollmentId = "550e8400-e29b-41d4-a716-446655440001"
    const context = { schoolYearId: "550e8400-e29b-41d4-a716-446655440002", schoolYearLabel: "2026-2027", levelId: "550e8400-e29b-41d4-a716-446655440003", levelName: "Sixième" }
    useAuthStore.setState({ permissions: canEdit ? ["tuition.edit"] : [] })
    apiMocks.summary.mockRejectedValue(new ApiError("Frais requis", { code: "TUITION_PLAN_REQUIRED", cause: { isAxiosError: true, response: { status: 409, data: { code: "TUITION_PLAN_REQUIRED", context } } } }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/enrollments/${enrollmentId}/payment`]}><Routes><Route path="/enrollments/:enrollmentId/payment" element={<EnrollmentPaymentPage />} /></Routes></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText(/Les frais du niveau Sixième pour l’année 2026-2027/)).toBeInTheDocument()
    expect(screen.queryByText(/Impossible de calculer/)).not.toBeInTheDocument()
    if (canEdit) {
      const href = screen.getByRole("link", { name: "Configurer les frais" }).getAttribute("href")!
      expect(readTuitionRecovery(new URLSearchParams(href.split("?")[1]))).toEqual({ ...context, enrollmentId, returnTo: `/enrollments/${enrollmentId}/payment` })
    } else {
      expect(screen.queryByRole("link", { name: "Configurer les frais" })).not.toBeInTheDocument()
      expect(screen.getByText(/Contactez le responsable habilité/)).toBeInTheDocument()
    }
  })

  it("traite aussi TUITION_PLAN_REQUIRED lors de la confirmation", async () => {
    apiMocks.confirm.mockRejectedValue({ isAxiosError: true, response: { data: { code: "TUITION_PLAN_REQUIRED" } } })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/enrollments/enrollment-1/payment"]}><Routes><Route path="/enrollments/:enrollmentId/payment" element={<EnrollmentPaymentPage />} /></Routes></MemoryRouter></QueryClientProvider>)
    await screen.findByLabelText("Montant reçu *")
    fireEvent.change(screen.getByLabelText("Montant reçu *"), { target: { value: "30000" } })
    fireEvent.change(screen.getByLabelText("Référence du reçu de caisse *"), { target: { value: "RC-TEST" } })
    fireEvent.click(screen.getByRole("button", { name: /Confirmer 30\s*000 FCFA/ }))
    expect(await screen.findByText(/Le plan de frais nécessaire/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Confirmer le paiement" })).toBeDisabled()
  })

  it("saisit et confirme un paiement partiel sans imposer le solde", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    const invalidate = vi.spyOn(client, "invalidateQueries")
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/enrollments/enrollment-1/payment"]}>
          <Routes><Route path="/enrollments/:enrollmentId/payment" element={<EnrollmentPaymentPage />} /><Route path="/enrollments" element={<p>Liste des inscriptions</p>} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByRole("region", { name: "Reste de scolarité" })).toHaveTextContent(/125\s*000 FCFA/)
    expect(screen.getByText(/25\s*000 FCFA déjà versés/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Confirmer le paiement" })).toBeDisabled()

    fireEvent.change(screen.getByLabelText("Montant reçu *"), { target: { value: "30000" } })
    expect(screen.getByRole("button", { name: "Confirmer le paiement" })).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Référence du reçu de caisse *"), { target: { value: "RC-2026-0042" } })
    fireEvent.click(screen.getByRole("button", { name: /Confirmer 30\s*000 FCFA/ }))
    await waitFor(() => expect(apiMocks.confirm).toHaveBeenCalledWith("enrollment-1", {
      amount: 30000,
      method: "cash",
      schoolReceiptReference: "RC-2026-0042",
    }))
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["students"], refetchType: "none" }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["academic"], refetchType: "none" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["dashboard"], refetchType: "none" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["report-cards-readiness"], refetchType: "none" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["class-completion"], refetchType: "none" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["conduct-overview"], refetchType: "none" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["class-decisions"], refetchType: "none" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["attendance"], refetchType: "none" })
  })
  it("propose de confirmer sans paiement quand il n'y a plus rien à payer (bourse intégrale)", async () => {
    apiMocks.summary.mockResolvedValue({ ...(await apiMocks.summary()), amountDue: 0, totalDue: 0, confirmedPaid: 0 })
    apiMocks.confirmWithout.mockResolvedValue({ documentWarning: null })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/enrollments/enrollment-1/payment"]}><Routes><Route path="/enrollments/:enrollmentId/payment" element={<EnrollmentPaymentPage />} /><Route path="/enrollments" element={<p>Liste</p>} /></Routes></MemoryRouter></QueryClientProvider>)
    const button = await screen.findByRole("button", { name: "Confirmer l’inscription sans paiement" })
    expect(screen.queryByLabelText("Montant reçu *")).not.toBeInTheDocument()
    fireEvent.click(button)
    await waitFor(() => expect(apiMocks.confirmWithout).toHaveBeenCalledWith("enrollment-1"))
    expect(apiMocks.confirm).not.toHaveBeenCalled()
  })

  const parentAccess = { parentId: "parent-1", fullName: "Mariam Koné", phone: "2250700000000", email: null, hasAccess: false, managers: [{ name: "Aya Nadège", position: "Secrétaire" }] }
  const reachHandover = async (access: typeof parentAccess = parentAccess) => {
    apiMocks.confirm.mockResolvedValue({
      enrollment: { id: "enrollment-1", status: "confirmed", studentFirstName: "Awa", studentLastName: "Koné" },
      documentWarning: null,
      parentAccess: access,
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/enrollments/enrollment-1/payment"]}><Routes><Route path="/enrollments/:enrollmentId/payment" element={<EnrollmentPaymentPage />} /></Routes></MemoryRouter></QueryClientProvider>)
    fireEvent.change(await screen.findByLabelText("Montant reçu *"), { target: { value: "30000" } })
    fireEvent.change(screen.getByLabelText("Référence du reçu de caisse *"), { target: { value: "RC-TEST" } })
    fireEvent.click(screen.getByRole("button", { name: /Confirmer 30\s*000 FCFA/ }))
    expect((await screen.findAllByText("Accès du parent")).length).toBeGreaterThan(0)
  }

  it("abonnement imposé sans droit de remise : oriente vers la personne habilitée", async () => {
    await reachHandover()
    expect(screen.queryByRole("button", { name: /identifiants/ })).not.toBeInTheDocument()
    expect(screen.getByText("Aya Nadège")).toBeInTheDocument()
  })

  it("remise en main propre : prépare l’accès directement depuis la page, sans fenêtre, et affiche les identifiants", async () => {
    useAuthStore.setState({ permissions: ["subscriptions.password.reset"] })
    apiMocks.resetAccess.mockResolvedValue({ parent_id: "parent-1", login: "2250700000000", new_temp_password: "SAFE234567", rotation_id: "r1", channels: [] })
    await reachHandover()
    expect(screen.getByRole("button", { name: "Transmettre les identifiants par SMS" })).toBeInTheDocument()
    // E-mail absent : la voie reste visible mais grisée ; la main propre change l'action proposée.
    expect(screen.getByRole("radio", { name: "E-mail" })).toBeDisabled()
    fireEvent.click(screen.getByRole("radio", { name: "En main propre" }))
    fireEvent.click(screen.getByRole("button", { name: "Remettre les identifiants en main propre" }))
    expect(await screen.findByText("SAFE234567")).toBeInTheDocument()
    expect(apiMocks.resetAccess).toHaveBeenCalledWith("parent-1", [], true, expect.any(AbortSignal))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.getByText(/remettez-les au parent en main propre/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Copier l’accès" })).toBeInTheDocument()
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()
  })

  it("envoi par SMS : envoie directement et affiche aussi les identifiants avec l’état de l’envoi", async () => {
    useAuthStore.setState({ permissions: ["subscriptions.password.reset"] })
    apiMocks.resetAccess.mockResolvedValue({ parent_id: "parent-1", login: "2250700000000", new_temp_password: "SAFE234567", rotation_id: "r1", channels: [{ channel: "sms", status: "queued" }] })
    apiMocks.statuses.mockResolvedValue([{ channel: "sms", status: "sent" }])
    await reachHandover()
    fireEvent.click(screen.getByRole("button", { name: "Transmettre les identifiants par SMS" }))
    expect(await screen.findByText("SAFE234567")).toBeInTheDocument()
    expect(apiMocks.resetAccess).toHaveBeenCalledWith("parent-1", ["sms"], false, expect.any(AbortSignal))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(await screen.findByText(/SMS : envoyé/)).toBeInTheDocument()
  })

  it("parent déjà doté d’un accès : la réinitialisation se choisit sur la page", async () => {
    useAuthStore.setState({ permissions: ["subscriptions.password.reset"] })
    apiMocks.resetAccess.mockResolvedValue({ parent_id: "parent-1", login: "2250700000000", new_temp_password: "NEW2345678", rotation_id: "r2", channels: [] })
    await reachHandover({ ...parentAccess, hasAccess: true })
    expect(screen.queryByRole("radio")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Réinitialiser l’accès" }))
    expect(screen.getByText(/L’ancien mot de passe cessera de fonctionner/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("radio", { name: "En main propre" }))
    fireEvent.click(screen.getByRole("button", { name: "Réinitialiser pour remise en main propre" }))
    expect(await screen.findByText("NEW2345678")).toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })
})
