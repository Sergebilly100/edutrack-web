import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ listFinancialProfiles: vi.fn(), listCashierCandidates: vi.fn() }))
vi.mock("@/modules/students/students.api", () => ({ listFinancialProfiles: mocks.listFinancialProfiles, listCashierCandidates: mocks.listCashierCandidates }))
import { StudentSearch } from "../components/StudentSearch"

const student = (id: string, lastName: string) => ({ id, firstName: "Jean", lastName, matricule: `M-${id}`, classId: "c", className: "6ème A" })

describe("StudentSearch – frappe en cours", () => {
  it("garde les suggestions précédentes (atténuées) pendant la frappe suivante, et Entrée ne valide pas une suggestion périmée", async () => {
    let release: (value: { data: ReturnType<typeof student>[] }) => void = () => undefined
    mocks.listFinancialProfiles
      .mockResolvedValueOnce({ data: [student("1", "Recette")] })
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    const onChange = vi.fn()
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StudentSearch schoolYearId="year" value={null} onChange={onChange} /></QueryClientProvider>)

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Je" } })
    expect(await screen.findByRole("option", { name: /RECETTE Jean/ })).toBeInTheDocument()

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Jea" } })
    await waitFor(() => expect(mocks.listFinancialProfiles).toHaveBeenCalledTimes(2))

    // Les suggestions de « Je » restent affichées, marquées occupées ; Entrée ne choisit pas à l'aveugle.
    expect(screen.getByRole("option", { name: /RECETTE Jean/ })).toBeInTheDocument()
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" })
    expect(onChange).not.toHaveBeenCalled()

    release({ data: [student("2", "Yao")] })
    expect(await screen.findByRole("option", { name: /YAO Jean/ })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" })
    expect(onChange).toHaveBeenCalledWith(student("2", "Yao"))
  })
})
