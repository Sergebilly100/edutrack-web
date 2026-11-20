import { type ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

const submitInput = vi.fn().mockResolvedValue({})
const fetchDecisionStudents = vi.fn().mockResolvedValue({ students: [{ id: "s1", fullName: "Awa Koné" }] })
const fetchDecisionContext = vi.fn().mockResolvedValue({
  classes: [{ id: "c1", name: "6ème A", schoolYearId: "y1" }],
  gradingPeriods: [{ id: "p1", schoolYearId: "y1", label: "1er trimestre", conductReviewOpen: true, closedClassIds: [] }],
})
const fetchConductOverview = vi.fn()
const { authState, listClassesMock } = vi.hoisted(() => ({
  authState: { permissions: [] as string[] },
  listClassesMock: vi.fn(),
}))
const fetchTeacherContext = vi.fn().mockResolvedValue({
  classes: [{ id: "c1", name: "6ème A", levelId: "l1", levelName: "6ème", schoolYearId: "y1", schoolYearLabel: "2026-2027" }],
  gradingPeriods: [{ id: "p1", schoolYearId: "y1", label: "1er trimestre", startDate: "2026-09-01", endDate: "2026-12-20", isCurrent: true, isCompleted: false, conductReviewOpen: true, closedClassIds: [] }],
})
const fetchConductScope = vi.fn().mockResolvedValue({
  isAvailable: true,
  students: [
    { studentId: "s1", fullName: "Awa Koné", matricule: "A1", input: null, isLocked: false },
    { studentId: "s2", fullName: "Yao N'Guessan", matricule: "A2", input: null, isLocked: false },
  ],
})

beforeAll(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  })
})

vi.mock("@/shared/store/auth.store", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({
    user: { role: "teacher" },
    permissions: authState.permissions,
  }),
}))

vi.mock("@/modules/academic/academic.api", async () => {
  const actual = await vi.importActual<typeof import("@/modules/academic/academic.api")>(
    "@/modules/academic/academic.api",
  )
  return {
    ...actual,
    fetchTeacherAcademicContext: (...args: unknown[]) => fetchTeacherContext(...args),
    fetchConductDecisionContext: (...args: unknown[]) => fetchDecisionContext(...args),
    fetchConductDecisionStudents: (...args: unknown[]) => fetchDecisionStudents(...args),
    fetchTeacherConductScope: (...args: unknown[]) => fetchConductScope(...args),
    fetchConductOverview: (...args: unknown[]) => fetchConductOverview(...args),
    listClasses: (...args: unknown[]) => listClassesMock(...args),
    submitConductInput: (...args: unknown[]) => submitInput(...args),
  }
})

import ConductPage from "@/modules/academic/ConductPage"

const openScope = { classId: "c1", className: "6ème A", gradingPeriodId: "p1", gradingPeriodLabel: "1er trimestre", endDate: "2026-12-20", pendingCount: 2 }

function renderWithClient(ui: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  )
}

