import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const permissions = vi.hoisted(() => new Set(["salary.view", "salary.mark_paid", "salary.compute", "salary.export"]))
const stale = vi.hoisted(() => ({ value: false }))
const computeMock = vi.hoisted(() => vi.fn())
const item = (id: string, type: "vacataire" | "permanent") => ({
  needsRecalculation: stale.value,
  teacherId: id, teacherName: `Prof ${id}`, teacherType: type, hoursPlanned: 10, hoursDone: 8, hourlyRate: 3500,
  totalFcfa: 28000, amountAlreadyPaid: 0, status: "pending", salaryRecordId: `rec-${id}`, isPartiallyPaid: false, paidAt: null,
})

vi.mock("@/modules/salaries/components/SalariesStatsCards", () => ({ SalariesStatsCards: () => null }))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (key: string) => permissions.has(key) }) }))
vi.mock("@/modules/salaries/salaries.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/salaries/salaries.api")>()),
  getSalarySummary: vi.fn(async () => ({ month: "2026-11", items: [item("v1", "vacataire"), item("p1", "permanent")] })),
  computeSalaries: computeMock,
  getSalaryUnpaidAlerts: vi.fn(async () => ({ months: [], totalRemainingFcfa: 0 })),
  getSalariesStats: vi.fn(async () => ({})),
}))

import SalariesPage from "../SalariesPage"

// Radix active l'onglet sur mousedown (bouton gauche), pas sur click.
const openTab = (testId: string) => fireEvent.mouseDown(screen.getByTestId(testId), { button: 0, ctrlKey: false })

describe("SalariesPage – sélection groupée", () => {
  it("affiche les cases à cocher des tableaux vacataires et permanents", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><SalariesPage /></MemoryRouter></QueryClientProvider>)
    await waitFor(() => expect(screen.getByLabelText("Tout sélectionner")).toBeInTheDocument())
    expect(screen.getByLabelText("Sélectionner Prof v1")).toBeInTheDocument()
    openTab("salaries-tab-permanent")
    expect(await screen.findByLabelText("Tout sélectionner (permanents)")).toBeInTheDocument()
    expect(screen.getByLabelText("Sélectionner Prof p1")).toBeInTheDocument()
  })
})

const renderPageEarly = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><SalariesPage /></MemoryRouter></QueryClientProvider>)

describe("SalariesPage – paiement groupé exclusif", () => {
  beforeEach(() => { stale.value = false })

  it("changer d'onglet annule la sélection : une seule barre et une seule fenêtre", async () => {
    renderPageEarly()
    fireEvent.click(await screen.findByLabelText("Tout sélectionner"))
    expect(screen.getAllByRole("button", { name: /Marquer payés/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole("button", { name: /Marquer payés \(1 vacataire\)/ }))
    expect(screen.getAllByRole("dialog")).toHaveLength(1)
    fireEvent.keyDown(document, { key: "Escape" })
    fireEvent.click(screen.getByLabelText("Tout sélectionner"))
    // Changer d'onglet annule la sélection de l'onglet quitté.
    openTab("salaries-tab-permanent")
    fireEvent.click(await screen.findByLabelText("Tout sélectionner (permanents)"))
    expect(screen.queryByRole("button", { name: /vacataire\)/ })).toBeNull()
    openTab("salaries-tab-vacataire")
    expect(await screen.findByLabelText("Sélectionner Prof v1")).toHaveAttribute("data-state", "unchecked")
    openTab("salaries-tab-permanent")
    fireEvent.click(await screen.findByLabelText("Tout sélectionner (permanents)"))
    const pay = screen.getAllByRole("button", { name: /Marquer payés/ })
    expect(pay).toHaveLength(1)
    fireEvent.click(pay[0])
    expect(screen.getAllByRole("dialog")).toHaveLength(1)
    expect(screen.getByText("Confirmer le paiement groupé (permanents)")).toBeInTheDocument()
  })
})

const renderPage = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><SalariesPage /></MemoryRouter></QueryClientProvider>)

describe("SalariesPage – recalcul nécessaire", () => {
  beforeEach(() => {
    computeMock.mockReset()
    computeMock.mockResolvedValue({ month: "2026-11", updatedCount: 2 })
    stale.value = true
    permissions.add("salary.compute")
  })

  it("recalcule automatiquement une seule fois quand l'utilisateur peut calculer", async () => {
    renderPage()
    await waitFor(() => expect(computeMock).toHaveBeenCalledTimes(1))
    expect(computeMock.mock.calls[0]?.[0]).toMatch(/^\d{4}-\d{2}$/)
  })

  it("sans droit de calcul : bandeau explicatif, aucun appel, aucun bouton", async () => {
    permissions.delete("salary.compute")
    renderPage()
    const banner = await screen.findByTestId("salaries-recalc-banner")
    expect(banner).toHaveTextContent(/2 fiches de salaire à recalculer/)
    expect(banner).toHaveTextContent(/Demandez à un responsable/)
    expect(computeMock).not.toHaveBeenCalled()
    expect(screen.queryByRole("button", { name: "Recalculer maintenant" })).toBeNull()
  })

  it("fiches à jour : ni bandeau ni recalcul", async () => {
    stale.value = false
    renderPage()
    await screen.findByLabelText("Tout sélectionner")
    expect(screen.queryByTestId("salaries-recalc-banner")).toBeNull()
    expect(computeMock).not.toHaveBeenCalled()
  })

  it("échec du recalcul automatique : le bandeau reste avec « Recalculer maintenant »", async () => {
    computeMock.mockRejectedValueOnce(new Error("boom"))
    renderPage()
    expect(await screen.findByRole("button", { name: "Recalculer maintenant" })).toBeInTheDocument()
  })
})

describe("SalariesPage – onglets par type de professeur", () => {
  beforeEach(() => { stale.value = false })

  it("affiche les onglets-résumé et un seul tableau à la fois quand les deux types existent", async () => {
    renderPageEarly()
    expect(await screen.findByTestId("salaries-tab-vacataire")).toBeInTheDocument()
    expect(screen.getByTestId("salaries-tab-permanent")).toBeInTheDocument()
    expect(screen.getByTestId("salaries-vacataire-table")).toBeInTheDocument()
    expect(screen.queryByTestId("salaries-fixed-table")).toBeNull()
    openTab("salaries-tab-permanent")
    expect(await screen.findByTestId("salaries-fixed-table")).toBeInTheDocument()
    expect(screen.queryByTestId("salaries-vacataire-table")).toBeNull()
  })
})

describe("SalariesPage – changement de mois", () => {
  beforeEach(() => { stale.value = false })

  it("garde les lignes et les onglets affichés (atténués) pendant le chargement du mois suivant", async () => {
    const api = await import("@/modules/salaries/salaries.api")
    const first = { month: "2026-11", items: [item("v1", "vacataire"), item("p1", "permanent")] }
    let release: (value: typeof first) => void = () => undefined
    vi.mocked(api.getSalarySummary)
      .mockResolvedValueOnce(first)
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))

    renderPageEarly()
    expect(await screen.findByTestId("salaries-vacataire-table")).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText("Mois précédent"))

    // Pendant l'attente : rien ne disparaît, aucun squelette, la zone est marquée occupée.
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getByTestId("salaries-vacataire-table")).toBeInTheDocument()
    expect(screen.getByTestId("salaries-tab-permanent")).toBeInTheDocument()

    release({ month: "2026-10", items: [item("v2", "vacataire"), item("p2", "permanent")] })
    expect(await screen.findByText("Prof v2")).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
  })
})
