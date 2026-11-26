import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const search = vi.hoisted(() => vi.fn())
vi.mock("../finance.api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../finance.api")>()), searchRecoveryStudents: search }))

import { RecoveryStudentSearch } from "../components/RecoveryStudentSearch"

const labels = { singular: "Élève", plural: "Élèves", singularLower: "élève", pluralLower: "élèves" }
const student = {
  studentId: "s1", name: "Fatou Koné", matricule: "M-100", status: "late", expected: 60000, paid: 20000, remaining: 40000, daysLate: 12,
  classId: "c1", className: "6ème A", levelId: "l1", levelName: "6ème",
}
const result = (students: unknown[], totalPages = 1) => ({ students, pagination: { page: 1, limit: 20, total: students.length, totalPages } })

const mount = (props: Partial<Parameters<typeof RecoveryStudentSearch>[0]> = {}) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><RecoveryStudentSearch schoolYearId="y1" labels={labels as never} canOpenStudent {...props} /></MemoryRouter>
  </QueryClientProvider>,
)

describe("Recouvrement – recherche d'un élève", () => {
  beforeEach(() => { search.mockReset().mockResolvedValue(result([student])) })

  it("n'interroge rien sous 2 caractères et le dit", async () => {
    mount()
    fireEvent.change(screen.getByLabelText("Rechercher un élève dans le recouvrement"), { target: { value: "f" } })
    expect(await screen.findByText("Saisissez au moins 2 caractères.")).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(search).not.toHaveBeenCalled()
  })

  it("cherche après une pause, limite la recherche au niveau et à la classe choisis, et situe l'élève", async () => {
    mount({ levelId: "l1", classId: "c1" })
    fireEvent.change(screen.getByLabelText("Rechercher un élève dans le recouvrement"), { target: { value: "fat" } })
    await waitFor(() => expect(search).toHaveBeenCalledWith(expect.objectContaining({ schoolYearId: "y1", search: "fat", levelId: "l1", classId: "c1", page: 1 })), { timeout: 1500 })
    expect(await screen.findByText("Fatou Koné")).toBeInTheDocument()
    expect(screen.getByText(/M-100 · 6ème A \(6ème\)/)).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent("1 résultat")
    expect(screen.getByRole("link")).toHaveAttribute("href", expect.stringContaining("schoolYearId=y1"))
  })

  it("explique l'absence de résultat et se vide avec le bouton dédié", async () => {
    search.mockResolvedValue(result([]))
    mount()
    const input = screen.getByLabelText("Rechercher un élève dans le recouvrement")
    fireEvent.change(input, { target: { value: "zzz" } })
    expect(await screen.findByText("Aucun élève trouvé", {}, { timeout: 1500 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Effacer la recherche" }))
    expect(input).toHaveValue("")
    expect(screen.queryByText("Aucun élève trouvé")).toBeNull()
  })

  it("sans droit payments.view, les résultats ne sont pas des liens", async () => {
    mount({ canOpenStudent: false })
    fireEvent.change(screen.getByLabelText("Rechercher un élève dans le recouvrement"), { target: { value: "fat" } })
    expect(await screen.findByText("Fatou Koné", {}, { timeout: 1500 })).toBeInTheDocument()
    expect(screen.queryByRole("link")).toBeNull()
  })
})