describe("ConductPage professeur", () => {
  afterEach(() => {
    authState.permissions = []
    fetchTeacherContext.mockClear()
    listClassesMock.mockReset()
    fetchDecisionStudents.mockClear()
    fetchConductOverview.mockReset()
  })

  it("report d’une même note dans les lignes cochées, puis un seul enregistrement", async () => {
    submitInput.mockClear()
    renderWithClient(<ConductPage openScopes={[openScope]} />)

    fireEvent.click(await screen.findByRole("checkbox", { name: "Sélectionner les élèves sans avis" }))
    fireEvent.change(screen.getByLabelText("Note / 20"), { target: { value: "16" } })
    fireEvent.click(screen.getByRole("button", { name: "Appliquer à la sélection" }))

    // Rien n'est enregistré à ce stade : les deux lignes passent en « Non enregistré ».
    expect(submitInput).not.toHaveBeenCalled()
    expect(screen.getAllByText("Non enregistré")).toHaveLength(2)
    expect(screen.getByText("2 non enregistrés")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer 2 avis" }))

    await waitFor(() => expect(submitInput).toHaveBeenCalledTimes(2))
    expect(submitInput).toHaveBeenCalledWith({ student_id: "s1", grading_period_id: "p1", note: 16, observation: undefined })
    expect(submitInput).toHaveBeenCalledWith({ student_id: "s2", grading_period_id: "p1", note: 16, observation: undefined })
  })

  it("signale une revue de conduite indisponible", async () => {
    fetchConductScope.mockResolvedValueOnce({ isAvailable: false, students: [] })
    renderWithClient(<ConductPage openScopes={[openScope]} />)

    expect(await screen.findByText("Revue de conduite indisponible")).toBeInTheDocument()
    expect(screen.queryByText("Même note pour plusieurs élèves")).not.toBeInTheDocument()
  })

  it("verrouille un élève dont la note finale est arrêtée", async () => {
    fetchConductScope.mockResolvedValueOnce({ isAvailable: true, students: [
      { studentId: "s1", fullName: "Awa Koné", input: { note: 16, observation: null, createdAt: "" }, isLocked: true },
    ] })
    renderWithClient(<ConductPage openScopes={[openScope]} />)
    expect(await screen.findByText("Awa Koné")).toBeInTheDocument()
    expect(screen.getByLabelText("Note de conduite de Awa Koné sur 20")).toBeDisabled()
    expect(screen.getByText("Note finale arrêtée")).toBeInTheDocument()
    expect(screen.queryByText("Même note pour plusieurs élèves")).not.toBeInTheDocument()
  })

  it("n'offre aucune période quand la fenêtre expire", () => {
    renderWithClient(<ConductPage openScopes={[]} />)
    expect(screen.getByText("Fenêtre de revue terminée")).toBeInTheDocument()
    expect(screen.queryByText("Même note pour plusieurs élèves")).not.toBeInTheDocument()
  })

  it("ne propose dans le sélecteur que la période ouverte fournie par l’API", async () => {
    renderWithClient(<ConductPage openScopes={[openScope]} />)
    fireEvent.click(screen.getByRole("combobox", { name: "Période" }))
    expect(await screen.findAllByRole("option")).toHaveLength(1)
    expect(screen.getByRole("option", { name: "1er trimestre" })).toBeInTheDocument()
    expect(fetchTeacherContext).not.toHaveBeenCalled()
  })

  it("laisse les corrections accessibles quand aucun avis ne manque", async () => {
    renderWithClient(<ConductPage openScopes={[{ ...openScope, pendingCount: 0 }]} />)
    expect(screen.getByText(/Aucun avis restant à renseigner/)).toBeInTheDocument()
    // La date de fin n'est plus écrite sur le badge depuis « design divers espace prof » (22b2182b).
    expect(screen.getByText("Revue ouverte")).toBeInTheDocument()
    expect(await screen.findByLabelText("Note de conduite de Awa Koné sur 20")).toBeEnabled()
    expect(screen.getByRole("button", { name: "Aucun avis à enregistrer" })).toBeDisabled()
  })

  it("bascule sur la note finale pour la classe dont le prof est professeur principal", async () => {
    const decisionScope = { ...openScope, classId: "c2", className: "5ème B", levelId: "l1", levelName: "5ème",
      schoolYearId: "y1", schoolYearLabel: "2026-2027", schoolYearStatus: "active" as const, studentCount: 1, reviewOpen: true, isClosed: false, pendingCount: 1 }
    renderWithClient(<ConductPage openScopes={[openScope]} decisionScopes={[decisionScope]} />)
    // Une seule aide : celle de l'espace d'enseignement.
    expect(screen.queryByRole("button", { name: /Aide/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("combobox", { name: "Classe" }))
    expect(await screen.findByRole("option", { name: "6ème A · avis" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("option", { name: "5ème B · note finale" }))
    expect(await screen.findByText(/Vous êtes professeur principal de cette classe/)).toBeInTheDocument()
    await waitFor(() => expect(fetchDecisionStudents).toHaveBeenCalledWith("c2", "p1"))
    expect(screen.queryByText("Même note pour plusieurs élèves")).not.toBeInTheDocument()
  })

  it("ne sélectionne en masse que les élèves sans avis et prévient avant de remplacer un avis", async () => {
    fetchConductScope.mockResolvedValueOnce({ isAvailable: true, students: [
      { studentId: "s1", fullName: "Awa Koné", matricule: "A1", input: { note: 15, observation: null, createdAt: "" }, isLocked: false },
      { studentId: "s2", fullName: "Yao N'Guessan", matricule: "A2", input: null, isLocked: false },
    ] })
    renderWithClient(<ConductPage openScopes={[openScope]} />)
    expect(await screen.findByText("Matricule A2")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner les élèves sans avis" }))
    expect(screen.getByText("1 sélectionné")).toBeInTheDocument()
    expect(screen.queryByText(/sera remplacé/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Awa Koné" }))
    expect(screen.getByText("1 avis déjà donné sera remplacé.")).toBeInTheDocument()
  })

  it("une note hors barème ne peut pas être enregistrée", async () => {
    submitInput.mockClear()
    renderWithClient(<ConductPage openScopes={[openScope]} />)
    fireEvent.change(await screen.findByLabelText("Note de conduite de Awa Koné sur 20"), { target: { value: "25" } })
    expect(screen.getByText("Note entre 0 et 20.")).toBeInTheDocument()
    expect(screen.getByText("1 sans note valide")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Aucun avis à enregistrer" })).toBeDisabled()
    expect(submitInput).not.toHaveBeenCalled()
  })

  it("annonce l’état de chaque élève en badge et met note et observation sur la même ligne", async () => {
    fetchConductScope.mockResolvedValueOnce({ isAvailable: true, students: [
      { studentId: "s1", fullName: "Awa Koné", matricule: "A1", input: { note: 15, observation: "Sérieuse", createdAt: "" }, isLocked: false },
      { studentId: "s2", fullName: "Yao N'Guessan", matricule: "A2", input: null, isLocked: false },
      { studentId: "s3", fullName: "Koffi Bamba", matricule: "A3", input: { note: 12, observation: null, createdAt: "" }, isLocked: true },
    ] })
    renderWithClient(<ConductPage openScopes={[openScope]} />)
    expect(await screen.findByText("Avis donné · 15/20")).toBeInTheDocument()
    expect(screen.getByText("Avis à donner")).toBeInTheDocument()
    expect(screen.getByText("Note finale arrêtée")).toBeInTheDocument()
    // La note et l'observation partagent la même grille ; le bouton n'est actif qu'après une modification.
    const note = screen.getByLabelText("Note de conduite de Awa Koné sur 20")
    expect(note.parentElement).toBe(screen.getByLabelText("Observation pour Awa Koné").parentElement)
    expect(screen.getByRole("button", { name: "Aucun avis à enregistrer" })).toBeDisabled()
    fireEvent.change(note, { target: { value: "17" } })
    expect(screen.getByText("Non enregistré")).toBeInTheDocument()
    // Un seul bouton pour toute la classe, et non un bouton par élève.
    expect(screen.getAllByRole("button", { name: /Enregistrer|Corriger/ })).toHaveLength(1)
    expect(screen.getByRole("button", { name: "Enregistrer 1 avis" })).toBeEnabled()
  })
})
