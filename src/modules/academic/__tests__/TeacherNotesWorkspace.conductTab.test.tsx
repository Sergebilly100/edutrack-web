import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { decisionWorkspace, teacherActions } = vi.hoisted(() => ({ decisionWorkspace: vi.fn(), teacherActions: vi.fn() }))
vi.mock("@/modules/academic/academic.api", () => ({
  fetchConductDecisionWorkspace: () => decisionWorkspace(),
  fetchConductTeacherActions: () => teacherActions(),
  TEACHER_CLAIMS_QUERY_KEY: ["academic", "teacher-claims"],
  listTeacherReportCardClaims: () => Promise.resolve([]),
  fetchTeacherAcademicContext: () => Promise.resolve({ classes: [], gradingPeriods: [] }),
}))
vi.mock("@/modules/academic/NotesPage", () => ({ default: () => <div>Évaluations disponibles</div> }))
vi.mock("@/modules/academic/TeacherAveragesPage", () => ({ default: () => <div>Moyennes disponibles</div> }))
vi.mock("@/modules/academic/ConductPage", () => ({ default: () => <div>Avis disponibles</div> }))

import TeacherNotesWorkspace from "@/modules/academic/TeacherNotesWorkspace"

const HINT_KEY = "ivoiredu:teacher-notes:conduct-tab"
const teacherScope = { classId: "c1", className: "6e A", gradingPeriodId: "p1", gradingPeriodLabel: "T1", endDate: "2026-12-20", pendingCount: 0 }

const renderWorkspace = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) =>
  render(<MemoryRouter initialEntries={["/academic/notes"]}><QueryClientProvider client={client}><TeacherNotesWorkspace /></QueryClientProvider></MemoryRouter>)

describe("TeacherNotesWorkspace – l'onglet Conduite ne bouge pas pendant la vérification", () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(() => { decisionWorkspace.mockReset(); teacherActions.mockReset(); window.localStorage.clear() })

  it("garde sa place dès le premier rendu quand le cache le connaît, pendant que les requêtes rechargent", () => {
    decisionWorkspace.mockReturnValue(new Promise(() => undefined))
    teacherActions.mockReturnValue(new Promise(() => undefined))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(["conduct", "teacher-actions"], { teacherOpenScopes: [teacherScope], teacherActions: [] })
    renderWorkspace(client)
    expect(screen.getByRole("tab", { name: /Conduite/ })).toBeInTheDocument()
  })

  it("garde sa place d'après le dernier état connu de l'appareil, puis disparaît une fois la vérification terminée sans portée", async () => {
    window.localStorage.setItem(HINT_KEY, "1")
    decisionWorkspace.mockResolvedValue({ decisionScopes: [], decisionActions: [] })
    teacherActions.mockResolvedValue({ teacherOpenScopes: [], teacherActions: [] })
    renderWorkspace()
    expect(screen.getByRole("tab", { name: /Conduite/ })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole("tab", { name: /Conduite/ })).not.toBeInTheDocument())
    expect(window.localStorage.getItem(HINT_KEY)).toBe("0")
  })

  it("sans repère ni cache, n'ajoute pas d'onglet fantôme pendant le chargement", () => {
    decisionWorkspace.mockReturnValue(new Promise(() => undefined))
    teacherActions.mockReturnValue(new Promise(() => undefined))
    renderWorkspace()
    expect(screen.queryByRole("tab", { name: /Conduite/ })).not.toBeInTheDocument()
  })
})
