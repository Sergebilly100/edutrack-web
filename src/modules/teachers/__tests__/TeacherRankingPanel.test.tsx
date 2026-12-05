import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { TeacherRankingPanel } from "../TeachersPage"
import { getTeacherCompliance, getTeachers, type TeacherListItem } from "../teachers.api"

vi.mock("../teachers.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../teachers.api")>(),
  getTeacherCompliance: vi.fn(),
  getTeachers: vi.fn(),
}))

vi.mock("@/shared/hooks/useStudentLabel", () => ({
  useStudentLabels: () => ({ singularLower: "élève", pluralLower: "élèves" }),
}))

const permissions = vi.hoisted(() => ({ canView: true }))
vi.mock("@/shared/hooks/usePermissions", () => ({
  usePermissions: () => ({ hasPermission: () => permissions.canView }),
}))

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<TeacherRankingPanel teachers={teachers} />} />
        <Route path="/teachers/:teacherId" element={<p>Profil ouvert</p>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
)

const teachers = [
  { id: "sans-cours", subjects: ["Maths"] },
  { id: "partiel", subjects: ["Maths"] },
  { id: "sans-pointage", subjects: ["Maths"] },
] as TeacherListItem[]

const compliance = [
  { teacherId: "sans-cours", teacherName: "A Sans cours", totalScheduled: 0, hasScheduledLessons: false,
    totalCheckins: 0, totalCheckouts: 0, complianceRate: 100, scanEndRate: 100,
    roomCorrectRate: 100, rollcallRate: 100, attendanceRate: 100, rank: 1 },
  { teacherId: "partiel", teacherName: "B Partiel", totalScheduled: 2, hasScheduledLessons: true,
    totalCheckins: 1, totalCheckouts: 1, complianceRate: 60, scanEndRate: 100,
    roomCorrectRate: 50, rollcallRate: 50, attendanceRate: 50, rank: 2 },
  { teacherId: "sans-pointage", teacherName: "C Sans pointage", totalScheduled: 1, hasScheduledLessons: true,
    totalCheckins: 0, totalCheckouts: 0, complianceRate: 0, scanEndRate: 0,
    roomCorrectRate: 0, rollcallRate: 0, attendanceRate: 0, rank: 3 },
]

describe("TeacherRankingPanel", () => {
  beforeEach(() => {
    permissions.canView = true
    vi.mocked(getTeachers).mockResolvedValue({
      data: teachers,
      pagination: { page: 1, limit: 200, total: teachers.length, totalPages: 1 },
    })
    vi.mocked(getTeacherCompliance).mockResolvedValue(compliance)
  })

  it("explique le 100 % sans cours, garde les autres scores et utilise le taux corrigé dans les statistiques", async () => {
    mount()

    const unscheduled = await screen.findByTestId("ranking-row-sans-cours")
    expect(within(unscheduled).getByText("Aucun cours programmé ce mois")).toBeInTheDocument()
    expect(within(unscheduled).getAllByText(/100 %/)).toHaveLength(5)
    // Sans cours programmé : pastilles grises, jamais rouges.
    for (const label of ["Présence : 100 %", "Scan fin de cours : 100 %", "Salle correcte : 100 %", "Pointage élèves : 100 %"]) {
      expect(within(unscheduled).getByLabelText(label)).toHaveClass("text-muted-foreground")
      expect(within(unscheduled).getByLabelText(label)).not.toHaveClass("text-danger-strong")
    }

    const partial = screen.getByTestId("ranking-row-partiel")
    expect(within(partial).getByText("60 %")).toBeInTheDocument()
    expect(within(partial).getByLabelText("Scan fin de cours : 100 %")).toHaveClass("text-success-soft-foreground")
    expect(within(partial).getByLabelText("Présence : 50 %")).toHaveClass("text-warning-strong")
    expect(within(partial).queryByText("Aucun cours programmé ce mois")).not.toBeInTheDocument()
    const missing = screen.getByTestId("ranking-row-sans-pointage")
    expect(within(missing).getByText("0 %", { selector: "span.font-bold" })).toBeInTheDocument()
    expect(within(missing).getByLabelText("Présence : 0 %")).toHaveClass("text-danger-strong")
    expect(screen.getByText("Meilleur taux").parentElement).toHaveTextContent("100 %")
    expect(screen.getByText("Moyenne").parentElement).toHaveTextContent("53 %")
    expect(screen.getByText("1 - 3 sur 3 professeurs")).toBeInTheDocument()
    const rows = screen.getAllByTestId(/^ranking-row-/)
    expect(rows.map((row) => row.getAttribute("data-testid"))).toEqual([
      "ranking-row-sans-cours", "ranking-row-partiel", "ranking-row-sans-pointage",
    ])
    await waitFor(() => expect(getTeachers).toHaveBeenCalled())
  })

  it("exclut un professeur sans matière ni classe du classement, du meilleur taux et de la moyenne", async () => {
    vi.mocked(getTeacherCompliance).mockResolvedValue([
      { ...compliance[0]!, teacherId: "non-affecte", teacherName: "Z Non affecté", isRankable: false },
      compliance[1]!,
    ])
    mount()
    const excluded = await screen.findByTestId("ranking-row-non-affecte")
    expect(within(excluded).queryByText(/%/)).not.toBeInTheDocument()
    expect(within(excluded).getByLabelText("Rang : non classé")).toHaveTextContent("-")
    expect(within(excluded).getByLabelText("Taux de conformité : non classé")).toHaveTextContent("-")
    expect(screen.getByText("Professeurs classés").parentElement).toHaveTextContent("1")
    expect(screen.getByText("Meilleur taux").parentElement).toHaveTextContent("60 %")
    expect(screen.getByText("Moyenne").parentElement).toHaveTextContent("60 %")
    expect(screen.getAllByTestId(/^ranking-row-/).map((row) => row.getAttribute("data-testid"))).toEqual(["ranking-row-partiel", "ranking-row-non-affecte"])
  })

  it("ouvre le profil au clic quand la permission est accordée", async () => {
    mount()
    fireEvent.click(await screen.findByRole("link", { name: "B Partiel" }))
    expect(screen.getByText("Profil ouvert")).toBeInTheDocument()
  })

  it("reste sans lien ni navigation sans la permission de voir les professeurs", async () => {
    permissions.canView = false
    mount()
    fireEvent.click(await screen.findByTestId("ranking-row-partiel"))
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
    expect(screen.queryByText("Profil ouvert")).not.toBeInTheDocument()
  })
})
