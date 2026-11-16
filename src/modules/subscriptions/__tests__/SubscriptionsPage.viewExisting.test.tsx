import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  settings: vi.fn(),
  list: vi.fn(),
  details: vi.fn(),
  creators: vi.fn(),
}))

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
    expect(screen.getByText(/Parent Coulibaly · 2250700000010/)).toBeInTheDocument()
    await waitFor(() => expect(mocks.details).toHaveBeenCalledWith("parent-9"))
  })
})
