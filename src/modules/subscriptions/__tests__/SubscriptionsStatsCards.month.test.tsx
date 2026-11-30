import { render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

const getStats = vi.hoisted(() => vi.fn())
vi.mock("../subscriptions.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../subscriptions.api")>()),
  getSubscriptionsRevenueStats: getStats,
}))

import { SubscriptionsStatsCards } from "../components/SubscriptionsStatsCards"

const stats = (collectedAmount: number) => ({
  collectedAmount, activeSubscribers: 3, newSubscribers: 1, collectionRate: 90, expectedAmount: collectedAmount,
  schoolGain: collectedAmount * 0.8, edutrackCommission: collectedAmount * 0.2, commissionPaid: 0, commissionRate: 20,
  remainingToReverse: 0, nextReverseDate: null, isReverseOverdue: false, overdueMonths: [],
})

describe("SubscriptionsStatsCards – changement de mois", () => {
  it("garde les cartes du mois précédent (atténuées, sans squelette) pendant le chargement du mois suivant", async () => {
    let release: (value: ReturnType<typeof stats>) => void = () => undefined
    getStats
      .mockResolvedValueOnce(stats(10000))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = (month: string) => <QueryClientProvider client={client}><SubscriptionsStatsCards month={month} /></QueryClientProvider>
    const { rerender } = render(view("2026-10"))
    expect(await screen.findByText("Montant encaissé ce mois")).toBeInTheDocument()
    expect(document.querySelector('[aria-busy="true"]')).toBeNull()

    rerender(view("2026-11"))

    // Pendant l'attente : les cartes restent, la zone est occupée, aucun squelette ni « données non disponibles ».
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getByText("Montant encaissé ce mois")).toBeInTheDocument()
    expect(screen.queryByText("Données non disponibles")).not.toBeInTheDocument()
    expect(document.querySelector('[data-slot="skeleton"], .animate-pulse')).toBeNull()

    release(stats(25000))
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
    expect(screen.getAllByText(/25\s?000/).length).toBeGreaterThan(0)
  })
})
