import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { permissionsMock, smsMock, endOfYearMock, conductMock } = vi.hoisted(() => ({ permissionsMock: vi.fn(), smsMock: vi.fn(), endOfYearMock: vi.fn(), conductMock: vi.fn() }))

vi.mock("@/modules/academic/academic.api", () => ({ fetchConductDecisionWorkspace: conductMock }))
vi.mock("@/modules/auth/auth.api", () => ({ getMyPermissions: permissionsMock }))
vi.mock("@/modules/subscriptions/subscriptions.api", () => ({ getSmsFeatureSettings: smsMock }))
vi.mock("@/modules/class-decisions/class-decisions.api", () => ({ getEndOfYearReviewStatus: endOfYearMock }))

import StaffWelcome from "@/modules/welcome/StaffWelcome"
import { useAuthStore, type AuthUser } from "@/shared/store/auth.store"

// Le poste est volontairement renseigné : il ne doit rien changer à la présentation.
const member: AuthUser = {
  id: "s1", name: "Awa Traoré", role: "staff", phone: null, email: null, profilePhotoUrl: null,
  mustChangePassword: false, tenantId: "school_a", schemaName: "school_a", plan: "standard", primaryPosition: "Secrétariat",
}

const mount = (mode: "ready" | "replay" = "ready") => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/ecran"]}>
      <Routes>
        <Route path="/ecran" element={<StaffWelcome mode={mode} />} />
        <Route path="/dashboard" element={<p>Écran tableau de bord</p>} />
        <Route path="/aide" element={<p>Centre d’aide</p>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
)

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const title = (name: string) => screen.findByRole("heading", { level: 1, name })

describe("présentation du personnel", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ user: member, permissions: [] })
    permissionsMock.mockResolvedValue(["students.view", "schedule.view", "rooms.view"])
    smsMock.mockResolvedValue({ monetize_parent_alerts: false })
    endOfYearMock.mockResolvedValue({ visible: false })
    conductMock.mockResolvedValue({ decisionScopes: [] })
  })

  it("peu d’accès : espaces ouverts, puis un écran par fenêtre avec le repère des espaces", async () => {
    mount()
    await title("Bonjour, Awa Traoré")
    expect(screen.getByText("En plus du tableau de bord, la direction vous a ouvert :")).toBeInTheDocument()
    expect(screen.queryByText(/Secrétariat|Poste/)).not.toBeInTheDocument()
    expect(within(screen.getByRole("list", { name: "Espaces ouverts" })).getByText("Élèves, Emploi du temps, Salles & QR Codes")).toBeInTheDocument()
    expect(screen.getByText("Écran 1 sur 4")).toBeInTheDocument()
    expect(useAuthStore.getState().permissions).toContain("students.view")

    click("Voir mes espaces")
    await title("Élèves")
    expect(screen.getByText("Vie scolaire · Consulter les fiches et les dossiers.")).toBeInTheDocument()
    const rail = screen.getByRole("navigation", { name: "Vos espaces" })
    expect(within(rail).getByText("Élèves")).toHaveAttribute("aria-current", "step")
    click("Suivant")
    await title("Emploi du temps")
    click("Suivant")
    await title("Salles & QR Codes")
    click("Entrer dans IvoirEdu")
    expect(screen.getByText("Écran tableau de bord")).toBeInTheDocument()
  })

  it("beaucoup d’accès : un écran par espace, avec la liste de ses fenêtres", async () => {
    permissionsMock.mockResolvedValue(["students.view", "enrollments.view", "payments.view", "payments.record"])
    mount()
    await title("Bonjour, Awa Traoré")
    click("Voir mes espaces")
    await title("Vie scolaire")
    expect(screen.getByText("Inscriptions")).toBeInTheDocument()
    expect(screen.queryByRole("navigation", { name: "Vos espaces" })).not.toBeInTheDocument()
    click("Suivant")
    await title("Finance")
    expect(screen.getByText("Enregistrer un versement : un reçu numéroté est créé.")).toBeInTheDocument()
    click("Suivant")
    await title("Administration")
  })

  it("aucun accès : l’écran le dit, sans « Passer »", async () => {
    permissionsMock.mockResolvedValue([])
    mount()
    await title("Votre compte est prêt")
    expect(screen.queryByRole("button", { name: "Passer" })).not.toBeInTheDocument()
    expect(screen.queryByText(/Écran 1 sur/)).not.toBeInTheDocument()
    click("Aller au tableau de bord")
    expect(screen.getByText("Écran tableau de bord")).toBeInTheDocument()
  })

  it("droits illisibles : jamais « aucun accès », mais « Réessayer »", async () => {
    permissionsMock.mockRejectedValueOnce(new Error("réseau")).mockResolvedValue(["students.view"])
    mount()
    await title("Impossible de lire vos accès")
    expect(screen.queryByText("Votre compte est prêt")).not.toBeInTheDocument()
    click("Réessayer")
    await title("Bonjour, Awa Traoré")
  })

  it("abonnements : présentés seulement si l’école les utilise", async () => {
    permissionsMock.mockResolvedValue(["subscriptions.view"])
    mount()
    await title("Votre compte est prêt")
    expect(smsMock).toHaveBeenCalledOnce()
  })

  it("abonnements actifs : la fenêtre est présentée", async () => {
    permissionsMock.mockResolvedValue(["subscriptions.view"])
    smsMock.mockResolvedValue({ monetize_parent_alerts: true })
    mount()
    await title("Bonjour, Awa Traoré")
    click("Voir mes espaces")
    await title("Abonnements parents")
  })

  it("« Passer » entre dans l’application ; « Revoir la présentation » revient à l’aide", async () => {
    mount("replay")
    await title("Bonjour, Awa Traoré")
    click("Passer")
    expect(screen.getByText("Centre d’aide")).toBeInTheDocument()
  })

  it("ne demande les abonnements et la fin d’année qu’aux comptes concernés", async () => {
    mount()
    await title("Bonjour, Awa Traoré")
    expect(smsMock).not.toHaveBeenCalled()
    expect(endOfYearMock).not.toHaveBeenCalled()
    expect(conductMock).not.toHaveBeenCalled()
  })

  it("conduite : présentée seulement pendant une revue ouverte, comme au menu", async () => {
    permissionsMock.mockResolvedValue(["conduct.finalize"])
    const closed = mount()
    await title("Votre compte est prêt")
    closed.unmount()

    conductMock.mockResolvedValue({ decisionScopes: [{ schoolYearStatus: "active", reviewOpen: true, isClosed: false, studentCount: 30, pendingCount: 4 }] })
    mount()
    await title("Bonjour, Awa Traoré")
    click("Voir mes espaces")
    await title("Conduite")
    expect(screen.getByText("Académique · Arrêter les décisions de conduite.")).toBeInTheDocument()
  })
})
