import { render, screen, fireEvent } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import StudentAbsencePanel from "@/modules/students/components/StudentAbsencePanel"

const state = vi.hoisted(() => ({ placeholder: true }))
const exportAbsences = vi.hoisted(() => vi.fn())

vi.mock("@/modules/students/hooks/useStudentAbsences", () => ({
  useStudentAbsences: () => ({
    queryEnabled: true,
    formValues: { from: "2026-05-01", to: "2026-05-31", class_id: "all", level_id: "all", subject: "", sms_status: "all", min_absences: 1 },
    setFormValues: vi.fn(),
    filters: { from: "2026-05-01", to: "2026-05-31", minAbsences: 1 },
    classesQuery: { data: [] },
    levelsQuery: { data: [] },
    subjectsOptions: [],
    statsQuery: {
      isLoading: false, isError: false, isPlaceholderData: state.placeholder,
      data: [{ studentId: "stu-1", studentName: "Bamba Mariam", className: "3ème A", classId: "cls-1", parentPhone: "2250701234567", parentPhone2: null, absenceCount: 3, excusedCount: 0, totalScheduled: 20, absenceRate: 15, smsSummary: "all_sent" }],
    },
    handleApply: vi.fn(),
    handleReset: vi.fn(),
  }),
}))
vi.mock("@/modules/students/components/StudentAbsenceDetail", () => ({
  default: ({ student }: { student: { studentName: string } | null }) => (student ? <p>Détail ouvert pour {student.studentName}</p> : null),
}))
vi.mock("@/modules/students/students.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/students/students.api")>()),
  exportStudentAbsences: exportAbsences,
}))

const renderPanel = () => render(
  <MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StudentAbsencePanel /></QueryClientProvider></MemoryRouter>,
)

describe("StudentAbsencePanel – nouveaux filtres en cours de chargement", () => {
  beforeEach(() => { vi.clearAllMocks(); state.placeholder = true })

  it("garde les résultats précédents affichés (zone occupée) sans proposer l'export ni le détail sur eux", () => {
    renderPanel()
    expect(screen.getAllByText("Bamba Mariam").length).toBeGreaterThan(0)
    expect(document.querySelector('[data-tour="students-absences-results"] [aria-busy="true"]')).not.toBeNull()
    expect(screen.getByRole("button", { name: "Export PDF" })).toBeDisabled()
  })

  it("garde : « Détail » d'une ligne de l'ancien filtre n'ouvre rien", () => {
    renderPanel()
    fireEvent.click(screen.getAllByRole("button", { name: "Détail" })[0]!)
    expect(screen.queryByText(/Détail ouvert pour/)).not.toBeInTheDocument()
  })

  it("une fois les nouveaux résultats arrivés, le détail et l'export reviennent", () => {
    state.placeholder = false
    renderPanel()
    expect(screen.getByRole("button", { name: "Export PDF" })).toBeEnabled()
    fireEvent.click(screen.getAllByRole("button", { name: "Détail" })[0]!)
    expect(screen.getByText("Détail ouvert pour Bamba Mariam")).toBeInTheDocument()
  })
})
