import { act, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/shared/store/auth.store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/store/auth.store")>()
  const state = { user: { id: "u1", role: "director", name: "Directeur", permissions: [] }, logout: vi.fn() }
  return { ...actual, useAuthStore: Object.assign((selector?: (value: unknown) => unknown) => (selector ? selector(state) : state), { getState: () => state }) }
})
vi.mock("@/shared/components/layout/NotificationButton", () => ({ NotificationButton: () => null }))
vi.mock("@/shared/hooks/useTheme", () => ({ useTheme: () => ({ theme: "light", setTheme: vi.fn(), resolvedTheme: "light" }) }))
vi.mock("@/shared/components/OfflineQueueBadge", () => ({ OfflineQueueBadge: () => null }))
vi.mock("@/modules/dashboard/action-badges", () => ({ useActionBadges: () => ({ byHref: {}, detailsByHref: {} }) }))
vi.mock("@/modules/class-decisions/useEndOfYearReviewStatus", () => ({ useEndOfYearReviewStatus: () => ({ data: undefined }) }))

import { MobileSidebar } from "../Sidebar"
import { useSidebarStore } from "@/shared/store/sidebar.store"

// Défaut du 05/12 : toucher dans le tiroir mobile le lien de la page déjà ouverte laissait le tiroir ouvert
// (il ne se fermait qu'au changement d'adresse).
describe("MobileSidebar – fermeture au clic", () => {
  it("se ferme quand on touche le lien de la page courante", () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/dashboard"]}><MobileSidebar /></MemoryRouter>
      </QueryClientProvider>,
    )
    // Le tiroir se ferme au montage (changement d'adresse) : on l'ouvre ensuite, comme le bouton du bandeau.
    act(() => useSidebarStore.getState().setMobileOpen(true))
    const current = screen.getAllByRole("link").find((link) => link.getAttribute("href") === "/dashboard")
    expect(current).toBeDefined()
    fireEvent.click(current!)
    expect(useSidebarStore.getState().mobileOpen).toBe(false)
  })
})
