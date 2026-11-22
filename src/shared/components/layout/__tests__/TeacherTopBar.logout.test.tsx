import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("idb-keyval", () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => {}),
  del: vi.fn(async () => {}),
}))

const mocks = vi.hoisted(() => ({ logout: vi.fn(async () => undefined) }))
vi.mock("@/modules/auth/auth.api", () => ({ logout: mocks.logout }))
vi.mock("@/shared/components/OfflineQueueBadge", () => ({ OfflineQueueBadge: () => null }))
vi.mock("@/shared/components/ThemeToggle", () => ({ ThemeToggle: () => null }))

import { TeacherTopBar } from "@/shared/components/layout/TeacherTopBar"
import { useAuthStore } from "@/shared/store/auth.store"
import { useOfflineStore } from "@/shared/store/offline.store"

const renderBar = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TeacherTopBar />
    </QueryClientProvider>,
  )

describe("TeacherTopBar — confirmation de déconnexion", () => {
  beforeEach(() => {
    mocks.logout.mockClear()
    useOfflineStore.setState({ queue: [], _hasHydrated: true })
    useAuthStore.setState({
      user: {
        id: "teacher-1", name: "Mariam Coulibaly", role: "teacher", phone: null,
        email: "mariam@example.com", profilePhotoUrl: null, mustChangePassword: false,
        tenantId: "tenant-1", schemaName: "school_test", plan: "standard",
      },
      permissions: [], accessToken: "token",
    })
  })

  it("demande confirmation au clic, sans déconnecter tant qu'on n'a pas confirmé", () => {
    renderBar()

    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }))

    expect(screen.getByRole("alertdialog")).toHaveTextContent("Se déconnecter ?")
    expect(mocks.logout).not.toHaveBeenCalled()
    expect(useAuthStore.getState().user).not.toBeNull()
  })

  it("Annuler ferme le dialog et garde la session", async () => {
    renderBar()

    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }))
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument())
    expect(mocks.logout).not.toHaveBeenCalled()
    expect(useAuthStore.getState().user).not.toBeNull()
  })

  it("confirmer déconnecte le prof", async () => {
    renderBar()

    fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" }))
    fireEvent.click(within_dialog_confirm())

    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(useAuthStore.getState().user).toBeNull())
  })
})

// Le bouton de la barre et celui du dialog portent le même libellé : on cible celui du dialog.
function within_dialog_confirm(): HTMLElement {
  const dialog = screen.getByRole("alertdialog")
  const button = Array.from(dialog.querySelectorAll("button")).find((node) => node.textContent === "Se déconnecter")
  if (!button) throw new Error("bouton de confirmation introuvable")
  return button
}
