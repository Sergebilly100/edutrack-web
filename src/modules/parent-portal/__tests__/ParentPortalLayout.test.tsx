import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  user: {
    id: "parent-one",
    role: "parent" as const,
    phone: "2250700000000",
    studentIds: ["student-one"],
    mustChangePassword: false,
  },
  logout: vi.fn(),
  logoutRequest: vi.fn(async () => undefined),
}))

vi.mock("@/modules/auth/auth.api", () => ({ logout: mocks.logoutRequest }))

vi.mock("../parent-auth.store", () => ({
  useParentAuthStore: (selector: (state: { user: typeof mocks.user; logout: typeof mocks.logout }) => unknown) =>
    selector({ user: mocks.user, logout: mocks.logout }),
}))
vi.mock("@/modules/parent-portal/parent.api", () => ({
  fetchParentSchoolInfo: vi.fn().mockResolvedValue({ name: "École" }),
  listParentNotifications: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0 }),
  markParentNotificationRead: vi.fn(),
  markAllParentNotificationsRead: vi.fn(),
}))
vi.mock("@/shared/hooks/useTheme", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }),
}))
vi.mock("@/shared/components/TourGuide", () => ({ TourGuide: () => null }))
vi.mock("@/shared/hooks/useTourGuide", () => ({
  useTourGuide: () => ({
    run: false,
    stepIndex: 0,
    setStepIndex: vi.fn(),
    markDone: vi.fn(),
    restart: vi.fn(),
  }),
}))

import ParentPortalLayout from "../ParentPortalLayout"

beforeEach(() => {
  sessionStorage.clear()
  mocks.logout.mockClear()
  mocks.logoutRequest.mockClear()
})

it("garde cinq entrées parent et rend Notes actif sans entrée Paiements", () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/parent/grades"]}>
        <Routes>
          <Route path="/parent" element={<ParentPortalLayout />}>
            <Route path="grades" element={<p>Page notes</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

  try {
    const navigation = screen.getByRole("navigation", { name: "Navigation principale" })
    expect(navigation.querySelectorAll("a")).toHaveLength(5)
    expect(screen.getByRole("link", { name: "Notes" })).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("link", { name: "Accueil" })).toHaveAttribute("href", "/parent/dashboard")
    expect(screen.getByRole("link", { name: "Absences" })).toHaveAttribute("href", "/parent/absences")
    expect(screen.getByRole("link", { name: "EDT" })).toHaveAttribute("href", "/parent/schedule")
    expect(screen.getByRole("link", { name: "Compte" })).toHaveAttribute("href", "/parent/account")
    expect(screen.queryByRole("link", { name: "Paiements" })).not.toBeInTheDocument()
    expect(screen.getByText("Page notes")).toBeInTheDocument()
    // La cloche est un bouton (fenêtre), plus un lien vers une page : elle reste accessible sur toutes les pages.
    expect(screen.getByRole("button", { name: "Voir les notifications" })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /notifications/i })).not.toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

const renderLayout = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/parent/grades"]}>
        <Routes>
          <Route path="/parent" element={<ParentPortalLayout />}>
            <Route path="grades" element={<p>Page notes</p>} />
          </Route>
          <Route path="/parent/login" element={<p>Page connexion</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it("demande confirmation avant de déconnecter le parent", () => {
  const view = renderLayout()
  try {
    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }))

    expect(screen.getByRole("alertdialog")).toHaveTextContent("Se déconnecter ?")
    expect(mocks.logoutRequest).not.toHaveBeenCalled()
    expect(mocks.logout).not.toHaveBeenCalled()
  } finally {
    view.unmount()
  }
})

it("Annuler garde le parent connecté", async () => {
  const view = renderLayout()
  try {
    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }))
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument())
    expect(mocks.logoutRequest).not.toHaveBeenCalled()
    expect(mocks.logout).not.toHaveBeenCalled()
    expect(screen.getByText("Page notes")).toBeInTheDocument()
  } finally {
    view.unmount()
  }
})

it("confirmer déconnecte le parent et l'envoie sur la page de connexion", async () => {
  const view = renderLayout()
  try {
    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }))
    const dialog = screen.getByRole("alertdialog")
    const confirm = Array.from(dialog.querySelectorAll("button")).find((node) => node.textContent === "Se déconnecter")
    fireEvent.click(confirm as HTMLElement)

    await waitFor(() => expect(mocks.logoutRequest).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1))
    expect(await screen.findByText("Page connexion")).toBeInTheDocument()
  } finally {
    view.unmount()
  }
})
