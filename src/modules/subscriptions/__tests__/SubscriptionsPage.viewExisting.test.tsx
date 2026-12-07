import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  list: vi.fn(),
  details: vi.fn(),
  creators: vi.fn(),
  preview: vi.fn(),
  renew: vi.fn(),
}))

vi.mock("@/modules/subscriptions/subscriptions.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/subscriptions/subscriptions.api")>()),
  getSmsFeatureSettings: mocks.settings,
  listSubscriptionParents: mocks.list,
  getParentSubscriptionDetails: mocks.details,
  listSubscriptionCreators: mocks.creators,
  getRenewalPreview: mocks.preview,
  renewSubscriptionParent: mocks.renew,
}))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }))
vi.mock("@/shared/hooks/useTourGuide", () => ({ useTourGuide: () => ({ run: false, stepIndex: 0, setStepIndex: vi.fn(), markDone: vi.fn() }) }))
vi.mock("@/shared/components/TourGuide", () => ({ TourGuide: () => null }))
vi.mock("../useSubscriptionAvailability", () => ({ useSubscriptionAvailability: () => ({ data: { canSubscribe: true, remainingMonths: 6 } }) }))
// La modale de création est testée à part : on ne garde que son appel « Voir l'abonnement ».
vi.mock("@/modules/subscriptions/components", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/subscriptions/components")>()),
  CreateSubscriptionModal: ({ onViewExisting }: { onViewExisting?: (parent: unknown) => void }) => (
    <button
      type="button"
      onClick={() => onViewExisting?.({
        phone: "2250700000010", full_name: "Parent Coulibaly", email: null,
        subscription: { id: "sub-1", parent_id: "parent-9", status: "expired", ends_at: "2026-03-31" }, students: [],
      })}
    >
      Voir l’abonnement (test)
    </button>
  ),
}))

import SubscriptionsPage from "../SubscriptionsPage"

