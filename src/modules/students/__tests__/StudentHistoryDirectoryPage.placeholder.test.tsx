import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const listHistoryProfiles = vi.hoisted(() => vi.fn())
const listStudents = vi.hoisted(() => vi.fn())
const listSchoolYears = vi.hoisted(() => vi.fn())
const listLevels = vi.hoisted(() => vi.fn())
vi.mock("@/modules/students/students.api", () => ({ listHistoryProfiles, listStudents }))
vi.mock("@/modules/academic/academic.api", () => ({ listSchoolYears, listLevels }))
import StudentHistoryDirectoryPage from "../StudentHistoryDirectoryPage"

const student = (id: string, lastName: string) => ({ id, firstName: "Aya", lastName, matricule: `MAT-${id}` })
const page = (items: ReturnType<typeof student>[], pageNumber: number, totalPages: number) => ({
  data: items,
  pagination: { page: pageNumber, limit: 20, total: 40, totalPages },
})

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/students/history"]}><Routes>
      <Route path="/students/history" element={<StudentHistoryDirectoryPage />} />
      <Route path="/students/:studentId/history" element={<p>Historique ouvert</p>} />
    </Routes></MemoryRouter>
  </QueryClientProvider>,
)

describe("StudentHistoryDirectoryPage – changement de page ou de recherche sans clignotement", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
    listSchoolYears.mockResolvedValue([])
    listLevels.mockResolvedValue([])
  })

  it("pagination : garde la page affichée, atténuée et marquée occupée, jusqu'à l'arrivée de la suivante", async () => {
    let release: (value: ReturnType<typeof page>) => void = () => undefined
    listHistoryProfiles
      .mockResolvedValueOnce(page([student("1", "Koné")], 1, 2))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    renderPage()
    expect(await screen.findByText("KONÉ Aya")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Suivant" }))

    // Pendant l'attente : la page précédente reste, rien ne la remplace (ni vide, ni erreur), la zone est occupée.
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getByText("KONÉ Aya")).toBeInTheDocument()
    expect(screen.queryByText("Aucun dossier trouvé")).not.toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("Recherche des dossiers…")

    release(page([student("2", "Yao")], 2, 2))
    expect(await screen.findByText("YAO Aya")).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
    expect(screen.queryByText("KONÉ Aya")).not.toBeInTheDocument()
  })

  it("recherche : la liste ne disparaît pas pendant la frappe puis le chargement, et « aucun dossier » n'apparaît pas à tort", async () => {
    let release: (value: ReturnType<typeof page>) => void = () => undefined
    listHistoryProfiles
      .mockResolvedValueOnce(page([student("1", "Koné")], 1, 1))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    renderPage()
    expect(await screen.findByText("KONÉ Aya")).toBeInTheDocument()

    fireEvent.change(screen.getByRole("searchbox", { name: "Nom ou matricule" }), { target: { value: "Yao" } })

    // Frappe en cours (terme pas encore temporisé) puis requête lente : la liste précédente reste.
    expect(screen.getByText("KONÉ Aya")).toBeInTheDocument()
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
    await waitFor(() => expect(listHistoryProfiles).toHaveBeenCalledWith(expect.objectContaining({ search: "Yao" })))
    expect(screen.getByText("KONÉ Aya")).toBeInTheDocument()
    expect(screen.queryByText("Aucun dossier trouvé")).not.toBeInTheDocument()

    release(page([student("2", "Yao")], 1, 1))
    expect(await screen.findByText("YAO Aya")).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
  })

  it("garde : un dossier de l'ancienne recherche ne s'ouvre pas tant que la nouvelle n'est pas arrivée", async () => {
    listHistoryProfiles
      .mockResolvedValueOnce(page([student("1", "Koné")], 1, 1))
      .mockImplementationOnce(() => new Promise(() => undefined))
    renderPage()
    expect(await screen.findByText("KONÉ Aya")).toBeInTheDocument()

    fireEvent.change(screen.getByRole("searchbox", { name: "Nom ou matricule" }), { target: { value: "Yao" } })
    await waitFor(() => expect(listHistoryProfiles).toHaveBeenCalledWith(expect.objectContaining({ search: "Yao" })))
    fireEvent.click(screen.getByRole("link", { name: "Ouvrir le dossier" }))

    expect(screen.queryByText("Historique ouvert")).not.toBeInTheDocument()
    expect(screen.getByText("KONÉ Aya")).toBeInTheDocument()
  })
})
