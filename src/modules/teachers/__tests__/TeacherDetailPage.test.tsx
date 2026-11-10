import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { blockTeacher, getTeacherById, getTeacherMonthlyAttendance } from "../teachers.api"
import TeacherDetailPage from "../TeacherDetailPage"

vi.mock("../teachers.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../teachers.api")>(),
  getTeacherById: vi.fn(),
  blockTeacher: vi.fn(),
  unblockTeacher: vi.fn(),
  getTeacherMonthlyAttendance: vi.fn(),
}))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }))
vi.mock("@/shared/hooks/useTourGuide", () => ({ useTourGuide: () => ({ run: false, stepIndex: 0, setStepIndex: vi.fn(), markDone: vi.fn() }) }))
vi.mock("@/shared/components/TourGuide", () => ({ TourGuide: () => null }))
vi.mock("@/shared/components", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/shared/components")>(),
  PageLayout: ({ actions, children }: { actions: React.ReactNode; children: React.ReactNode }) => <div>{actions}{children}</div>,
  OfflineDisabledFieldset: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock("@/modules/teachers/detail/TeacherMonthSummaryCard", () => ({ TeacherMonthSummaryCard: () => <div>synthèse</div> }))
vi.mock("@/modules/teachers/detail/TeacherWeekScheduleCard", () => ({ TeacherWeekScheduleCard: () => <div>edt</div> }))
vi.mock("@/modules/teachers/detail/TeacherDocumentsTab", () => ({ TeacherDocumentsTab: () => <div>docs</div> }))
vi.mock("@/modules/teachers/detail/TeacherAttendanceTab", () => ({ TeacherAttendanceTab: () => <div>présences</div> }))
vi.mock("@/modules/teachers/detail/TeacherInfosTab", () => ({
  TeacherInfosTab: ({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) => (
    <button type="button" onClick={() => onDirtyChange(true)}>rendre sale</button>
  ),
}))

const teacher = {
  id: "t1", fullName: "Mariam Coulibaly", firstName: "Mariam", lastName: "Coulibaly", type: "permanent", isActive: true, isBlocked: false,
  blockReason: null, phone: "2250701234567", email: "m@x.test", subjects: ["Français"], teachingAssignments: [], homeroomClasses: [],
}

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/teachers/t1"]}>
        <Routes><Route path="/teachers/:teacherId" element={<TeacherDetailPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe("TeacherDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getTeacherById).mockResolvedValue(teacher as never)
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({
      month: "2026-11", summary: { hoursPlanned: 2, hoursDone: 0 },
      rows: [{ date: "2020-01-01", startTime: "08:00", endTime: "09:00", attendanceStatus: "absent", hoursPlanned: 1, hoursDone: 0 }],
    } as never)
  })

  it("affiche la pastille d'absences à regarder seulement si le nombre est positif", async () => {
    renderPage()
    expect(await screen.findByText(/absence\(s\) à regarder/)).toBeInTheDocument()
    expect(screen.getByRole("tablist")).toBeInTheDocument()
  })

  it("n'affiche aucune pastille quand il n'y a rien à regarder", async () => {
    vi.mocked(getTeacherMonthlyAttendance).mockResolvedValue({ month: "2026-11", summary: { hoursPlanned: 0, hoursDone: 0 }, rows: [] } as never)
    renderPage()
    await screen.findByRole("tab", { name: /Présences/ })
    expect(screen.queryByText(/absence\(s\) à regarder/)).not.toBeInTheDocument()
  })

  it("range « Bloquer » dans le menu Actions et confirme avec les effets réels", async () => {
    vi.mocked(blockTeacher).mockResolvedValue(teacher as never)
    renderPage()
    expect(screen.queryByText("Bloquer le compte")).not.toBeInTheDocument()
    fireEvent.keyDown(await screen.findByRole("button", { name: /Actions/ }), { key: "Enter" })
    fireEvent.click(await screen.findByRole("menuitem", { name: "Bloquer le compte" }))
    expect(await screen.findByText(/Sa connexion n'est pas coupée/)).toBeInTheDocument()
    expect(screen.getByText(/catalogue des professeurs de l'emploi du temps/)).toBeInTheDocument()
    expect(screen.getByText(/signaux du tableau de bord/)).toBeInTheDocument()
    const confirm = screen.getByRole("button", { name: "Confirmer le blocage" })
    expect(confirm).toBeDisabled()
    fireEvent.change(screen.getByTestId("teacher-block-reason-input"), { target: { value: "Dossier RH incomplet" } })
    fireEvent.click(confirm)
    await waitFor(() => expect(blockTeacher).toHaveBeenCalledWith("t1", "Dossier RH incomplet"))
  })

  it("demande confirmation avant de quitter l'onglet Infos avec des modifications non enregistrées", async () => {
    renderPage()
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Infos" }))
    fireEvent.click(await screen.findByRole("button", { name: "rendre sale" }))
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Présences/ }))
    expect(await screen.findByText("Quitter sans enregistrer ?")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Rester" }))
    expect(screen.getByRole("button", { name: "rendre sale" })).toBeInTheDocument()
  })
})
