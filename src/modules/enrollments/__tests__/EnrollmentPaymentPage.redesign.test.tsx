import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter, Link, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/shared/api/client"
import { useAuthStore } from "@/shared/store/auth.store"

const apiMocks = vi.hoisted(() => ({ summary: vi.fn(), confirm: vi.fn() }))
vi.mock("../enrollments.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../enrollments.api")>()),
  getEnrollmentPaymentSummary: apiMocks.summary,
  confirmEnrollmentPayment: apiMocks.confirm,
}))

import EnrollmentPaymentPage from "../EnrollmentPaymentPage"

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })

// Données des maquettes : minimum 33 000, maximum 103 000 (alertes parents 3 000).
const summary = (overrides: Record<string, unknown> = {}) => ({
  enrollment: {
    id: "enrollment-1", studentId: "student-1", classId: "class-1", schoolYearId: "year-1", className: "6ème 1",
    schoolYearLabel: "2026-2027", status: "pending_cashier", type: "new_registration",
    studentFirstName: "Mohamed Ady", studentLastName: "Koffi",
  },
  studentMatricule: "ETS-234982",
  amountDue: 100000, totalDue: 100000, confirmedPaid: 0, currency: "FCFA",
  firstTuitionInstallment: 30000, minimumToConfirm: 33000,
  parentAlerts: { required: true, monthlyPriceFcfa: 1000, durationMonths: 3, amountFcfa: 3000, showOnSchoolReceipt: false, parentContactMissing: false, parentName: null, parentPhone: null },
  ...overrides,
})

const duplicateError = (code: string, field: string | null, message: string) => new ApiError(message, {
  status: 409, code, cause: { isAxiosError: true, response: { status: 409, data: { code, error: message, context: { field } } } },
})

const mount = () => {
  window.history.pushState({}, "", "/enrollments/enrollment-1/payment")
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Link to="/students">Menu Élèves</Link>
        <Routes>
          <Route path="/enrollments/:enrollmentId/payment" element={<EnrollmentPaymentPage />} />
          <Route path="/enrollments" element={<p>Liste des inscriptions</p>} />
          <Route path="/students" element={<p>Liste des élèves</p>} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>,
  )
}

const amountField = () => screen.getByLabelText("Montant reçu *") as HTMLInputElement
const receiptField = () => screen.getByLabelText("Référence du reçu de caisse *")
const submitButton = () => screen.getByRole("button", { name: /^(Confirmer( le paiement| [\d\s]+FCFA)|Enregistrement…)$/ })
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })
const text = (element: Element | null) => (element?.textContent ?? "").replace(/\s/g, " ")
const recap = () => screen.getByRole("complementary", { name: "Récapitulatif du paiement" })
const ready = async () => { mount(); await screen.findByLabelText("Montant reçu *") }
const fill = (amount = "50000", receipt = "RC-2026-0042") => { type(amountField(), amount); type(receiptField(), receipt) }

