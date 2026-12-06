import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/modules/dashboard/action-badges", () => ({ useActionBadges: () => ({ byHref: {}, detailsByHref: {}, bySettingsTab: {}, detailsBySettingsTab: {}, detailsByPageTab: {} }) }))

import { NavViewTabs } from "../NavViewTabs"
import { useAuthStore } from "@/shared/store/auth.store"

type User = NonNullable<ReturnType<typeof useAuthStore.getState>["user"]>

function Where() {
  const location = useLocation()
  return <p data-testid="where">{location.pathname}{location.search}</p>
}

const mount = (role: string, permissions: string[], path: string, searchFor?: (href: string) => string) => {
  useAuthStore.setState({ user: { id: "u", role, schemaName: "s", tenantId: "t" } as unknown as User, permissions: permissions as never })
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="*" element={<><NavViewTabs searchFor={searchFor} /><Where /></>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("onglets des pages regroupées sous une entrée de menu", () => {
  beforeEach(() => useAuthStore.setState({ user: null, permissions: [] }))

  it("affiche les vues permises et change de page en gardant le paramètre demandé", () => {
    mount("staff", ["payments.view"], "/finance/journal", (href) => `?schoolYearId=y1&to=${encodeURIComponent(href)}`)
    expect(screen.getByRole("tablist", { name: "Caisse et reçus" })).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "Journal de caisse" })).toHaveAttribute("aria-selected", "true")
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Historique & reçus" }))
    expect(screen.getByTestId("where")).toHaveTextContent("/finance/history?schoolYearId=y1")
  })

  it("n'affiche rien quand une seule vue est permise", () => {
    mount("staff", ["subscriptions.revenue"], "/subscriptions/revenue")
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument()
  })

  it("n'affiche rien sur une sous-page ni sur une page sans regroupement", () => {
    mount("director", [], "/finance/history/eleve-1")
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument()
  })

  it("le directeur voit les deux onglets d'Abonnements parents", () => {
    mount("director", [], "/subscriptions")
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Abonnements", "Revenus"])
  })
})
