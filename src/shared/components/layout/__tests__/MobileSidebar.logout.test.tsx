import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/shared/store/auth.store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/store/auth.store")>()
  const state = { user: { id: "u1", role: "director", name: "Directeur", permissions: [] }, logout: vi.fn() }
  return { ...actual, useAuthStore: Object.assign((selector?: (value: unknown) => unknown) => (selector ? selector(state) : state), { getState: () => state }) }
})
vi.mock("@/modules/auth/auth.api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/auth/auth.api")>()
  return { ...actual, logout: vi.fn().mockResolvedValue(undefined) }
})
vi.mock("@/shared/components/layout/NotificationButton", () => ({ NotificationButton: () => null }))
vi.mock("@/shared/hooks/useTheme", () => ({ useTheme: () => ({ theme: "light", setTheme: vi.fn(), resolvedTheme: "light" }) }))
vi.mock("@/shared/components/OfflineQueueBadge", () => ({ OfflineQueueBadge: () => null }))
vi.mock("@/modules/dashboard/action-badges", () => ({ useActionBadges: () => ({ byHref: {}, detailsByHref: {} }) }))
vi.mock("@/modules/class-decisions/useEndOfYearReviewStatus", () => ({ useEndOfYearReviewStatus: () => ({ data: undefined }) }))

import { MobileSidebar } from "../Sidebar"
import { useSidebarStore } from "@/shared/store/sidebar.store"

// Audit UI du 06/12 (1.1) : après « Se déconnecter » depuis le tiroir mobile du directeur, le <body> gardait
// `pointer-events: none` et la page de connexion ne recevait plus aucun clic jusqu'au rechargement.
describe("MobileSidebar – déconnexion", () => {
  it("rend la page de connexion cliquable et referme le tiroir", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<MobileSidebar />} />
            <Route path="/login" element={<p>Page de connexion</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    act(() => useSidebarStore.getState().setMobileOpen(true))
    fireEvent.keyDown(screen.getByRole("button", { name: /Directeur/ }), { key: "Enter" })
    fireEvent.click(await screen.findByRole("menuitem", { name: /Se déconnecter/ }))
    // Confirmation, comme dans les espaces professeur et parent (audit 3.9).
    const confirm = await screen.findByRole("alertdialog", { name: "Se déconnecter ?" })
    fireEvent.click(within(confirm).getByRole("button", { name: "Se déconnecter" }))

    await screen.findByText("Page de connexion")
    await waitFor(() => expect(document.body.style.pointerEvents).not.toBe("none"))
    expect(useSidebarStore.getState().mobileOpen).toBe(false)
  })
})