describe("Confirmation caisse (refonte)", () => {
  afterEach(cleanup)
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ permissions: [] })
    apiMocks.summary.mockResolvedValue(summary())
    apiMocks.confirm.mockResolvedValue({ documentWarning: null })
  })

  it("présente l’élève, le focus sur le montant, la plage et les trois modes avec Espèces par défaut", async () => {
    await ready()
    expect(screen.getByRole("heading", { name: "KOFFI Mohamed Ady" })).toBeInTheDocument()
    expect(screen.getByText("Matricule ETS-234982")).toBeInTheDocument()
    expect(screen.getByText("En attente de caisse")).toBeInTheDocument()
    expect(amountField()).toHaveFocus()
    expect(amountField()).toHaveAttribute("inputmode", "numeric")
    expect(text(document.getElementById("enrollment-payment-amount-help"))).toBe("Entre 33 000 et 103 000 FCFA.")
    const group = screen.getByRole("radiogroup", { name: "Mode de paiement" })
    expect(within(group).getAllByRole("radio")).toHaveLength(3)
    expect(within(group).getByRole("radio", { name: "Espèces" })).toBeChecked()
    expect(submitButton()).toBeDisabled()
    expect(submitButton()).toHaveAttribute("aria-describedby", "cashier-checks")
    expect(within(recap()).queryByText("Montant reçu")).not.toBeInTheDocument()
  })

  it.each([
    ["32999", false, /il manque 1 FCFA/],
    ["33000", true, null],
    ["103000", true, null],
    ["103001", false, /Montant supérieur au maximum/],
  ])("borne %s : valide = %s", async (value, valid, error) => {
    await ready()
    fill(value)
    fireEvent.blur(amountField())
    if (valid) {
      expect(submitButton()).toBeEnabled()
      expect(amountField()).not.toHaveAttribute("aria-invalid")
      expect(within(recap()).getByText("Reste de scolarité après ce paiement")).toBeInTheDocument()
    } else {
      expect(submitButton()).toBeDisabled()
      expect(amountField()).toHaveAttribute("aria-invalid", "true")
      expect(text(screen.getByRole("alert"))).toMatch(error!)
      expect(within(recap()).queryByText("Reste de scolarité après ce paiement")).not.toBeInTheDocument()
    }
  })

  it("groupe les milliers, nettoie la saisie et n’envoie que le nombre", async () => {
    await ready()
    type(amountField(), "0a50.000 FCFA")
    expect(amountField().value).toBe("50 000")
    fireEvent.paste(amountField(), { clipboardData: { getData: () => "60 000,50 FCFA" } })
    expect(amountField().value).toBe("60 000")
    type(receiptField(), "  RC-1  ")
    fireEvent.click(submitButton())
    await waitFor(() => expect(apiMocks.confirm).toHaveBeenCalledWith("enrollment-1", { amount: 60000, method: "cash", schoolReceiptReference: "RC-1" }))
    expect(await screen.findByText("Liste des inscriptions")).toBeInTheDocument()
  })

  it("effacer un séparateur efface le chiffre qui le précède", async () => {
    await ready()
    type(amountField(), "50000")
    // Retour arrière juste après l’espace de « 50 000 » : le navigateur retire l’espace, la page retire le zéro des milliers.
    fireEvent.input(amountField(), { target: { value: "50000", selectionStart: 2, selectionEnd: 2 }, inputType: "deleteContentBackward" })
    expect(amountField().value).toBe("5 000")
    expect(amountField().selectionStart).toBe(1)
  })

  it("les raccourcis remplissent le champ et la répartition suit la règle du serveur", async () => {
    await ready()
    fireEvent.click(screen.getByRole("button", { name: /Solde complet · 103\s000/ }))
    expect(amountField().value).toBe("103 000")
    fireEvent.click(screen.getByRole("button", { name: /Minimum · 33\s000/ }))
    expect(amountField().value).toBe("33 000")
    // 100 000 de scolarité - (33 000 - 3 000 d’alertes).
    expect(text(within(recap()).getByText("Reste de scolarité après ce paiement").parentElement)).toContain("70 000 FCFA")
    expect(text(recap())).toContain("Estimation après déduction des alertes parents (3 000 FCFA).")
  })

  it("annonce le manque dans le récapitulatif et coche les vérifications au fil de la saisie", async () => {
    await ready()
    type(amountField(), "25000")
    expect(text(recap())).toContain("Il manque 8 000 FCFA pour atteindre le minimum.")
    const checks = screen.getByRole("list", { name: "Vérifications avant confirmation" })
    expect(within(checks).getAllByText(": pas encore")).toHaveLength(3)
    fill()
    expect(within(checks).getAllByText(": oui")).toHaveLength(3)
    expect(text(submitButton())).toBe("Confirmer 50 000 FCFA")
  })

  it("bloque la confirmation quand le parent des alertes manque", async () => {
    apiMocks.summary.mockResolvedValue(summary({ parentAlerts: { ...summary().parentAlerts, parentContactMissing: true } }))
    await ready()
    fill()
    expect(submitButton()).toBeDisabled()
  })

  it("Entrée confirme, Échap garde la saisie, un double envoi ne part qu’une fois", async () => {
    apiMocks.confirm.mockReturnValue(new Promise(() => undefined))
    await ready()
    fill()
    fireEvent.keyDown(amountField(), { key: "Escape" })
    expect(amountField().value).toBe("50 000")
    // Entrée dans un champ soumet le formulaire : le bouton principal est son bouton d’envoi.
    expect(submitButton()).toHaveAttribute("type", "submit")
    const form = submitButton().closest("form")!
    act(() => { fireEvent.submit(form); fireEvent.submit(form) })
    await waitFor(() => expect(submitButton()).toHaveAttribute("aria-busy", "true"))
    fireEvent.submit(form)
    expect(submitButton()).toBeDisabled()
    expect(apiMocks.confirm).toHaveBeenCalledTimes(1)
  })

  it("garde un ordre de parcours au clavier et des commandes nommées", async () => {
    await ready()
    fill()
    const form = submitButton().closest("form")!
    expect(form).toHaveAccessibleName("Paiement d’inscription")
    const reachable = Array.from(form.querySelectorAll<HTMLElement>("input, button, a[href]"))
      .filter((element) => element.getAttribute("aria-hidden") !== "true" && !element.hasAttribute("disabled"))
    const names = reachable.map((element) => element.id || text(element))
    expect(names).toEqual([
      "enrollment-payment-amount", "Minimum · 33 000", "Solde complet · 103 000",
      "enrollment-payment-method-cash", "enrollment-payment-method-mobile_money", "enrollment-payment-method-bank_transfer",
      "school-receipt-reference", "provider-reference", "Annuler", "Confirmer 50 000 FCFA",
    ])
    expect(reachable.every((element) => element.tabIndex <= 0)).toBe(true)
    fireEvent.click(screen.getByRole("radio", { name: "Virement" }))
    expect(screen.getByRole("radio", { name: "Virement" })).toBeChecked()
    expect(screen.getByLabelText("Référence du versement (facultative)")).toHaveAttribute("placeholder", "N° du virement")
    expect(receiptField()).toHaveAccessibleDescription("Recopiez la référence du reçu présenté par le parent.")
  })

  it("affiche une référence déjà utilisée sur son champ et garde la saisie", async () => {
    apiMocks.confirm.mockRejectedValue(duplicateError("PAYMENT_REFERENCE_ALREADY_USED", "schoolReceiptReference", "Ce paiement est déjà dans le système."))
    await ready()
    fill()
    fireEvent.click(submitButton())
    expect(await screen.findByText("Ce paiement est déjà dans le système.", { selector: "span" })).toBeInTheDocument()
    expect(receiptField()).toHaveAttribute("aria-invalid", "true")
    expect(receiptField()).toHaveValue("RC-2026-0042")
    expect(amountField().value).toBe("50 000")
    type(receiptField(), "RC-2026-0043")
    await waitFor(() => expect(receiptField()).not.toHaveAttribute("aria-invalid"))
  })

  it("un doublon probable n’est confirmé que par son bouton dédié", async () => {
    apiMocks.confirm.mockRejectedValueOnce(duplicateError("PAYMENT_POSSIBLE_DUPLICATE", null, "Un paiement similaire est déjà dans le système."))
    await ready()
    fill()
    fireEvent.click(submitButton())
    const force = await screen.findByRole("button", { name: "C’est un second versement : confirmer" })
    expect(submitButton()).toBeDisabled()
    fireEvent.submit(force.closest("form")!)
    expect(apiMocks.confirm).toHaveBeenCalledTimes(1)
    fireEvent.click(force)
    await waitFor(() => expect(apiMocks.confirm).toHaveBeenLastCalledWith("enrollment-1", expect.objectContaining({ confirmDuplicate: true })))
  })

  it("place les autres erreurs du serveur en haut du formulaire", async () => {
    apiMocks.confirm.mockRejectedValue(new ApiError("Le serveur est momentanément indisponible.", { status: 500 }))
    await ready()
    fill()
    fireEvent.click(submitButton())
    expect(await screen.findByRole("alert")).toHaveTextContent("Le serveur est momentanément indisponible.")
    expect(amountField()).not.toHaveAttribute("aria-invalid")
  })

  it("demande confirmation avant de quitter une saisie en cours", async () => {
    await ready()
    const unload = () => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented }
    expect(unload()).toBe(false)
    type(amountField(), "50000")
    expect(unload()).toBe(true)
    fireEvent.click(screen.getByRole("link", { name: "Menu Élèves" }))
    fireEvent.click(await screen.findByRole("button", { name: "Rester sur la page" }))
    expect(amountField().value).toBe("50 000")
    fireEvent.click(screen.getByRole("link", { name: "Annuler" }))
    fireEvent.click(await screen.findByRole("button", { name: "Quitter la page" }))
    expect(await screen.findByText("Liste des inscriptions")).toBeInTheDocument()
  })

  it("retient le retour arrière du navigateur", async () => {
    window.history.replaceState({ idx: 0 }, "", "/students")
    window.history.pushState({ idx: 1 }, "", "/enrollments/enrollment-1/payment")
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><BrowserRouter><Routes><Route path="/enrollments/:enrollmentId/payment" element={<EnrollmentPaymentPage />} /><Route path="/students" element={<p>Liste des élèves</p>} /></Routes></BrowserRouter></QueryClientProvider>)
    await screen.findByLabelText("Montant reçu *")
    type(amountField(), "50000")
    await act(async () => { window.history.back() })
    expect(await screen.findByRole("button", { name: "Rester sur la page" })).toBeInTheDocument()
    expect(screen.queryByText("Liste des élèves")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Quitter la page" }))
    expect(await screen.findByText("Liste des élèves")).toBeInTheDocument()
  })

  it("annonce le chargement, propose de réessayer, puis signale un dossier introuvable ou déjà confirmé", async () => {
    apiMocks.summary.mockRejectedValue(new ApiError("Panne", { status: 500 }))
    mount()
    expect(screen.getByRole("status", { name: "Chargement du paiement" })).toBeInTheDocument()
    const retry = await screen.findByRole("button", { name: "Réessayer" })
    apiMocks.summary.mockResolvedValue(summary())
    fireEvent.click(retry)
    expect(await screen.findByLabelText("Montant reçu *")).toBeInTheDocument()
    cleanup()
    apiMocks.summary.mockRejectedValue(new ApiError("Inscription introuvable.", { status: 404, code: "ENROLLMENT_NOT_FOUND" }))
    mount()
    expect(await screen.findByRole("heading", { name: "Dossier introuvable" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Retour aux inscriptions" })).toHaveAttribute("href", "/enrollments")
    cleanup()
    apiMocks.summary.mockResolvedValue(summary({ enrollment: { ...summary().enrollment, status: "confirmed" } }))
    mount()
    expect(await screen.findByText("Le paiement de cette inscription est déjà confirmé.")).toBeInTheDocument()
    expect(screen.queryByLabelText("Montant reçu *")).not.toBeInTheDocument()
  })
})
