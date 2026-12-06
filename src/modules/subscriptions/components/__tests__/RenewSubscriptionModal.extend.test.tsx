import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ preview: vi.fn() }))

vi.mock("@/shared/hooks/useStudentLabel", () => ({
  useStudentLabels: () => ({ plural: "Élèves", pluralLower: "élèves", singular: "Élève", singularLower: "élève" }),
}))
vi.mock("../../subscriptions.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../subscriptions.api")>()),
  getRenewalPreview: mocks.preview,
}))

import RenewSubscriptionModal from "../RenewSubscriptionModal"

const renderModal = (onSubmit = vi.fn()) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RenewSubscriptionModal open onOpenChange={vi.fn()} parentId="parent-1" mode="extend" parentFullName="KONÉ Mariam"
      studentsCount={2} currentEndsAt="2027-02-28" unitPriceFcfa={1000} onSubmit={onSubmit} />
  </QueryClientProvider>,
)

/** Prolongation d'un abonnement actif (décisions du 06/12) : dates par enfant et plafond calculés par le serveur. */
describe("RenewSubscriptionModal – prolongation", () => {
  it("affiche la période de chaque enfant : prolongé au lendemain de son échéance, renouvelé dès aujourd'hui", async () => {
    mocks.preview.mockReset().mockResolvedValue({
      max_duration_months: 5, school_year_label: "2026-2027", school_year_end_date: "2027-07-31", unit_price_fcfa: 1000,
      total_amount_fcfa: 2000,
      children: [
        { student_id: "a", student_name: "Awa", kind: "extension", current_ends_at: "2027-02-28", previous_subscription_id: "s-a", starts_at: "2027-03-01", ends_at: "2027-04-01", max_duration_months: 5 },
        { student_id: "b", student_name: "Yao", kind: "renewal", current_ends_at: "2026-11-10", previous_subscription_id: "s-b", starts_at: "2026-12-06", ends_at: "2027-01-06", max_duration_months: 8 },
      ],
    })
    renderModal()

    expect(screen.getByRole("heading", { name: "Prolonger l'abonnement" })).toBeInTheDocument()
    const periods = await screen.findByRole("list", { name: "Période de chaque enfant" })
    expect(periods).toHaveTextContent("Awa : prolongé du 01/03/2027 au 01/04/2027")
    expect(periods).toHaveTextContent("Yao : renouvelé du 06/12/2026 au 06/01/2027")
    expect(screen.getByText(/2\s000 FCFA/)).toBeInTheDocument()
    expect(screen.getByLabelText("Durée")).toHaveAttribute("max", "5")
  })

  it("bloque la prolongation d'un enfant déjà couvert jusqu'à la fin de l'année scolaire", async () => {
    mocks.preview.mockReset().mockResolvedValue({
      max_duration_months: 0, school_year_label: "2026-2027", school_year_end_date: "2027-07-31", unit_price_fcfa: 1000,
      total_amount_fcfa: null,
      children: [
        { student_id: "a", student_name: "Awa", kind: "extension", current_ends_at: "2027-07-31", previous_subscription_id: "s-a", starts_at: "2027-08-01", ends_at: null, max_duration_months: 0 },
      ],
    })
    renderModal()

    expect(await screen.findByText("Déjà couvert jusqu’à la fin de l’année scolaire 2026-2027 : rien à prolonger.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Prolonger" })).toBeDisabled()
  })

  it("envoie la méthode de paiement (espèces par défaut), le paiement reçu et l'abonnement prolongé", async () => {
    mocks.preview.mockReset().mockResolvedValue({
      max_duration_months: 5, school_year_label: "2026-2027", school_year_end_date: "2027-07-31", unit_price_fcfa: 1000,
      total_amount_fcfa: 2000,
      children: [{ student_id: "a", student_name: "Awa", kind: "extension", current_ends_at: "2027-02-28", previous_subscription_id: "s-a", starts_at: "2027-03-01", ends_at: "2027-04-01", max_duration_months: 5 }],
    })
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    renderModal(onSubmit)
    await screen.findByRole("list", { name: "Période de chaque enfant" })

    expect(screen.getByRole("combobox")).toHaveTextContent("Espèces")
    fireEvent.click(screen.getByRole("button", { name: "Prolonger" }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      payment_method: "cash", paid_now: true, based_on_subscription_ids: ["s-a"],
    })))
  })
})
