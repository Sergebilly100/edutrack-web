import { fireEvent, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ settings: vi.fn(), list: vi.fn(), details: vi.fn(), creators: vi.fn() }))

vi.mock("@/modules/subscriptions/subscriptions.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/subscriptions/subscriptions.api")>()),
  getSmsFeatureSettings: mocks.settings,
  listSubscriptionParents: mocks.list,
  getParentSubscriptionDetails: mocks.details,
  listSubscriptionCreators: mocks.creators,
}))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }))
vi.mock("@/shared/hooks/useTourGuide", () => ({ useTourGuide: () => ({ run: false, stepIndex: 0, setStepIndex: vi.fn(), markDone: vi.fn() }) }))
vi.mock("@/shared/components/TourGuide", () => ({ TourGuide: () => null }))
vi.mock("../useSubscriptionAvailability", () => ({ useSubscriptionAvailability: () => ({ data: { canSubscribe: true, remainingMonths: 6 } }) }))

import SubscriptionsPage from "../SubscriptionsPage"

const row = (id: string, name: string, status: "active" | "expired" | "cancelled", days: number | null) => ({
  parent_id: id, full_name: name, phone: `22507000000${id.slice(-2)}`, email: null, access_sent_at: null, created_by: null, created_by_name: null,
  latest_subscription: {
    id: `sub-${id}`, status, starts_at: "2026-01-01", ends_at: "2099-03-31", created_at: "2026-01-01", duration_months: 1, total_amount_fcfa: 500,
    monthly_amount_fcfa: 500, expires_soon: false, days_remaining: days, created_by: null, created_by_name: null,
  },
  students: [{ id: `st-${id}`, full_name: "Élève" }],
})

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><SubscriptionsPage /></MemoryRouter>
  </QueryClientProvider>,
)

/** Refonte des abonnements : indicateurs, parents à surveiller, jours restants et dossier en cartes. */
describe("SubscriptionsPage – vue d'ensemble refondue", () => {
  beforeEach(() => {
    mocks.settings.mockReset().mockResolvedValue({ is_enabled: true, monetize_parent_alerts: true, sms_unit_price_fcfa: 500 })
    mocks.creators.mockReset().mockResolvedValue([])
    mocks.details.mockReset()
    mocks.list.mockReset().mockResolvedValue({
      data: [row("p-01", "Parent Bientôt", "active", 5), row("p-02", "Parent Serein", "active", 60), row("p-03", "Parent Échu", "expired", null), row("p-04", "Parent Annulé", "cancelled", null)],
      pagination: { page: 1, limit: 20, total: 4, totalPages: 1 },
    })
  })

  it("compte les parents à surveiller : échus ou expirant sous 7 jours, jamais les annulés ni les sereins", async () => {
    renderPage()
    const kpis = within(await screen.findByRole("region", { name: "Indicateurs" }))
    const card = kpis.getByText("À surveiller").closest("div")!.parentElement!
    expect(card).toHaveTextContent("2")
    expect(card).toHaveClass("bg-warning-tint")
    expect(kpis.getByText("Actifs affichés").closest("div")!.parentElement).toHaveTextContent("2")
    expect(kpis.getByText("Parents inscrits").closest("div")!.parentElement).toHaveTextContent("4")
  })

  it("marque en orange les jours restants à 7 jours et moins", async () => {
    renderPage()
    const soon = within(await screen.findByRole("row", { name: /Parent Bientôt/ }))
    expect(soon.getByText("5 jour(s)")).toHaveClass("bg-warning-tint")
    const calm = within(screen.getByRole("row", { name: /Parent Serein/ }))
    expect(calm.getByText("60 jour(s)")).toHaveClass("bg-neutral-soft")
  })

  it("le dossier résume les abonnements en trois cartes", async () => {
    mocks.details.mockResolvedValue({
      parent: { id: "p-01", full_name: "Parent Bientôt", phone: "2250700000001", email: null },
      subscriptions: [{
        id: "s1", status: "active", starts_at: "2026-01-01", ends_at: "2099-03-31", created_at: "2026-01-01T10:00:00.000Z", duration_months: 3,
        total_amount_fcfa: 3000, created_by_name: "Direction", cancelled_at: null, cancelled_by_name: null, students: [], payments: [],
      }],
    })
    renderPage()
    fireEvent.click(within(await screen.findByRole("row", { name: /Parent Bientôt/ })).getByRole("button", { name: "Voir dossier" }))
    const dialog = await screen.findByRole("dialog", { name: "Dossier abonnement parent" })
    const summary = within(await within(dialog).findByRole("region", { name: "Résumé" }))
    expect(summary.getByText("Abonnements actifs").closest("div")!.parentElement).toHaveTextContent("1")
    expect(summary.getByText("Montant cumulé").closest("div")!.parentElement).toHaveTextContent(/3\s000 FCFA/)
  })
})
