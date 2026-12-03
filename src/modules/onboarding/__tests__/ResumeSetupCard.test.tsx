import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { sharedMock, statusMock } = vi.hoisted(() => ({ sharedMock: vi.fn(), statusMock: vi.fn() }))

vi.mock("@/shared/api/school-info.query", () => ({ schoolInfoQuery: { queryKey: ["school", "info"], queryFn: sharedMock } }))
vi.mock("@/modules/onboarding/onboarding.api", () => ({ fetchOnboardingStatus: statusMock }))

import { ResumeSetupCard } from "@/modules/onboarding/ResumeSetupCard"
import { useAuthStore, type AuthUser } from "@/shared/store/auth.store"

const director: AuthUser = {
  id: "d1", name: "D", role: "director", phone: null, email: null, profilePhotoUrl: null,
  mustChangePassword: false, tenantId: "school_a", schemaName: "school_a", plan: "standard",
}
const status = {
  schoolId: "s", schoolInfoComplete: true, activeYear: true, levels: true, subjects: false,
  rooms: false, fees: false, teachers: false, missing: ["subjects", "rooms", "fees"], canComplete: false,
  schoolInfoConfirmed: true,
}

const mount = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => render(
  <QueryClientProvider client={client}>
    <MemoryRouter><ResumeSetupCard /></MemoryRouter>
  </QueryClientProvider>,
)

describe("tableau de bord : configuration à terminer", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ user: director })
    sharedMock.mockResolvedValue({ onboarding_completed: false })
    statusMock.mockResolvedValue(status)
  })

  it("indique l’avancement et ramène à l’assistant, sans moyen de la masquer", async () => {
    mount()
    expect(await screen.findByText("3 prérequis sur 6. Reprise à l’étape 1 : Infos école.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Reprendre la configuration" })).toHaveAttribute("href", "/onboarding")
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("étape 1 jamais validée : repasse par la présentation", async () => {
    statusMock.mockResolvedValue({ ...status, schoolInfoConfirmed: false, currentStep: 2 })
    mount()
    // « Infos école » ne compte pas encore : 2 prérequis au lieu de 3.
    expect(await screen.findByText("2 prérequis sur 6. Reprise à l’étape 1 : Infos école.")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Reprendre la configuration" })).toHaveAttribute("href", "/bienvenue")
  })

  it.each([
    [2, "Reprise à l’étape 2 : Référentiel scolaire."],
    // Étape 4 plus accessible : la première incomplète, comme dans l’assistant.
    [4, "Reprise à l’étape 2 : Référentiel scolaire."],
  ])("annonce l’étape sur laquelle l’assistant rouvrira (quittée : %i)", async (currentStep, expected) => {
    statusMock.mockResolvedValue({ ...status, currentStep })
    mount()
    expect(await screen.findByText(`3 prérequis sur 6. ${expected}`)).toBeInTheDocument()
  })

  it("transmet l’état à jour à l’assistant, pour qu’il rouvre sur la bonne étape", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(["onboarding-status", "s"], status)
    const fresh = { ...status, subjects: true, rooms: true, fees: true, canComplete: true }
    statusMock.mockResolvedValue(fresh)
    mount(client)
    await waitFor(() => expect(client.getQueryData(["onboarding-status", "s"])).toEqual(fresh))
  })

  it("signale que l’année scolaire doit être ouverte par IvoirEdu", async () => {
    statusMock.mockResolvedValue({ ...status, activeYear: false })
    mount()
    expect(await screen.findByText(/L’année scolaire doit être ouverte par l’équipe IvoirEdu/)).toBeInTheDocument()
  })

  it("prérequis remplis : reste à finaliser", async () => {
    statusMock.mockResolvedValue({ ...status, subjects: true, rooms: true, fees: true, canComplete: true })
    mount()
    expect(await screen.findByText("6 prérequis sur 6. Il reste à finaliser la configuration.")).toBeInTheDocument()
  })

  it.each([[{ onboarding_completed: true }], [{}]])("absente si la configuration n’est pas signalée ouverte (%o)", async (school) => {
    sharedMock.mockResolvedValue(school)
    mount()
    await waitFor(() => expect(sharedMock).toHaveBeenCalled())
    expect(screen.queryByText("Configuration à terminer")).not.toBeInTheDocument()
    expect(statusMock).not.toHaveBeenCalled()
  })

  it("réservée au directeur", () => {
    useAuthStore.setState({ user: { ...director, role: "staff" } })
    mount()
    expect(screen.queryByText("Configuration à terminer")).not.toBeInTheDocument()
    expect(sharedMock).not.toHaveBeenCalled()
  })
})
