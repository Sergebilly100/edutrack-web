import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({ students: vi.fn(), grades: vi.fn(), reportCards: vi.fn() }))
vi.mock("../parent.api", () => ({
  listParentStudents: api.students,
  getParentGrades: api.grades,
  listParentReportCards: api.reportCards,
}))
vi.mock("@/shared/components/OfflineIndicator", () => ({ OfflineIndicator: () => null }))
vi.mock("@/modules/lesson-log/lesson-log.api", () => ({ markParentNotificationsReadForTarget: vi.fn().mockResolvedValue(undefined) }))

import ParentGradesPage from "../ParentGradesPage"

const t1 = { id: "period-t1", label: "Trimestre 1", isCurrent: false, isFuture: false }
const t2 = { id: "period-t2", label: "Trimestre 2", isCurrent: true, isFuture: false }
const response = (periodId: string, subject: string) => ({
  schoolYear: { id: "year", label: "2026-2027" }, periods: [t2, t1], selectedGradingPeriodId: periodId,
  resultsInRevision: false, conductGrade: null,
  subjects: [{ id: `s-${periodId}`, name: subject, average: 12, rank: 1, comment: null, evaluations: [], adjustments: [] }],
})

afterEach(() => { window.localStorage.clear(); api.students.mockReset(); api.grades.mockReset(); api.reportCards.mockReset() })

let client: QueryClient
const setup = (slow: { release: (value: unknown) => void }) => {
  api.students.mockResolvedValue([{ id: "aya", first_name: "Aya", last_name: "Koné", class_name: "6ème A" }])
  api.reportCards.mockResolvedValue({ reportCards: [], availableSchoolYears: [], inRevision: false })
  api.grades.mockImplementation((_studentId: string, periodId?: string) => {
    if (periodId === "period-t1") return new Promise((resolve) => { slow.release = resolve })
    return Promise.resolve(response("period-t2", "Mathématiques T2"))
  })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}><ParentGradesPage /></QueryClientProvider>
    </MemoryRouter>,
  )
}

it("période : garde les résultats de l'ancienne période (atténués, sans squelette) pendant le chargement de l'autre", async () => {
  const slow = { release: (_value: unknown) => undefined }
  setup(slow)
  expect(await screen.findByText("Mathématiques T2")).toBeInTheDocument()

  fireEvent.click(await screen.findByRole("combobox", { name: "Période" }))
  fireEvent.click(await screen.findByRole("option", { name: "Trimestre 1" }))

  await waitFor(() => expect(screen.getByLabelText("Résultats validés")).toHaveAttribute("aria-busy", "true"))
  expect(screen.getByText("Mathématiques T2")).toBeInTheDocument()
  expect(screen.queryByLabelText("Chargement des résultats")).not.toBeInTheDocument()

  slow.release(response("period-t1", "Mathématiques T1"))
  expect(await screen.findByText("Mathématiques T1")).toBeInTheDocument()
  expect(screen.queryByText("Mathématiques T2")).not.toBeInTheDocument()
  expect(screen.getByLabelText("Résultats validés")).toHaveAttribute("aria-busy", "false")
})

it("rechargement en arrière-plan de la même période (retour sur l'onglet) : la liste reste affichée, sans squelette", async () => {
  const slow = { release: (_value: unknown) => undefined }
  setup(slow)
  expect(await screen.findByText("Mathématiques T2")).toBeInTheDocument()

  let release: (value: unknown) => void = () => undefined
  api.grades.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
  void client.invalidateQueries({ queryKey: ["parent", "grades"] })

  await waitFor(() => expect(api.grades).toHaveBeenCalledTimes(2))
  expect(screen.getByText("Mathématiques T2")).toBeInTheDocument()
  expect(screen.queryByLabelText("Chargement des résultats")).not.toBeInTheDocument()
  release(response("period-t2", "Mathématiques T2 (mis à jour)"))
  expect(await screen.findByText("Mathématiques T2 (mis à jour)")).toBeInTheDocument()
})

it("bannière « bulletin disponible » : fermée, elle ne revient pas au rechargement de la page, mais revient pour un nouveau bulletin", async () => {
  const card = (id: string) => ({ id, periodLabel: "Trimestre 1", schoolYearLabel: "2026-2027", generalAverage: 12, annualAverage: null, rank: 1, classHeadcount: 2 })
  api.students.mockResolvedValue([{ id: "aya", first_name: "Aya", last_name: "Koné", class_name: "6ème A" }])
  api.grades.mockResolvedValue(response("period-t2", "Mathématiques T2"))
  api.reportCards.mockResolvedValue({ reportCards: [card("rc1")], availableSchoolYears: [], inRevision: false })
  const first = render(
    <MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ParentGradesPage /></QueryClientProvider></MemoryRouter>,
  )
  fireEvent.click(await screen.findByRole("button", { name: "Fermer l’alerte du bulletin" }))
  expect(screen.queryByText(/est disponible/)).not.toBeInTheDocument()
  first.unmount()

  // Nouveau chargement de la page (état React perdu) : la bannière reste fermée.
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ParentGradesPage /></QueryClientProvider></MemoryRouter>)
  await waitFor(() => expect(api.reportCards).toHaveBeenCalled())
  expect(await screen.findAllByText("Mathématiques T2")).not.toHaveLength(0)
  expect(screen.queryByText(/est disponible/)).not.toBeInTheDocument()

  // Un bulletin plus récent est publié : la bannière revient.
  api.reportCards.mockResolvedValue({ reportCards: [card("rc2")], availableSchoolYears: [], inRevision: false })
  cleanup()
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ParentGradesPage /></QueryClientProvider></MemoryRouter>)
  expect(await screen.findByText(/est disponible/)).toBeInTheDocument()
})
