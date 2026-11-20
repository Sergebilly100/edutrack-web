import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const toastMock = vi.fn()
vi.mock("@/components/ui/use-toast", () => ({ toast: (...args: unknown[]) => toastMock(...args), useToast: () => ({ toast: toastMock }) }))

import { PermissionRoute } from "@/App"
import { useAuthStore } from "@/shared/store/auth.store"

type User = NonNullable<ReturnType<typeof useAuthStore.getState>["user"]>

const mount = (role: string, permissions: string[]) => {
  useAuthStore.setState({ user: { id: "u", role, schemaName: "s", tenantId: "t" } as unknown as User, permissions: permissions as never })
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/salaries"]}>
        <Routes>
          <Route path="/salaries" element={<PermissionRoute href="/salaries" element={<p>Page salaires</p>} />} />
          <Route path="*" element={<p>Redirigé</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("adresse interdite : l'utilisateur est prévenu (M-13)", () => {
  beforeEach(() => {
    toastMock.mockClear()
    useAuthStore.setState({ user: null, permissions: [] })
  })

  it("un staff sans la permission est redirigé avec un message « pas accès »", () => {
    mount("staff", ["students.view"])
    expect(screen.getByText("Redirigé")).toBeInTheDocument()
    expect(toastMock).toHaveBeenCalledTimes(1)
    expect(toastMock.mock.calls[0]![0]).toMatchObject({ title: expect.stringMatching(/accès/i) })
  })

  it("aucun message quand l'accès est autorisé", () => {
    mount("director", [])
    expect(screen.getByText("Page salaires")).toBeInTheDocument()
    expect(toastMock).not.toHaveBeenCalled()
  })
})
