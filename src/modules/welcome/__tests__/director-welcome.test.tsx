import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { schoolMock, statusMock, sharedMock, progressMock } = vi.hoisted(() => ({
  schoolMock: vi.fn(), statusMock: vi.fn(), sharedMock: vi.fn(), progressMock: vi.fn(),
}))

vi.mock("@/modules/onboarding/onboarding.api", () => ({
  fetchSchoolInfo: schoolMock, fetchOnboardingStatus: statusMock, saveOnboardingProgress: progressMock,
}))
vi.mock("@/shared/api/school-info.query", () => ({
  schoolInfoQuery: { queryKey: ["school", "info"], queryFn: sharedMock },
}))

import DirectorDiscovery from "@/modules/welcome/DirectorDiscovery"
import DirectorIntro from "@/modules/welcome/DirectorIntro"
import { parentAlertsText } from "@/modules/welcome/director-discovery"
import { useAuthStore, type AuthUser } from "@/shared/store/auth.store"

const director: AuthUser = {
  id: "d1", name: "Mariam Koné", role: "director", phone: null, email: null, profilePhotoUrl: null,
  mustChangePassword: false, tenantId: "school_a", schemaName: "school_a", plan: "standard",
}

const mount = (element: React.ReactElement) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/ecran"]}>
      <Routes>
        <Route path="/ecran" element={element} />
        <Route path="/dashboard" element={<p>Tableau de bord</p>} />
        <Route path="/onboarding" element={<p>Assistant</p>} />
        <Route path="/aide" element={<p>Centre d’aide</p>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>,
)

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const title = (name: string) => screen.findByRole("heading", { level: 1, name })

describe("accueil du directeur avant l’assistant", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    progressMock.mockResolvedValue(undefined)
    useAuthStore.setState({ user: director })
    schoolMock.mockResolvedValue({ id: "s", name: "Groupe Scolaire Les Palmiers", onboarding_completed: false })
  })

  it("souhaite la bienvenue puis présente les cinq étapes avant l’assistant", async () => {
    mount(<DirectorIntro />)
    await title("Bienvenue, Mariam Koné")
    expect(screen.getByText(/Préparons Groupe Scolaire Les Palmiers/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Passer" })).not.toBeInTheDocument()
    click("Voir les étapes")
    await title("5 étapes de configuration")
    expect(screen.getAllByRole("listitem")).toHaveLength(5)
    expect(screen.getByText(/ouverte par l’équipe IvoirEdu/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Précédent" })).toHaveClass("h-[48px]", "min-h-[48px]")
    click("Commencer la configuration")
    expect(screen.getByText("Assistant")).toBeInTheDocument()
  })

  it("« Plus tard » mène au tableau de bord", async () => {
    mount(<DirectorIntro />)
    await title("Bienvenue, Mariam Koné")
    click("Plus tard")
    expect(screen.getByText("Tableau de bord")).toBeInTheDocument()
    await vi.waitFor(() => expect(progressMock).toHaveBeenCalledWith({ introSeen: true }))
  })

  it("configuration déjà terminée : pas d’accueil", async () => {
    schoolMock.mockResolvedValue({ id: "s", name: "École", onboarding_completed: true })
    mount(<DirectorIntro />)
    expect(await screen.findByText("Tableau de bord")).toBeInTheDocument()
  })
})

describe("découverte de l’application", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ user: director })
    schoolMock.mockResolvedValue({ id: "s", name: "École", onboarding_completed: true })
    statusMock.mockResolvedValue({ teachers: false })
    sharedMock.mockResolvedValue({ sms_mode: "disabled" })
  })

  it("après l’assistant : école prête, cinq écrans, puis entrée dans l’application", async () => {
    mount(<DirectorDiscovery mode="ready" />)
    await title("Votre école est prête")
    expect(screen.queryByText("Professeurs")).not.toBeInTheDocument()
    expect(screen.getByText("Écran 1 sur 6")).toBeInTheDocument()
    click("Découvrir mon espace")
    await title("Votre tableau de bord")
    expect(screen.getByText("Aperçu avec des données d’exemple")).toBeInTheDocument()
    // Un seul écran pour le tableau de bord, qui détaille ses zones.
    for (const zone of ["Présences en un coup d’œil", "Progression pédagogique", "Élèves et professeurs à risque", "Vue financière", "Actions prioritaires"]) {
      expect(screen.getByText(zone)).toBeInTheDocument()
    }
    for (const name of ["Ne payez que les cours donnés", "Suivez chaque franc", "De la classe au bulletin"]) {
      click("Suivant")
      await title(name)
    }
    expect(screen.getByText("Fil d’activité de l’élève")).toBeInTheDocument()
    expect(screen.getByText("Résultats de l’élève")).toBeInTheDocument()
    click("Suivant")
    await title("Informez les parents, déléguez à l’équipe")
    expect(await screen.findByText("Pas de SMS : portail et notifications.")).toBeInTheDocument()
    click("Entrer dans IvoirEdu")
    expect(screen.getByText("Tableau de bord")).toBeInTheDocument()
  })

  it("mentionne les professeurs seulement s’ils sont importés", async () => {
    statusMock.mockResolvedValue({ teachers: true })
    mount(<DirectorDiscovery mode="ready" />)
    expect(await screen.findByText("Professeurs")).toBeInTheDocument()
  })

  it("« Entrer directement » et « Passer » quittent la découverte", async () => {
    mount(<DirectorDiscovery mode="ready" />)
    await title("Votre école est prête")
    click("Découvrir mon espace")
    click("Passer")
    expect(screen.getByText("Tableau de bord")).toBeInTheDocument()
  })

  it("configuration restée ouverte : retour à l’assistant, jamais « école prête »", async () => {
    schoolMock.mockResolvedValue({ id: "s", onboarding_completed: false })
    mount(<DirectorDiscovery mode="ready" />)
    expect(await screen.findByText("Assistant")).toBeInTheDocument()
  })

  it("« Revoir la présentation » commence au tableau de bord et revient à l’aide", async () => {
    mount(<DirectorDiscovery mode="replay" />)
    await title("Votre tableau de bord")
    expect(screen.getByText("Écran 1 sur 5")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Précédent" })).not.toBeInTheDocument()
    for (let step = 0; step < 4; step += 1) click("Suivant")
    click("Terminer")
    expect(screen.getByText("Centre d’aide")).toBeInTheDocument()
    expect(statusMock).not.toHaveBeenCalled()
  })

  it("ne promet jamais de SMS quand le plan est inconnu", () => {
    expect(parentAlertsText(undefined)).toBe("Selon l’offre de votre école.")
    expect(parentAlertsText(null)).toBe("Selon l’offre de votre école.")
    expect(parentAlertsText("free")).toBe("SMS inclus dans votre plan.")
    expect(parentAlertsText("subscription")).toBe("SMS/e-mails par abonnement des parents.")
  })
})
