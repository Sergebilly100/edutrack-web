import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const { listMock } = vi.hoisted(() => ({ listMock: vi.fn() }))
vi.mock("@/modules/class-decisions/class-decisions.api", () => ({
  listClassDecisions: () => listMock(),
  listFilteredClassDecisions: () => listMock(),
  validateClassDecision: vi.fn(),
  previewBulkClassDecisions: vi.fn(),
  validateBulkClassDecisions: vi.fn(),
}))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true, refreshPermissions: vi.fn() }) }))
vi.mock("@/shared/components/OfflineIndicator", () => ({ OfflineIndicator: () => null }))

import ClassDecisionsPage from "@/modules/class-decisions/ClassDecisionsPage"

const decision = (id: string, firstName: string) => ({
  studentId: id, studentFirstName: firstName, studentLastName: "Koné", studentMatricule: `MAT-${id}`, className: "6ème A", currentLevelName: "6ème",
  annualAverage: 14.5, suggestedDecision: null, finalDecision: "repeat" as const, nextLevelId: null, nextLevelName: null, validatedAt: "2027-06-01T12:00:00.000Z",
})
const response = (decisions: ReturnType<typeof decision>[]) => ({
  schoolYear: { id: "year-1", label: "09/2026 - 06/2027", endDate: "2027-06-30", endOfYearReviewStartDate: "2027-05-31" },
  decisions, levels: [{ id: "level-1", name: "5ème", orderIndex: 2 }], classes: [{ id: "class-1", name: "6ème A", levelId: "level-1" }],
})

describe("ClassDecisionsPage – changement de niveau", () => {
  beforeAll(() => { Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() }) })
  beforeEach(() => vi.clearAllMocks())

  it("garde la liste précédente (atténuée) et bloque « Décision automatique » tant que le niveau choisi n'est pas chargé", async () => {
    let release: (value: ReturnType<typeof response>) => void = () => undefined
    listMock
      .mockResolvedValueOnce(response([decision("1", "Aminata")]))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ClassDecisionsPage /></QueryClientProvider>)
    expect((await screen.findAllByText(/Aminata/)).length).toBeGreaterThan(0)

    fireEvent.click(await screen.findByRole("combobox", { name: "Niveau" }))
    fireEvent.click(await screen.findByRole("option", { name: "5ème" }))

    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getAllByText(/Aminata/).length).toBeGreaterThan(0)
    expect(screen.queryByText("Aucun élève à valider")).not.toBeInTheDocument()
    const automatic = screen.getByRole("button", { name: "Décision automatique" })
    expect(automatic).toBeDisabled()
    fireEvent.click(automatic)
    expect(screen.queryByRole("heading", { name: /Configurer la décision automatique/ })).not.toBeInTheDocument()

    release(response([decision("2", "Bintou")]))
    expect((await screen.findAllByText(/Bintou/)).length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.getByRole("button", { name: "Décision automatique" })).toBeEnabled())
  })
})
