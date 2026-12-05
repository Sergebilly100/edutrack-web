import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { overviewMock, updateMock, permissions } = vi.hoisted(() => ({ overviewMock: vi.fn(), updateMock: vi.fn(), permissions: { canEdit: true } }))
vi.mock("../enrollments.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../enrollments.api")>()),
  getStudentDocumentsOverview: overviewMock,
  updateStudentDocument: updateMock,
}))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => permissions.canEdit }) }))
vi.mock("@/shared/hooks/useNetworkStatus", () => ({ useNetworkStatus: () => ({ isOnline: true }) }))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock("@/shared/components/PageLayout", () => ({ PageLayout: ({ title, children }: { title: string; children: React.ReactNode }) => <main><h1>{title}</h1>{children}</main> }))

import EnrollmentDocumentsPage from "../EnrollmentDocumentsPage"

const document = (status: "missing" | "provided") => ({
  id: "d1", studentId: "s1", documentTypeId: "t1", documentTypeName: "Extrait de naissance", isMandatory: true, isActive: true,
  status, fileUrl: null, r2Key: null, providedAt: null, notes: null,
})
const student = { firstName: "Mohamed Ady", lastName: "Koffi", matricule: "ETS-234982", className: "6ème 1", schoolYearLabel: "2026-2027", enrollmentStatus: "pending_cashier" as const }

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <MemoryRouter initialEntries={["/enrollments/students/s1/documents"]}>
      <Routes><Route path="/enrollments/students/:studentId/documents" element={<EnrollmentDocumentsPage />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
)

describe("Documents du dossier", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    permissions.canEdit = true
    overviewMock.mockResolvedValue({ documents: [document("provided")], student })
    updateMock.mockResolvedValue(document("missing"))
  })

  it("rappelle l’élève : nom, matricule, classe, année et statut", async () => {
    renderPage()
    expect(await screen.findByRole("heading", { name: "KOFFI Mohamed Ady" })).toBeInTheDocument()
    for (const text of ["Matricule ETS-234982", "6ème 1", "2026-2027", "En attente de caisse"]) expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByRole("complementary", { name: "Récapitulatif des pièces" })).toHaveTextContent("1 / 1 pièce obligatoire reçue")
    expect(overviewMock).toHaveBeenCalledTimes(1)
  })

  it("signale un matricule absent", async () => {
    overviewMock.mockResolvedValue({ documents: [document("missing")], student: { ...student, matricule: null } })
    renderPage()
    expect(await screen.findByText("Matricule non renseigné")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "À renouveler" })).not.toBeInTheDocument()
  })

  it("demande le renouvellement d’une pièce reçue", async () => {
    renderPage()
    const row = await screen.findByRole("listitem", { name: "Extrait de naissance" })
    fireEvent.click(within(row).getByRole("button", { name: "À renouveler" }))
    await waitFor(() => expect(updateMock).toHaveBeenCalledWith("d1", { status: "to_renew" }))
  })

  it("reste en lecture sans le droit de modifier", async () => {
    permissions.canEdit = false
    renderPage()
    await screen.findByRole("listitem", { name: "Extrait de naissance" })
    expect(screen.queryByRole("button", { name: "À renouveler" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Remplacer" })).not.toBeInTheDocument()
  })
})
