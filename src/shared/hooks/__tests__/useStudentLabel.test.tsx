import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }))
vi.mock("@/shared/api/client", () => ({ apiClient: { get: getMock } }))
// Le setup global simule useStudentLabel : ce test vérifie la vraie implémentation.
vi.unmock("@/shared/hooks/useStudentLabel")

import { studentLabelsFor, useStudentLabels } from "@/shared/hooks/useStudentLabel"

function LabelConsumer() {
  const labels = useStudentLabels()
  return (
    <div>
      <h1>{labels.plural}</h1>
      <p>{`Liste des ${labels.pluralLower}`}</p>
      <button type="button">{`Ajouter un ${labels.singularLower}`}</button>
    </div>
  )
}

const renderWithSchool = (data: Record<string, unknown>) => {
  getMock.mockResolvedValue({ data })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><LabelConsumer /></QueryClientProvider>)
}

describe("terme élève / étudiant d'après le type d'enseignement", () => {
  beforeEach(() => { getMock.mockReset() })

  it("règle pure : supérieur → étudiant ; primaire, secondaire, mixte, non renseigné → élève", () => {
    expect(studentLabelsFor("superieur")).toEqual({ singular: "Étudiant", plural: "Étudiants", singularLower: "étudiant", pluralLower: "étudiants" })
    for (const type of ["primaire", "secondaire", "mixte", null, undefined] as const) {
      expect(studentLabelsFor(type).plural).toBe("Élèves")
    }
  })

  it("une école du supérieur affiche « étudiant » partout", async () => {
    renderWithSchool({ teaching_type: "superieur" })
    expect(await screen.findByRole("heading", { name: "Étudiants" })).toBeInTheDocument()
    expect(screen.getByText("Liste des étudiants")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ajouter un étudiant" })).toBeInTheDocument()
  })

  it("le terme libre historique (student_label) n'est plus lu", async () => {
    renderWithSchool({ teaching_type: "secondaire", student_label: "Apprenant" })
    await vi.waitFor(() => expect(getMock).toHaveBeenCalledWith("/school/info"))
    expect(await screen.findByText("Liste des élèves")).toBeInTheDocument()
    expect(screen.queryByText(/apprenant/i)).not.toBeInTheDocument()
  })

  it("école mixte : « élève »", async () => {
    renderWithSchool({ teaching_type: "mixte" })
    await vi.waitFor(() => expect(getMock).toHaveBeenCalled())
    expect(screen.getByRole("heading", { name: "Élèves" })).toBeInTheDocument()
  })
})
