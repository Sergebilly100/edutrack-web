import { fireEvent, render, screen, waitFor } from "@testing-library/react"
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

const parent = (id: string, fullName: string) => ({
  parent_id: id, full_name: fullName, phone: `2250700000${id.length}`, email: null, access_sent_at: null, created_by: null, created_by_name: null,
  latest_subscription: {
    id: `sub-${id}`, status: "expired", starts_at: "2026-01-01", ends_at: "2026-03-31", created_at: "2026-01-01T08:00:00Z", duration_months: 3,
    total_amount_fcfa: 1500, monthly_amount_fcfa: 500, expires_soon: false, days_remaining: 0, created_by: null, created_by_name: null,
  },
  students: [],
})
const list = (items: ReturnType<typeof parent>[]) => ({ data: items, pagination: { page: 1, limit: 10, total: items.length, totalPages: 1 } })

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><SubscriptionsPage /></MemoryRouter>
  </QueryClientProvider>,
)

describe("SubscriptionsPage – changement de recherche ou de filtre", () => {
  beforeEach(() => {
    mocks.settings.mockReset().mockResolvedValue({ is_enabled: true, monetize_parent_alerts: true, sms_unit_price_fcfa: 500 })
    mocks.creators.mockReset().mockResolvedValue([])
    mocks.details.mockReset().mockResolvedValue({ parent: parent("a", "Parent Koné"), subscriptions: [] })
  })

  it("garde la liste précédente (atténuée, sans « recherche en cours » seul) pendant la requête de la nouvelle recherche", async () => {
    let release: (value: ReturnType<typeof list>) => void = () => undefined
    mocks.list
      .mockResolvedValueOnce(list([parent("a", "Parent Koné")]))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    renderPage()
    expect((await screen.findAllByText("Parent Koné")).length).toBeGreaterThan(0)

    fireEvent.change(screen.getByPlaceholderText("Nom du parent ou téléphone"), { target: { value: "Yao" } })

    await waitFor(() => expect(document.querySelector('[data-tour="subscriptions-table"]')).toHaveAttribute("aria-busy", "true"))
    expect(screen.getAllByText("Parent Koné").length).toBeGreaterThan(0)
    expect(screen.queryByText("Aucun parent trouvé")).not.toBeInTheDocument()
    expect(screen.queryByText("Recherche des abonnements parents…")).not.toBeInTheDocument()

    release(list([parent("b", "Parent Yao")]))
    expect((await screen.findAllByText("Parent Yao")).length).toBeGreaterThan(0)
    await waitFor(() => expect(document.querySelector('[data-tour="subscriptions-table"]')).toHaveAttribute("aria-busy", "false"))
  })

  it("garde : le dossier d'un parent de l'ancienne recherche ne s'ouvre pas tant que la nouvelle n'est pas arrivée", async () => {
    mocks.list
      .mockResolvedValueOnce(list([parent("a", "Parent Koné")]))
      .mockImplementationOnce(() => new Promise(() => undefined))
    renderPage()
    expect((await screen.findAllByText("Parent Koné")).length).toBeGreaterThan(0)

    fireEvent.change(screen.getByPlaceholderText("Nom du parent ou téléphone"), { target: { value: "Yao" } })
    await waitFor(() => expect(document.querySelector('[data-tour="subscriptions-table"]')).toHaveAttribute("aria-busy", "true"))
    fireEvent.click(screen.getAllByRole("button", { name: "Voir dossier" })[0]!)

    expect(screen.queryByText("Dossier abonnement parent")).not.toBeInTheDocument()
    expect(mocks.details).not.toHaveBeenCalled()
  })
})
