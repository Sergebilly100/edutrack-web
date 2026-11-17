import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ decide: vi.fn() }))
vi.mock("../academic.api", () => ({
  fetchConductDecisionWorkspace: () => Promise.resolve({ decisionScopes: [{
    schoolYearId: "y", schoolYearLabel: "2026-2027", levelId: "l", levelName: "6ème", classId: "c", className: "6ème A",
    gradingPeriodId: "p", gradingPeriodLabel: "1er trimestre", studentCount: 2, pendingCount: 1, reviewOpen: true, isClosed: false,
  }] }),
  fetchConductDecisionStudents: () => Promise.resolve({ students: [
    { id: "s1", fullName: "KONÉ Aya", finalNote: 16 },
    { id: "s2", fullName: "YAO Koffi", matricule: "MAT-002", finalNote: null },
  ] }),
  fetchConductOverview: (studentId: string) => Promise.resolve({
    student: { id: studentId, fullName: studentId === "s1" ? "KONÉ Aya" : "YAO Koffi", className: "6ème A" },
    gradingPeriod: { id: "p", label: "1er trimestre" },
    teacherInputs: [
      { id: "i1", teacherId: "t1", teacherName: "M. Bamba", teacherMatricule: "ENS-0007", subjectLabel: "Mathématiques", note: 14, observation: null, isSubmitted: true },
      { id: "i2", teacherId: "t2", teacherName: "Mme Diallo", teacherMatricule: "ENS-0012", subjectLabel: "Français, Anglais", note: 15, observation: null, isSubmitted: true },
    ],
    // YAO Koffi : un professeur n'a pas encore donné son avis.
    inputSummary: { submittedCount: studentId === "s2" ? 1 : 2, expectedCount: 2 },
    spontaneousEvaluations: [],
    // KONÉ Aya a déjà une note arrêtée : elle est reprise dans le champ pour correction.
    finalGrade: studentId === "s1" ? { note: 16, coefficient: 1, decidedByUserId: "u1" } : null,
  }),
  decideConductGrade: mocks.decide,
}))
vi.mock("@/shared/store/auth.store", () => ({ useAuthStore: (selector: (state: { user: { role: string } }) => unknown) => selector({ user: { role: "director" } }) }))

import ConductDecisionWorkspace from "../ConductDecisionWorkspace"

/** Retour Serge (14/11) : statut de chaque élève, moyenne des avis en un clic, élève suivant. */
describe("ConductDecisionWorkspace", () => {
  it("montre qui est décidé, reprend la moyenne des avis et propose l'élève suivant", async () => {
    mocks.decide.mockResolvedValue({})
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/?classId=c&gradingPeriodId=p"]}><ConductDecisionWorkspace /></MemoryRouter>
      </QueryClientProvider>,
    )
    const aya = await screen.findByRole("button", { name: "KONÉ Aya" })
    expect(aya).toHaveAccessibleDescription("16/20")
    expect(screen.getByRole("button", { name: "YAO Koffi" })).toHaveAccessibleDescription("À décider")

    fireEvent.click(aya)
    expect(await screen.findByLabelText("Note finale / 20")).toHaveValue(16)
    // Chaque professeur est présenté avec sa matière, pas avec son matricule.
    expect(screen.getByText("Mathématiques")).toBeInTheDocument()
    expect(screen.getByText("Français, Anglais")).toBeInTheDocument()
    expect(screen.queryByText(/ENS-0007/)).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: /Reprendre la moyenne des avis \(14,5\/20\)/ }))
    expect(screen.getByLabelText("Note finale / 20")).toHaveValue(14.5)
    fireEvent.click(screen.getByRole("button", { name: "Corriger la note" }))
    await waitFor(() => expect(mocks.decide).toHaveBeenCalledWith({ student_id: "s1", grading_period_id: "p", note: 14.5 }))
    expect(await screen.findByRole("button", { name: "Élève suivant à décider : YAO Koffi" })).toBeInTheDocument()
  })

  it("prévient que la décision verrouille les avis encore manquants", async () => {
    mocks.decide.mockReset().mockResolvedValue({})
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/?classId=c&gradingPeriodId=p"]}><ConductDecisionWorkspace /></MemoryRouter>
      </QueryClientProvider>,
    )
    fireEvent.click(await screen.findByRole("button", { name: "YAO Koffi" }))
    fireEvent.change(await screen.findByLabelText("Note finale / 20"), { target: { value: "13" } })
    fireEvent.click(screen.getByRole("button", { name: "Arrêter la note" }))

    expect(await screen.findByRole("alertdialog", { name: "Arrêter la note sans tous les avis ?" })).toBeInTheDocument()
    expect(mocks.decide).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Attendre les avis" }))
    expect(mocks.decide).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Arrêter la note" }))
    const confirm = await screen.findByRole("alertdialog", { name: "Arrêter la note sans tous les avis ?" })
    fireEvent.click(within(confirm).getByRole("button", { name: "Arrêter la note" }))
    await waitFor(() => expect(mocks.decide).toHaveBeenCalledWith({ student_id: "s2", grading_period_id: "p", note: 13 }))
  })

  it("affiche le matricule et ouvre le dossier dans une fenêtre sur mobile", async () => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia
    try {
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter initialEntries={["/?classId=c&gradingPeriodId=p"]}><ConductDecisionWorkspace /></MemoryRouter>
        </QueryClientProvider>,
      )
      expect(await screen.findByText("MAT-002")).toBeInTheDocument()
      expect(screen.queryByRole("region", { name: "Dossier de conduite" })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole("button", { name: "YAO Koffi" }))
      const sheet = await screen.findByRole("dialog", { name: "Dossier de conduite" })
      expect(await within(sheet).findByLabelText("Note finale / 20")).toBeInTheDocument()
    } finally {
      window.matchMedia = original
    }
  })
})
