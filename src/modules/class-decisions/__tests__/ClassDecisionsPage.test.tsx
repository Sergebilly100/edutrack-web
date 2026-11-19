import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const { listMock, validateMock, previewMock, bulkValidateMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  validateMock: vi.fn(),
  previewMock: vi.fn(),
  bulkValidateMock: vi.fn(),
}))

vi.mock("@/modules/class-decisions/class-decisions.api", () => ({
  listClassDecisions: () => listMock(),
  listFilteredClassDecisions: () => listMock(),
  validateClassDecision: (studentId: string, payload: unknown) => validateMock(studentId, payload),
  previewBulkClassDecisions: (payload: unknown) => previewMock(payload),
  validateBulkClassDecisions: (payload: unknown) => bulkValidateMock(payload),
}))

vi.mock("@/shared/hooks/usePermissions", () => ({
  usePermissions: () => ({ hasPermission: () => true, refreshPermissions: vi.fn() }),
}))

vi.mock("@/shared/components/OfflineIndicator", () => ({ OfflineIndicator: () => null }))

import ClassDecisionsPage from "@/modules/class-decisions/ClassDecisionsPage"

const decision = {
  studentId: "student-1",
  studentFirstName: "Aminata",
  studentLastName: "Koné",
  studentMatricule: "MAT-001",
  className: "6ème A",
  currentLevelName: "6ème",
  annualAverage: 14.5,
  suggestedDecision: null,
  finalDecision: "repeat" as const,
  nextLevelId: null,
  nextLevelName: null,
  validatedAt: "2027-06-01T12:00:00.000Z",
}

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <ClassDecisionsPage />
  </QueryClientProvider>,
)

describe("ClassDecisionsPage", () => {
  beforeAll(() => {
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    })
  })

  beforeEach(() => {
    vi.clearAllMocks()
    listMock.mockResolvedValue({
      schoolYear: {
        id: "year-1",
        label: "09/2026 - 06/2027",
        endDate: "2027-06-30",
        endOfYearReviewStartDate: "2027-05-31",
      },
      decisions: [decision],
      levels: [{ id: "level-1", name: "5ème", orderIndex: 2 }],
      classes: [{ id: "class-1", name: "6ème A", levelId: "level-1" }],
    })
    validateMock.mockResolvedValue(decision)
    previewMock.mockResolvedValue({
      items: [{ ...decision, currentLevelId: "level-1", proposedDecision: "promoted", proposedNextLevelId: "level-1", proposedNextLevelName: "5ème", isEligible: true, blockingReason: null }],
      eligibleCount: 1,
      pendingCount: 0,
      canApply: true,
    })
    bulkValidateMock.mockResolvedValue({
      items: [], eligibleCount: 1, pendingCount: 0, canApply: true,
    })
  })

  it("affiche la saisie manuelle lorsque le module Notes n’est pas disponible", async () => {
    renderPage()
    expect(await screen.findAllByText("KONÉ Aminata")).not.toHaveLength(0)
    expect(screen.getAllByText(/saisie manuelle/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText("14,5/20").length).toBeGreaterThan(0)
  })

  it("permet au responsable autorisé de confirmer une décision", async () => {
    renderPage()
    const buttons = await screen.findAllByRole("button", { name: "Mettre à jour" })
    fireEvent.click(buttons[0]!)

    await waitFor(() => expect(validateMock).toHaveBeenCalledWith("student-1", {
      finalDecision: "repeat",
      nextLevelId: null,
    }))
  })

  it("prévisualise les décisions groupées avant leur validation finale", async () => {
    renderPage()
    expect(await screen.findByRole("button", { name: "Décision automatique" })).toBeDisabled()
    fireEvent.click(await screen.findByRole("combobox", { name: "Niveau" }))
    fireEvent.click(await screen.findByRole("option", { name: "5ème" }))
    const automaticDecisionButton = screen.getByRole("button", { name: "Décision automatique" })
    await waitFor(() => expect(automaticDecisionButton).toBeEnabled())
    fireEvent.click(automaticDecisionButton)
    expect(await screen.findByRole("heading", { name: /Configurer la décision automatique/ })).toBeInTheDocument()
    const destinationSelectors = await screen.findAllByRole("combobox", { name: "Niveau de destination" })
    fireEvent.click(destinationSelectors[0]!)
    fireEvent.click(await screen.findByRole("option", { name: "5ème" }))
    fireEvent.click(destinationSelectors[1]!)
    fireEvent.click(await screen.findByRole("option", { name: "5ème" }))
    fireEvent.click(screen.getByRole("button", { name: /voir la prévisualisation/i }))

    expect(await screen.findByRole("heading", { name: "Prévisualisation des décisions" })).toBeInTheDocument()
    expect(screen.getByText("Décision proposée")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Valider définitivement" })).toBeEnabled()

    fireEvent.click(screen.getByRole("button", { name: "Valider définitivement" }))
    await waitFor(() => expect(bulkValidateMock).toHaveBeenCalledTimes(1))
  })

  it("retour Serge (14/11) : affiche l'avancement et filtre les décisions à valider", async () => {
    listMock.mockResolvedValue({
      schoolYear: { id: "year-1", label: "09/2026 - 06/2027", endDate: "2027-06-30", endOfYearReviewStartDate: "2027-05-31" },
      decisions: [
        { ...decision, currentLevelId: "level-6" },
        { ...decision, studentId: "student-2", studentFirstName: "Koffi", studentLastName: "Yao", finalDecision: null, annualAverage: null, validatedAt: null, currentLevelId: "level-6" },
      ],
      levels: [{ id: "level-1", name: "5ème", orderIndex: 2 }],
      classes: [{ id: "class-1", name: "6ème A", levelId: "level-1" }],
    })
    renderPage()
    const progress = await screen.findByRole("region", { name: "Avancement des décisions" })
    expect(progress).toHaveTextContent("1 / 2 décisions validées")
    expect(progress).toHaveTextContent("1 à valider · dont 1 sans moyenne annuelle")

    fireEvent.click(screen.getByRole("button", { name: "À valider" }))
    await waitFor(() => expect(screen.queryAllByText("KONÉ Aminata")).toHaveLength(0))
    expect(screen.getAllByText("YAO Koffi").length).toBeGreaterThan(0)
    // Pas de décision possible sans moyenne annuelle : aucun bouton Valider pour cet élève.
    expect(screen.getAllByText("Moyenne annuelle indisponible : décision impossible").length).toBeGreaterThan(0)
    expect(screen.queryByRole("combobox", { name: /Décision finale de YAO Koffi/ })).not.toBeInTheDocument()
  })
})
