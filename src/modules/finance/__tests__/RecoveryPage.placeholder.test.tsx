import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ fetchRecoveryYears: vi.fn(), fetchRecoverySummary: vi.fn(), fetchRecoveryStudents: vi.fn() }))
vi.mock("../finance.api", () => ({
  fetchRecoveryYears: mocks.fetchRecoveryYears, fetchRecoverySummary: mocks.fetchRecoverySummary, fetchRecoveryStudents: mocks.fetchRecoveryStudents,
}))
vi.mock("@/shared/components/OfflineIndicator", () => ({ OfflineIndicator: () => null }))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (key: string) => key === "payments.view" }) }))
vi.mock("@/shared/hooks/useStudentLabel", () => ({ useStudentLabels: () => ({ singular: "Élève", plural: "Élèves", singularLower: "élève", pluralLower: "élèves" }) }))

import RecoveryPage from "../RecoveryPage"

const metrics = { studentCount: 2, expected: 100000, paid: 30000, remaining: 70000, recoveryRate: 0.3, studentsToFollow: 1 }
const classA = { ...metrics, classId: "class-a", className: "6e A", levelId: "level-a", levelName: "6e" }
const classB = { ...metrics, classId: "class-b", className: "5e B", levelId: "level-b", levelName: "5e" }
const summaryOf = (classes: typeof classA[]) => ({
  schoolYearId: "year", school: metrics, selection: metrics,
  levels: classes.map((item) => ({ ...metrics, levelId: item.levelId, levelName: item.levelName })), classes,
})
const allSummary = { ...summaryOf([classA, classB]) }

const renderPage = () => render(
  <MemoryRouter initialEntries={["/finance/recovery"]}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Routes><Route path="/finance/recovery" element={<RecoveryPage />} /></Routes>
    </QueryClientProvider>
  </MemoryRouter>,
)
const chooseLevel = async () => {
  fireEvent.click(await screen.findByRole("combobox", { name: "Niveau" }))
  fireEvent.click(await screen.findByRole("option", { name: "5e" }))
}

describe("RecoveryPage – changement de niveau", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    mocks.fetchRecoveryYears.mockResolvedValue([{ id: "year", label: "2026-2027", status: "active" }])
    mocks.fetchRecoveryStudents.mockResolvedValue({ students: [], counts: { all: 0, late: 0, upToDate: 0 }, pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } })
  })

  it("garde le tableau précédent (atténué, sans squelette) pendant le chargement du niveau choisi", async () => {
    let release: (value: ReturnType<typeof summaryOf>) => void = () => undefined
    mocks.fetchRecoverySummary.mockImplementation((_year: string, level?: string) => level
      ? new Promise((resolve) => { release = resolve as typeof release })
      : Promise.resolve(allSummary))
    renderPage()
    await screen.findByRole("table")
    await chooseLevel()

    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getByRole("table")).toBeInTheDocument()
    expect(screen.queryByLabelText("Chargement du recouvrement")).not.toBeInTheDocument()

    release(summaryOf([classB]))
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
    expect(within(screen.getByRole("table")).queryByRole("button", { name: "Voir les élèves de 6e A" })).not.toBeInTheDocument()
  })

  it("garde : le détail des élèves d'une classe de l'ancienne sélection ne s'ouvre pas", async () => {
    mocks.fetchRecoverySummary.mockImplementation((_year: string, level?: string) => level ? new Promise(() => undefined) : Promise.resolve(allSummary))
    renderPage()
    await screen.findByRole("table")
    await chooseLevel()
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())

    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Voir les élèves de 6e A" }))

    expect(mocks.fetchRecoveryStudents).not.toHaveBeenCalled()
  })
})
