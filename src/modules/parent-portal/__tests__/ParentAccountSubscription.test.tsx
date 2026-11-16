import { render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

const subscriptionMock = vi.hoisted(() => vi.fn())
vi.mock("../parent.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../parent.api")>()),
  getParentSubscriptionStatus: subscriptionMock,
}))

import ParentAccountPage from "../ParentAccountPage"

const offer = { available: true, unit_price_fcfa: 1000, billing: "per_child_per_month" as const }
const renderPage = () =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ParentAccountPage /></QueryClientProvider>)

/** Revue Alertes Parents (14/11) : une ligne d'abonnement par enfant, statut résolu. */
describe("ParentAccountPage - abonnement Alertes Parents", () => {
  it("détaille chaque enfant et le tarif mensuel cumulé", async () => {
    subscriptionMock.mockResolvedValue({
      offer,
      subscription: { status: "active", starts_at: "2026-11-01", ends_at: "2027-02-01", days_remaining: 79, student_count: 2, monthly_amount_fcfa: 2000, total_amount_fcfa: 6000, duration_months: 3, auto_renew_alert: false },
      children: [
        { student_id: "a", student_name: "KONÉ Aya", status: "active", ends_at: "2027-02-01", days_remaining: 79 },
        { student_id: "b", student_name: "KONÉ Koffi", status: "active", ends_at: "2027-02-01", days_remaining: 79 },
      ],
    })
    renderPage()
    expect(await screen.findByText(/2\s000 FCFA \/ mois pour 2 enfants/)).toBeInTheDocument()
    expect(screen.getByRole("list", { name: "Abonnement par enfant" })).toHaveTextContent("KONÉ Koffi")
  })

  it("présente un abonnement échu comme expiré, sans jours restants", async () => {
    subscriptionMock.mockResolvedValue({
      offer,
      subscription: { status: "expired", starts_at: "2026-10-01", ends_at: "2026-11-01", days_remaining: 0, student_count: 1, monthly_amount_fcfa: 1000, total_amount_fcfa: 1000, duration_months: 1, auto_renew_alert: false },
      children: [{ student_id: "a", student_name: "KONÉ Aya", status: "expired", ends_at: "2026-11-01", days_remaining: 0 }],
    })
    renderPage()
    expect(await screen.findByText(/^Expiré le/)).toBeInTheDocument()
    expect(screen.queryByText(/jour\(s\) restant/)).not.toBeInTheDocument()
    expect(screen.getByText(/Vous ne recevez plus les alertes d'absence/)).toBeInTheDocument()
  })
})
