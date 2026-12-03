import { act, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"

const { loginMock, resolveHomeMock } = vi.hoisted(() => ({ loginMock: vi.fn(), resolveHomeMock: vi.fn() }))

vi.mock("@/modules/auth/auth.api", async () => ({
  ...(await vi.importActual<typeof import("@/modules/auth/auth.api")>("@/modules/auth/auth.api")),
  login: loginMock,
}))
vi.mock("@/modules/onboarding/onboarding.api", async () => ({
  ...(await vi.importActual<typeof import("@/modules/onboarding/onboarding.api")>("@/modules/onboarding/onboarding.api")),
  resolveDirectorHomeRoute: resolveHomeMock,
}))
vi.mock("@/shared/hooks/usePermissions", () => ({
  usePermissions: () => ({ refreshPermissions: () => Promise.resolve() }),
}))

import { LoginRoute } from "@/App"
import { useAuthStore } from "@/shared/store/auth.store"

const visited: string[] = []

function LocationLog() {
  visited.push(useLocation().pathname)
  return null
}

describe("connexion du directeur d'une école à configurer", () => {
  afterEach(() => useAuthStore.setState({ user: null, accessToken: null, permissions: [] }))

  it("passe de la connexion à la présentation sans afficher le tableau de bord entre les deux", async () => {
    let chooseHome: (path: string) => void = () => undefined
    resolveHomeMock.mockReturnValue(new Promise<string>((resolve) => { chooseHome = resolve }))
    loginMock.mockResolvedValue({
      accessToken: "a.b.c",
      user: { id: "d1", role: "director", name: "Awa Koné", phone: null, email: null, profilePhotoUrl: null },
    })

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LocationLog />
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/dashboard" element={<p>Tableau de bord</p>} />
          <Route path="/bienvenue" element={<p>Présentation</p>} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(await screen.findByRole("textbox", { name: /identifiant/i }), { target: { value: "direction" } })
    fireEvent.change(document.getElementById("password")!, { target: { value: "x" } })
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: /se connecter/i }).closest("form")!)
    })

    // L'utilisateur est connecté mais la destination n'est pas encore connue : on reste sur la connexion.
    expect(useAuthStore.getState().user?.role).toBe("director")
    expect(screen.getByRole("button", { name: /connexion/i })).toBeDisabled()

    await act(async () => chooseHome("/bienvenue"))

    expect(await screen.findByText("Présentation")).toBeInTheDocument()
    expect(visited).not.toContain("/dashboard")
  })
})
