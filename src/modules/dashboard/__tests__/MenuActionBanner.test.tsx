import { render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  getItems: vi.fn(),
  pendingCount: vi.fn(),
}))

vi.mock("@/modules/dashboard/dashboard.api", () => ({ getDashboardActionItems: mocks.getItems }))
vi.mock("@/modules/validations/validations.api", () => ({ getPendingValidationCount: mocks.pendingCount }))
vi.mock("@/modules/academic/academic.api", () => ({ fetchConductDecisionWorkspace: vi.fn().mockResolvedValue({ decisionScopes: [] }) }))

import { MenuActionBanner } from "@/modules/dashboard/MenuActionBanner"
import { useAuthStore } from "@/shared/store/auth.store"

const renderAt = (path: string) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[path]}><MenuActionBanner /></MemoryRouter>
  </QueryClientProvider>,
)

describe("MenuActionBanner", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ user: { role: "director" } as never })
    mocks.getItems.mockResolvedValue([
      { id: "a1", type: "report_cards_blocked", referenceId: "c1", priority: "medium", message: "En 6e A (T1), 2 matières non validées.", generatedAt: null },
    ])
    mocks.pendingCount.mockResolvedValue({ total: 3 })
  })

  it("explique la pastille du menu Bulletins et dit quoi faire", async () => {
    renderAt("/academic/report-cards")
    const banner = await screen.findByTestId("menu-action-banner")
    expect(banner).toHaveTextContent("1 action attendue dans « Bulletins »")
    expect(banner).toHaveTextContent("En 6e A (T1), 2 matières non validées.")
    expect(banner).toHaveTextContent("Elle disparaît dès que c’est fait")
  })

  it("explique la pastille des validations horaires avec le nombre de décisions", async () => {
    renderAt("/validations")
    expect(await screen.findByTestId("menu-action-banner")).toHaveTextContent("3 pointages de professeurs attendent votre décision")
  })

  it.each(["/academic/school-years", "/academic/levels", "/academic/subjects", "/academic/classes"])("explique la pastille de « Structure scolaire » sur l’onglet %s", async (path) => {
    mocks.getItems.mockResolvedValue([
      { id: "a2", type: "config_calendar_dates", referenceId: null, priority: "medium", message: "Vérifiez les dates.", generatedAt: null },
      { id: "a3", type: "config_levels", referenceId: null, priority: "high", message: "Aucun niveau n’est configuré.", generatedAt: null },
    ])
    renderAt(path)
    const banner = await screen.findByTestId("menu-action-banner")
    expect(banner).toHaveTextContent("2 actions attendues dans « Structure scolaire »")
    expect(banner).toHaveTextContent("Vérifiez les dates.")
  })

  it("n'affiche rien sur une page sans pastille", () => {
    renderAt("/students")
    expect(screen.queryByTestId("menu-action-banner")).not.toBeInTheDocument()
    expect(mocks.pendingCount).not.toHaveBeenCalled()
  })

  it("dans les paramètres, nomme l'onglet de chaque action et y mène", async () => {
    mocks.getItems.mockResolvedValue([
      { id: "a4", type: "config_staff_accounts", referenceId: null, priority: "medium", message: "Aucun compte du personnel.", generatedAt: null },
    ])
    renderAt("/settings?tab=general")
    const link = await screen.findByRole("link", { name: /Onglet « Personnel »/ })
    expect(link).toHaveTextContent("Aucun compte du personnel.")
    expect(link).toHaveAttribute("href", "/settings?tab=personnel")
    expect(screen.getByTestId("menu-action-banner")).toHaveTextContent("1 action attendue dans « Paramètres")
  })

  it("n'affiche rien pour un professeur", () => {
    useAuthStore.setState({ user: { role: "teacher" } as never })
    renderAt("/academic/report-cards")
    expect(screen.queryByTestId("menu-action-banner")).not.toBeInTheDocument()
  })
})
