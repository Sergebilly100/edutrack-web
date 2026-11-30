import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, describe, expect, it } from "vitest"

import { TeacherShellOnce, TeacherSpaceLayout } from "@/App"
import { ThemeProvider } from "@/shared/providers/ThemeProvider"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useAuthStore, type AuthUser } from "@/shared/store/auth.store"

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
})

const teacher: AuthUser = {
  id: "teacher-1", name: "Awa Koné", role: "teacher", phone: null, email: null, profilePhotoUrl: null,
  mustChangePassword: false, tenantId: "tenant-1", schemaName: "school-demo", plan: "pro",
}

const renderTeacherSpace = () => {
  useAuthStore.setState({ user: teacher, permissions: [], isSessionRestored: true })
  return render(
    <TooltipProvider>
      <ThemeProvider>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={["/attendance"]}>
            <Routes>
              <Route element={<TeacherSpaceLayout />}>
                <Route path="/attendance" element={<TeacherShellOnce element={<p>Écran pointage</p>} />} />
                <Route path="/account" element={<TeacherShellOnce element={<p>Écran compte</p>} />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>
    </TooltipProvider>,
  )
}

describe("espace professeur – menu du bas", () => {
  afterEach(() => useAuthStore.setState({ user: null, permissions: [], isSessionRestored: false }))

  it("garde le même shell (barre du bas comprise) d'un onglet à l'autre au lieu de le reconstruire", () => {
    renderTeacherSpace()
    const navBefore = screen.getByRole("navigation", { name: "Navigation professeur mobile" })
    expect(screen.getByText("Écran pointage")).toBeInTheDocument()

    fireEvent.click(within(navBefore).getByRole("link", { name: "Compte" }))

    expect(screen.getByText("Écran compte")).toBeInTheDocument()
    expect(screen.queryByText("Écran pointage")).not.toBeInTheDocument()
    // Même nœud DOM : le shell n'a pas été démonté puis remonté (pas de clignotement du bandeau, de la cloche ni de la barre).
    expect(screen.getByRole("navigation", { name: "Navigation professeur mobile" })).toBe(navBefore)
    expect(screen.getAllByRole("navigation", { name: "Navigation professeur mobile" })).toHaveLength(1)
  })
})
