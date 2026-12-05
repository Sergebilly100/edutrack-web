import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const fetchScope = vi.fn()
const markSubjectCompleted = vi.fn()
const declareEmpty = vi.fn()
vi.mock("@/modules/academic/academic.api", async () => {
  const actual = await vi.importActual<typeof import("@/modules/academic/academic.api")>("@/modules/academic/academic.api")
  return {
    ...actual,
    fetchTeacherAcademicContext: vi.fn().mockResolvedValue({ classes: [{ id: "c1", name: "6ème A", schoolYearId: "y1" }], gradingPeriods: [{ id: "p1", schoolYearId: "y1", label: "T1" }] }),
    fetchEvaluationsScope: (...args: unknown[]) => fetchScope(...args),
    markSubjectCompleted: (...args: unknown[]) => markSubjectCompleted(...args),
    declareTeacherSubjectWithoutEvaluation: (...args: unknown[]) => declareEmpty(...args),
  }
})
import TeacherAveragesPage from "@/modules/academic/TeacherAveragesPage"

const state = (overrides: Record<string, unknown> = {}) => ({
  subjectId: "s1", subjectName: "Mathématiques", status: "in_progress", calculationStarted: false, noEvaluation: false, correctionStatus: null,
  evaluationCount: 1, expectedGrades: 2, enteredGrades: 2, missingGrades: 0, reasons: [], canStartCalculation: true, canRecalculate: false, canFinalize: false,
  ...overrides,
})
const scope = (preparation: Array<ReturnType<typeof state>>, isClosed = false) => ({
  periodState: { isClosed, notesEntryOpen: !isClosed, reviewOpen: false, reason: isClosed ? "PERIOD_CLOSED" : null }, preparation,
})
function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<MemoryRouter initialEntries={["/academic/notes?tab=moyennes&classId=c1&gradingPeriodId=p1"]}><QueryClientProvider client={client}><Routes><Route path="/academic/notes" element={<TeacherAveragesPage />} /><Route path="/academic/calculation" element={<p>Page de calcul</p>} /></Routes></QueryClientProvider></MemoryRouter>)
}

describe("TeacherAveragesPage", () => {
  beforeEach(() => { fetchScope.mockReset(); markSubjectCompleted.mockReset(); declareEmpty.mockReset(); declareEmpty.mockResolvedValue({ id: "c" }); markSubjectCompleted.mockResolvedValue({ completion: { status: "in_progress" } }) })

  it("explique les notes manquantes et bloque le démarrage", async () => {
    fetchScope.mockResolvedValue(scope([state({ enteredGrades: 1, missingGrades: 1, reasons: ["GRADES_INCOMPLETE"], canStartCalculation: false })]))
    renderPage()
    expect(await screen.findByText(/1 note manquante/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Démarrer le calcul/ })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Saisir les notes" })).toHaveAttribute("href", "/academic/notes?tab=evaluations&classId=c1&gradingPeriodId=p1")
  })

  it("démarre une matière prête puis ouvre le calcul détaillé", async () => {
    fetchScope.mockResolvedValue(scope([state()]))
    renderPage()
    fireEvent.click(await screen.findByRole("button", { name: /Démarrer le calcul/ }))
    await waitFor(() => expect(markSubjectCompleted).toHaveBeenCalledWith({ classId: "c1", subjectId: "s1", gradingPeriodId: "p1", status: "in_progress" }))
    expect(await screen.findByText("Page de calcul")).toBeInTheDocument()
  })

  it("distingue une matière validée, une correction et une période clôturée", async () => {
    fetchScope.mockResolvedValue(scope([state({ status: "completed", calculationStarted: true, correctionStatus: "corrected", reasons: ["PERIOD_CLOSED", "SUBJECT_COMPLETED"], canStartCalculation: false })], true))
    renderPage()
    expect(await screen.findByText(/Classe et période clôturées/)).toBeInTheDocument()
    expect(screen.getByText("Réclamation : votre réponse est envoyée à la direction")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Consulter/ })).toHaveAttribute("href", "/academic/calculation?classId=c1&gradingPeriodId=p1&subjectId=s1")
  })

  it("début de période : propose de programmer une évaluation, pas de saisir des notes", async () => {
    fetchScope.mockResolvedValue(scope([state({ evaluationCount: 0, expectedGrades: 0, enteredGrades: 0, reasons: ["NO_EVALUATIONS"], canStartCalculation: false })]))
    renderPage()
    expect(await screen.findByRole("link", { name: "Programmer une évaluation" })).toHaveAttribute("href", "/academic/notes?tab=evaluations&classId=c1&gradingPeriodId=p1&nouvelle=1")
    expect(screen.getByText("Programmez au moins une évaluation pour pouvoir calculer les moyennes.")).toBeInTheDocument()
    expect(screen.getByText("0 / 0")).toBeInTheDocument()
    expect(screen.getByText("À calculer")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Saisir les notes" })).not.toBeInTheDocument()
  })

  it("permet de déclarer une matière sans évaluation après confirmation", async () => {
    fetchScope.mockResolvedValue(scope([state({ evaluationCount: 0, expectedGrades: 0, enteredGrades: 0, reasons: ["NO_EVALUATIONS"], canStartCalculation: false })]))
    renderPage()
    fireEvent.click(await screen.findByRole("button", { name: "Déclarer sans évaluation" }))
    const dialog = await screen.findByRole("alertdialog", { name: "Déclarer Mathématiques sans évaluation ?" })
    expect(dialog).toHaveTextContent("absente des bulletins")
    fireEvent.click(screen.getAllByRole("button", { name: "Déclarer sans évaluation" }).at(-1)!)
    await waitFor(() => expect(declareEmpty).toHaveBeenCalledWith({ classId: "c1", subjectId: "s1", gradingPeriodId: "p1" }))
  })

  it("ne propose pas la déclaration quand des évaluations existent ou que la matière est validée", async () => {
    fetchScope.mockResolvedValue(scope([
      state({ subjectId: "s1", reasons: ["GRADES_INCOMPLETE"], canStartCalculation: false }),
      state({ subjectId: "s2", subjectName: "Anglais", evaluationCount: 0, status: "completed", calculationStarted: true, noEvaluation: true, reasons: ["SUBJECT_COMPLETED", "NO_EVALUATIONS"], canStartCalculation: false }),
    ]))
    renderPage()
    expect(await screen.findByText("Sans évaluation")).toBeInTheDocument()
    expect(screen.getByText(/n'apparaît pas sur les bulletins/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Déclarer sans évaluation" })).not.toBeInTheDocument()
  })
})
