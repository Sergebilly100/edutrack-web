import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const { updatePolicy, createAssignment, fetchPolicy, listClassesMock, fetchEducators } = vi.hoisted(() => ({
  updatePolicy: vi.fn().mockResolvedValue({ mode: "direction", coefficient: 2 }),
  createAssignment: vi.fn().mockResolvedValue({ assignment: { id: "a1" } }),
  fetchPolicy: vi.fn().mockResolvedValue({ mode: "homeroom", coefficient: 1 }),
  listClassesMock: vi.fn(),
  fetchEducators: vi.fn(),
}))

vi.mock("@/modules/academic/academic.api", () => ({
  listSchoolYears: async () => [
    { id: "y0", label: "2025-2026", status: "closed" },
    { id: "y1", label: "2026-2027", status: "active" },
  ],
  fetchConductPolicy: (...args: unknown[]) => fetchPolicy(...args),
  updateConductPolicy: (...args: unknown[]) => updatePolicy(...args),
  fetchEducatorAssignments: async () => ({ assignments: [] }),
  fetchEligibleEducators: () => fetchEducators(),
  listClasses: (...args: unknown[]) => listClassesMock(...args),
  listLevels: async () => [{ id: "l1", name: "6e" }],
  createEducatorAssignment: (...args: unknown[]) => createAssignment(...args),
  deleteEducatorAssignment: vi.fn(),
}))

import { ConductSettings } from "./ConductSettings"

beforeAll(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
})

const renderSettings = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConductSettings canEditPolicy canManageAssignments />
  </QueryClientProvider>,
)

describe("ConductSettings", () => {
  beforeEach(() => {
    listClassesMock.mockReset()
    listClassesMock.mockResolvedValue({ classes: [{ id: "c1", name: "6e A" }] })
    fetchEducators.mockReset()
    fetchEducators.mockResolvedValue({ users: [{ id: "u1", name: "Éducatrice Koffi" }] })
  })
  afterEach(() => {
    fetchPolicy.mockReset()
    fetchPolicy.mockResolvedValue({ mode: "homeroom", coefficient: 1 })
  })
  it("enregistre le décideur et le coefficient de l’année", async () => {
    renderSettings()
    fireEvent.click(await screen.findByRole("combobox", { name: "Responsable de la décision" }))
    fireEvent.click(screen.getByRole("option", { name: "Direction de l’école (responsable)" }))
    fireEvent.change(screen.getByLabelText("Coefficient annuel"), { target: { value: "2" } })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }))
    await waitFor(() => expect(updatePolicy).toHaveBeenCalledWith("y1", { mode: "direction", coefficient: 2 }))
  })

  it("affecte un éducateur habilité à une classe en mode délégué", async () => {
    renderSettings()
    fireEvent.click(await screen.findByRole("combobox", { name: "Responsable de la décision" }))
    fireEvent.click(screen.getByRole("option", { name: "Éducateur délégué (personnel administratif)" }))
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Classe ou niveau" })).toBeEnabled())
    fireEvent.click(screen.getByRole("combobox", { name: "Classe ou niveau" }))
    fireEvent.click(await screen.findByRole("option", { name: "6e A" }))
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Éducateur" })).toBeEnabled())
    fireEvent.click(screen.getByRole("combobox", { name: "Éducateur" }))
    fireEvent.click(await screen.findByRole("option", { name: "Éducatrice Koffi" }))
    fireEvent.click(screen.getByRole("button", { name: "Affecter" }))
    await waitFor(() => expect(createAssignment).toHaveBeenCalledWith({ user_id: "u1", class_id: "c1" }))
    expect(listClassesMock).toHaveBeenCalledWith("y1")
  })

  it("affiche le statut de chaque année et ouvre l’année en cours par défaut", async () => {
    renderSettings()
    expect(await screen.findByText("En cours")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("combobox", { name: "Année scolaire" }))
    expect(screen.getByRole("option", { name: "2025-2026 · Archivée" })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "2026-2027 · En cours" })).toBeInTheDocument()
  })

  it("met une année archivée en lecture seule", async () => {
    fetchPolicy.mockResolvedValue({ mode: "delegated", coefficient: 1 })
    renderSettings()
    fireEvent.click(await screen.findByRole("combobox", { name: "Année scolaire" }))
    fireEvent.click(screen.getByRole("option", { name: "2025-2026 · Archivée" }))
    expect(await screen.findByText(/Année archivée : la politique de conduite est en consultation seule/)).toBeInTheDocument()
    await waitFor(() => expect(fetchPolicy).toHaveBeenLastCalledWith("y0"))
    expect(screen.getByRole("combobox", { name: "Responsable de la décision" })).toBeDisabled()
    expect(screen.getByLabelText("Coefficient annuel")).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Enregistrer" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Affecter" })).not.toBeInTheDocument()
    expect(screen.getByText("Les affectations d’éducateurs se gèrent sur l’année en cours.")).toBeInTheDocument()
  })

  it("explique une liste de classes ou d’éducateurs vide au lieu d’un menu vide", async () => {
    listClassesMock.mockResolvedValue({ classes: [] })
    fetchEducators.mockResolvedValue({ users: [] })
    fetchPolicy.mockResolvedValue({ mode: "delegated", coefficient: 1 })
    renderSettings()
    expect(await screen.findByText("Aucune classe dans l’année en cours")).toBeInTheDocument()
    expect(screen.getByText("Aucun éducateur habilité")).toBeInTheDocument()
    expect(screen.getByText(/Créez-le dans « Utilisateurs administratifs »/)).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Classe ou niveau" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Affecter" })).toBeDisabled()
  })

  it("explique la migration manquante puis relance la politique", async () => {
    fetchPolicy.mockRejectedValueOnce({ isAxiosError: true, response: { status: 503, data: { code: "CONDUCT_MIGRATION_REQUIRED" } } })
    renderSettings()
    expect(await screen.findByText(/migration de conduite de cette école/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }))
    expect(await screen.findByRole("combobox", { name: "Responsable de la décision" })).toBeInTheDocument()
    expect(fetchPolicy).toHaveBeenCalledTimes(2)
  })
})
