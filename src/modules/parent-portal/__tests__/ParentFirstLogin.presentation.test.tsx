import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { changeMock } = vi.hoisted(() => ({ changeMock: vi.fn() }))

vi.mock("@/modules/auth/auth.api", () => ({ logout: vi.fn() }))
vi.mock("@/modules/parent-portal/parent.api", () => ({
  changeParentPassword: changeMock,
  fetchParentSchoolInfo: vi.fn().mockResolvedValue({ name: "École" }),
  listParentNotifications: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0 }),
  markParentNotificationRead: vi.fn(),
  markAllParentNotificationsRead: vi.fn(),
}))
vi.mock("@/shared/hooks/useTheme", () => ({ useTheme: () => ({ theme: "light", resolvedTheme: "light", setTheme: vi.fn() }) }))
vi.mock("@/shared/components/TourGuide", () => ({ TourGuide: () => null }))
vi.mock("@/shared/hooks/useTourGuide", () => ({ useTourGuide: () => ({ run: false, stepIndex: 0, setStepIndex: vi.fn(), markDone: vi.fn(), restart: vi.fn() }) }))

import ParentFirstLoginPasswordPage from "@/modules/parent-portal/ParentFirstLoginPasswordPage"
import ParentPortalLayout from "@/modules/parent-portal/ParentPortalLayout"
import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"

const parent = (mustChangePassword: boolean) => ({
  id: "p1", role: "parent" as const, phone: "2250700000000", fullName: "Parent Koné", studentIds: ["s1"], mustChangePassword,
})

const mount = (entry: string) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/parent" element={<ParentPortalLayout />}>
          <Route path="first-login-password" element={<ParentFirstLoginPasswordPage />} />
          <Route path="dashboard" element={<p>Accueil parent</p>} />
        </Route>
        <Route path="/parent/bienvenue" element={<p>Présentation parent</p>} />
        <Route path="/parent/presentation" element={<p>Présentation revue</p>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
)



describe("parent : premier mot de passe et présentation", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    changeMock.mockResolvedValue(undefined)
  })

  it("le premier mot de passe mène à la présentation, sans être doublé par l’accueil", async () => {
    useParentAuthStore.setState({ user: parent(true) })
    const view = mount("/parent/first-login-password")
    const inputs = view.container.querySelectorAll("input")
    fireEvent.change(inputs[0], { target: { value: "Temp1234" } })
    fireEvent.change(inputs[1], { target: { value: "Nouveau123" } })
    fireEvent.change(inputs[2], { target: { value: "Nouveau123" } })
    fireEvent.submit(inputs[0].closest("form")!)
    expect(await screen.findByText("Présentation parent")).toBeInTheDocument()
    expect(useParentAuthStore.getState().user?.mustChangePassword).toBe(false)
  })

  it("sans mot de passe à changer, la page renvoie à l’accueil", () => {
    useParentAuthStore.setState({ user: parent(false) })
    mount("/parent/first-login-password")
    expect(screen.getByText("Accueil parent")).toBeInTheDocument()
  })

  it("« Revoir la présentation » est dans le menu du profil", () => {
    useParentAuthStore.setState({ user: parent(false) })
    mount("/parent/dashboard")
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu du profil" }))
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Revoir la présentation" }))
    expect(screen.getByText("Présentation revue")).toBeInTheDocument()
  })
})