describe("SubscriptionsPage – voir l'abonnement d'un parent déjà souscrit", () => {
  beforeEach(() => {
    mocks.settings.mockReset().mockResolvedValue({ is_enabled: true, monetize_parent_alerts: true, sms_unit_price_fcfa: 500 })
    mocks.creators.mockReset().mockResolvedValue([])
    // La liste du mois courant ne contient pas ce parent (abonnement expiré en mars).
    mocks.list.mockReset().mockResolvedValue({ data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } })
    mocks.details.mockReset().mockResolvedValue({ subscriptions: [], students: [], payments: [] })
  })

  it("ouvre le dossier du parent même si la liste filtrée par mois ne le contient pas", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><SubscriptionsPage /></MemoryRouter>
      </QueryClientProvider>,
    )
    fireEvent.click(await screen.findByRole("button", { name: "Voir l’abonnement (test)" }))

    expect(await screen.findByText("Dossier abonnement parent")).toBeInTheDocument()
    expect(screen.getByText(/Parent Coulibaly · \+225 07 00 00 00 10/)).toBeInTheDocument()
    await waitFor(() => expect(mocks.details).toHaveBeenCalledWith("parent-9"))
  })

  const renderPage = () =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><SubscriptionsPage /></MemoryRouter>
      </QueryClientProvider>,
    )
  const dossier = (status: "expired" | "cancelled" | "active", endsAt: string) => ({
    parent: { id: "parent-9", full_name: "Parent Coulibaly", phone: "2250700000010", email: null, is_active: true, created_at: "2026-01-01" },
    subscriptions: [{
      id: "sub-1", status, unit_price_fcfa: 500, student_count: 1, total_amount_fcfa: 1500, duration_months: 3,
      starts_at: "2026-01-01", ends_at: endsAt, auto_renew_alert: false, renewed_count: 0, created_at: "2026-01-01T08:00:00Z",
      cancelled_at: null, cancelled_by_name: null, created_by_name: "Directeur", payments: [],
      students: [{ id: "st-1", full_name: "Awa Coulibaly", class_name: "6e A", registration_number: "M1" }],
    }],
  })

  it("cherche par défaut sur tous les mois (aucun filtre de mois envoyé)", async () => {
    renderPage()
    await waitFor(() => expect(mocks.list).toHaveBeenCalled())
    expect(mocks.list.mock.calls[0]![0].month).toBeUndefined()
  })

  it("propose le renouvellement dans le dossier d'un abonnement expiré", async () => {
    mocks.details.mockResolvedValue(dossier("expired", "2026-03-31"))
    renderPage()
    fireEvent.click(await screen.findByRole("button", { name: "Voir l’abonnement (test)" }))
    expect(await screen.findByRole("button", { name: "Renouveler l'abonnement" })).toBeInTheDocument()
  })

  it("propose un nouvel abonnement dans le dossier d'un abonnement annulé", async () => {
    mocks.details.mockResolvedValue(dossier("cancelled", "2026-03-31"))
    renderPage()
    fireEvent.click(await screen.findByRole("button", { name: "Voir l’abonnement (test)" }))
    expect(await screen.findByRole("button", { name: "Nouvel abonnement" })).toBeInTheDocument()
  })

  it("ne propose rien tant que l'abonnement est actif", async () => {
    mocks.details.mockResolvedValue(dossier("active", "2999-12-31"))
    renderPage()
    fireEvent.click(await screen.findByRole("button", { name: "Voir l’abonnement (test)" }))
    await screen.findByText("Résumé")
    expect(screen.queryByRole("button", { name: "Renouveler l'abonnement" })).toBeNull()
  })

  // Défaut du 05/12 : chaque ligne proposait « Renouveler », que le serveur refusait (409) pour un abonnement
  // annulé ou encore actif. Règle du serveur : seul un abonnement échu et non annulé se renouvelle.
  // Décision du 06/12 : un abonnement encore actif se prolonge (« Prolonger »), au lendemain de son échéance.
  it("la ligne propose Renouveler (échu), Nouvel abonnement (annulé), Prolonger (actif)", async () => {
    const row = (id: string, name: string, status: "active" | "expired" | "cancelled", endsAt: string) => ({
      parent_id: id, full_name: name, phone: `22507000000${id.slice(-2)}`, email: null, access_sent_at: null, created_by: null, created_by_name: null,
      latest_subscription: {
        id: `sub-${id}`, status, starts_at: "2026-01-01", ends_at: endsAt, created_at: "2026-01-01", duration_months: 1, total_amount_fcfa: 500,
        monthly_amount_fcfa: 500, expires_soon: false, days_remaining: status === "active" ? 30 : null, created_by: null, created_by_name: null,
      },
      students: [{ id: `st-${id}`, full_name: "Élève" }],
    })
    mocks.list.mockResolvedValue({
      data: [row("p-01", "Parent Échu", "expired", "2026-03-31"), row("p-02", "Parent Annulé", "cancelled", "2099-03-31"), row("p-03", "Parent Actif", "active", "2099-03-31")],
      pagination: { page: 1, limit: 10, total: 3, totalPages: 1 },
    })
    renderPage()
    const tableRow = async (name: string) => within(await screen.findByRole("row", { name: new RegExp(name) }))

    const expired = await tableRow("Parent Échu")
    expect(expired.getByRole("button", { name: "Renouveler l'abonnement de Parent Échu" })).toBeInTheDocument()
    expect(expired.queryByRole("button", { name: /^Nouvel abonnement/ })).toBeNull()

    const cancelled = await tableRow("Parent Annulé")
    expect(cancelled.queryByRole("button", { name: /^Renouveler/ })).toBeNull()
    expect(cancelled.getByRole("button", { name: "Nouvel abonnement pour Parent Annulé" })).toBeInTheDocument()

    const active = await tableRow("Parent Actif")
    expect(active.queryByRole("button", { name: /^Renouveler/ })).toBeNull()
    expect(active.queryByRole("button", { name: /^Nouvel abonnement/ })).toBeNull()
    expect(active.getByRole("button", { name: "Prolonger l'abonnement de Parent Actif" })).toBeInTheDocument()
    expect(expired.queryByRole("button", { name: /^Prolonger/ })).toBeNull()
    expect(cancelled.queryByRole("button", { name: /^Prolonger/ })).toBeNull()
  })

  it("Prolonger ouvre la fenêtre de prolongation avec les dates de début et de fin calculées par le serveur", async () => {
    mocks.list.mockResolvedValue({
      data: [{
        parent_id: "p-03", full_name: "Parent Actif", phone: "2250700000003", email: null, access_sent_at: null, created_by: null, created_by_name: null,
        latest_subscription: {
          id: "sub-p-03", status: "active", starts_at: "2026-01-01", ends_at: "2099-03-31", created_at: "2026-01-01", duration_months: 1,
          total_amount_fcfa: 500, monthly_amount_fcfa: 500, expires_soon: false, days_remaining: 30, created_by: null, created_by_name: null,
        },
        students: [{ id: "st-1", full_name: "Aya Koné" }],
      }],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })
    mocks.preview.mockReset().mockResolvedValue({
      max_duration_months: 4, school_year_label: "2098-2099", school_year_end_date: "2099-07-31", unit_price_fcfa: 500,
      total_amount_fcfa: 500,
      children: [{
        student_id: "st-1", student_name: "Aya Koné", kind: "extension", current_ends_at: "2099-03-31",
        previous_subscription_id: "sub-actuel", starts_at: "2099-04-01", ends_at: "2099-05-01", max_duration_months: 4,
      }],
    })
    renderPage()
    const row = within(await screen.findByRole("row", { name: /Parent Actif/ }))
    fireEvent.click(row.getByRole("button", { name: "Prolonger l'abonnement de Parent Actif" }))

    const dialog = await screen.findByRole("dialog", { name: "Prolonger l'abonnement" })
    expect(within(dialog).getByText(/le parent reste couvert sans interruption/)).toBeInTheDocument()
    expect(await within(dialog).findByText(/prolongé du 01\/04\/2099 au 01\/05\/2099/)).toBeInTheDocument()
    expect(within(dialog).getByText(/1 à 4, jusqu’à la fin de l’année scolaire/)).toBeInTheDocument()
    expect(mocks.preview).toHaveBeenCalledWith("p-03", 1)
    expect(within(dialog).getByRole("button", { name: "Prolonger" })).toBeEnabled()

    // Anti double paiement : la demande porte l'abonnement montré par l'aperçu.
    mocks.renew.mockReset().mockResolvedValue(undefined)
    fireEvent.click(within(dialog).getByRole("button", { name: "Prolonger" }))
    await waitFor(() => expect(mocks.renew).toHaveBeenCalledWith("p-03", expect.objectContaining({
      duration_months: 1, based_on_subscription_ids: ["sub-actuel"],
    })))
  })
})
