import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useAuthStore } from "@/shared/store/auth.store"
import OnboardingWizard from "../OnboardingWizard"
import type { OnboardingStatus } from "../onboarding.api"

const api = vi.hoisted(() => ({ school: vi.fn(), status: vi.fn(), save: vi.fn(), complete: vi.fn(), history: vi.fn(), progress: vi.fn() }))
const theme = vi.hoisted(() => ({ setTheme: vi.fn() }))
vi.mock("../onboarding.api", () => ({
  fetchSchoolInfo: () => api.school(), fetchOnboardingStatus: () => api.status(),
  patchSchoolInfo: (body: unknown) => api.save(body), completeOnboarding: () => api.complete(),
  saveOnboardingProgress: (body: unknown) => api.progress(body),
}))
vi.mock("@/modules/academic/academic.api", () => ({ listClasses: vi.fn().mockResolvedValue([]) }))
vi.mock("@/modules/import-export/import-export.api", () => ({
  fetchImportHistory: (filter: unknown) => api.history(filter),
}))
vi.mock("@/shared/hooks/useTheme", () => ({
  useTheme: () => ({ theme: "system", resolvedTheme: "light", setTheme: theme.setTheme }),
}))
const ready: OnboardingStatus = { schoolId: "A", schoolInfoComplete: true, activeYear: true,
  levels: true, subjects: true, rooms: true, fees: true, teachers: false, missing: [], canComplete: true,
  schoolInfoConfirmed: true }
function mount(path = "/onboarding", role: "director" | "staff" = "director") {
  const user = useAuthStore.getState().user
  if (user) useAuthStore.setState({ user: { ...user, role } })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return {
    client,
    ...render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><OnboardingWizard /></MemoryRouter></QueryClientProvider>),
  }
}

function BrowserBackControl() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(-1)}>Précédent navigateur</button>
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  useAuthStore.setState({ user: { id: "u", role: "director", tenantId: "A", schemaName: "school_a", name: "Director", phone: null, email: null, profilePhotoUrl: null, mustChangePassword: false, plan: "pro" }, permissions: [] })
  api.school.mockResolvedValue({ id: "A", name: "École A", address: "Abidjan", phone: "2250700000000", onboarding_completed: false })
  api.status.mockResolvedValue(ready)
  api.save.mockResolvedValue({})
  api.complete.mockResolvedValue({})
  api.progress.mockResolvedValue(undefined)
  api.history.mockResolvedValue({ items: [], total: 0, page: 1, totalPages: 1 })
})
describe("assistant de configuration", () => {
  it.each([
    ["schoolInfoComplete", "Informations de l'école"],
    ["activeYear", "Informations de l'école"],
    ["levels", "Référentiel scolaire"],
    ["subjects", "Référentiel scolaire"],
    ["rooms", "Salles et frais"],
    ["fees", "Salles et frais"],
  ] as const)("redirige vers la première étape non validée sans %s", async (key, heading) => {
    api.status.mockResolvedValue({ ...ready, [key]: false, canComplete: false, missing: [key] })
    mount("/onboarding?step=5&school=A")
    await screen.findByRole("heading", { name: heading })
    expect(screen.queryByRole("button", { name: "Accéder au tableau de bord" })).not.toBeInTheDocument()
    expect(api.complete).not.toHaveBeenCalled()
    if (key === "activeYear") expect(screen.getByText(/L’administration doit ouvrir l’année/)).toBeInTheDocument()
    if (key === "levels") expect(screen.getByText(/Ajoutez au moins un niveau/)).toBeInTheDocument()
    if (key === "subjects") expect(screen.getByText(/Ajoutez au moins une matière/)).toBeInTheDocument()
    if (key === "rooms" || key === "fees") expect(screen.getByText(/pour continuer/)).toBeInTheDocument()
  })
  it("autorise sans professeur et explique les opérations après inscriptions", async () => {
    mount("/onboarding?step=5&school=A")
    const button = await screen.findByRole("button", { name: "Accéder au tableau de bord" })
    await waitFor(() => expect(button).toBeEnabled())
    expect(screen.getByText(/Désigner le professeur principal/)).toBeInTheDocument()
    fireEvent.click(button)
    await waitFor(() => expect(api.complete).toHaveBeenCalledOnce())
  })
  it("étape 3 : la confirmation des périodes est proposée sans bloquer la suite", async () => {
    api.status.mockResolvedValue({ ...ready, calendarConfirmed: false })
    mount("/onboarding?step=3&school=A")
    const link = await screen.findByRole("link", { name: "Vérifier les dates" })
    expect(link).toHaveAttribute("href", `/academic/school-years?returnTo=${encodeURIComponent("/onboarding?step=3&school=A")}`)
    expect(screen.getByText("À confirmer")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Continuer" })).toBeEnabled()
  })
  it("étape 3 : le Service Alertes Parents activé sans tarif est à configurer, sinon il n’apparaît pas", async () => {
    api.status.mockResolvedValue({ ...ready, parentAlertsActive: true, parentAlertsConfigured: false })
    mount("/onboarding?step=3&school=A")
    const link = await screen.findByRole("link", { name: "Configurer les alertes" })
    expect(link).toHaveAttribute("href", `/settings?tab=finance&returnTo=${encodeURIComponent("/onboarding?step=3&school=A")}`)
    expect(screen.getByRole("button", { name: "Continuer" })).toBeEnabled()
    cleanup()
    api.status.mockResolvedValue(ready)
    mount("/onboarding?step=3&school=A")
    await screen.findByRole("link", { name: "Configurer les frais" })
    expect(screen.queryByRole("link", { name: "Configurer les alertes" })).not.toBeInTheDocument()
  })
  it("étape 5 : un calendrier déjà confirmé est marqué comme fait, et l’emploi du temps attend les affectations", async () => {
    api.status.mockResolvedValue({ ...ready, calendarConfirmed: true, classes: true, teachingAssignments: false })
    mount("/onboarding?step=5&school=A")
    const calendar = await screen.findByRole("link", { name: /Confirmer les dates des périodes/ })
    expect(calendar.closest("li")).toHaveTextContent("Fait")
    expect(screen.getByText("Importer l’emploi du temps").closest("li")).toHaveTextContent("affectez les professeurs avant l’emploi du temps")
    expect(screen.queryByRole("link", { name: "Importer l’emploi du temps" })).not.toBeInTheDocument()
  })
  it("affiche l’import des profils historiques comme effectué d’après l’historique serveur", async () => {
    api.history.mockResolvedValue({
      items: [{
        id: "history-1",
        importedAt: "2026-10-01T10:00:00Z",
        type: "students",
        importedCount: 12,
        updatedCount: 0,
        schedulePeriod: null,
        historicalSchoolYearLabel: "2024-2025",
        importedBy: "director-id",
        importedByName: "Direction",
        importedByRole: "director",
      }],
      total: 1,
      page: 1,
      totalPages: 1,
    })
    mount("/onboarding?step=4&school=A")

    expect(await screen.findByText(/Import historique 2024-2025 effectué · 12 profil\(s\) créé\(s\)/)).toBeInTheDocument()
    expect(screen.getByText("Import effectué")).toBeInTheDocument()
    expect(api.history).toHaveBeenCalledWith({ limit: 100, page: 1, type: "students" })
  })
  it("permet de revenir par le bouton intégré jusqu’à l’étape 1", async () => {
    mount("/onboarding?step=5&school=A")
    await screen.findByRole("heading", { name: "Terminer la configuration" })

    fireEvent.click(screen.getByRole("button", { name: "Retour" }))
    // Audit T12 (C5) : titre devenu « Profils à préparer (Facultatif) ».
    await screen.findByRole("heading", { name: "Profils à préparer (Facultatif)" })

    fireEvent.click(screen.getByRole("button", { name: "Retour" }))
    await screen.findByRole("heading", { name: "Salles et frais" })

    fireEvent.click(screen.getByRole("button", { name: "Retour" }))
    await screen.findByRole("heading", { name: "Référentiel scolaire" })

    fireEvent.click(screen.getByRole("button", { name: "Retour" }))
    await screen.findByRole("heading", { name: "Informations de l'école" })
  })
  it("permet le retour de l’étape 2 vers l’étape 1 même si le statut est en cours de chargement", async () => {
    api.status.mockResolvedValueOnce(ready).mockReturnValue(new Promise(() => {}))
    const { client } = mount("/onboarding?step=2&school=A")
    await screen.findByRole("heading", { name: "Référentiel scolaire" })
    void client.invalidateQueries({ queryKey: ["onboarding-status"] })
    await screen.findByText("Mise à jour des prérequis…")
    fireEvent.click(screen.getByRole("button", { name: "Retour" }))
    await screen.findByRole("heading", { name: "Informations de l'école" })
  })
  it("le bouton précédent du navigateur revient à l’étape antérieure", async () => {
    api.status.mockResolvedValue(ready)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/onboarding?step=1&school=A"]}>
          <BrowserBackControl />
          <OnboardingWizard />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    fireEvent.click(await screen.findByRole("button", { name: "Enregistrer et continuer" }))
    await screen.findByRole("heading", { name: "Référentiel scolaire" })
    fireEvent.click(screen.getByRole("button", { name: "Précédent navigateur" }))
    await screen.findByRole("heading", { name: "Informations de l'école" })
  })
  it("actualise automatiquement les prérequis invalidés", async () => {
    api.status.mockResolvedValueOnce({ ...ready, rooms: false, canComplete: false, currentStep: 5 }).mockResolvedValue(ready)
    const { client } = mount()
    await screen.findByRole("heading", { name: "Salles et frais" })
    await client.invalidateQueries({ queryKey: ["onboarding-status"] })
    await waitFor(() => expect(screen.getByText("Au moins une salle")).toBeInTheDocument())
    expect(api.status).toHaveBeenCalledTimes(2)
  })
  it("affiche l’année active en premier dans le suivi", async () => {
    mount()
    const list = await screen.findByRole("list", { name: "Suivi des prérequis" })
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent("Année scolaire active")
  })
  it("enregistre côté serveur chaque étape affichée", async () => {
    mount("/onboarding?step=3&school=A")
    await screen.findByRole("heading", { name: "Salles et frais" })
    await waitFor(() => expect(api.progress).toHaveBeenCalledWith({ currentStep: 3 }))
    fireEvent.click(screen.getByRole("button", { name: "Retour" }))
    await waitFor(() => expect(api.progress).toHaveBeenLastCalledWith({ currentStep: 2 }))
  })
  it("« Terminer plus tard » sur l’étape 1 : l’assistant rouvre sur l’étape 1, même déjà complète", async () => {
    api.status.mockResolvedValue({ ...ready, currentStep: null })
    mount("/onboarding")
    await screen.findByRole("heading", { name: "Informations de l'école" })
    await waitFor(() => expect(api.progress).toHaveBeenCalledWith({ currentStep: 1 }))
  })
  it("étape 1 jamais validée : reprend au début, sans afficher d’étape comme franchie", async () => {
    api.status.mockResolvedValue({ ...ready, schoolInfoConfirmed: false, currentStep: 3 })
    mount("/onboarding")
    await screen.findByRole("heading", { name: "Informations de l'école" })
    const bar = screen.getByRole("progressbar", { name: "Progression de la configuration" })
    expect(bar.querySelectorAll(".bg-primary")).toHaveLength(1)
  })
  it("étape 1 non validée : « Infos école » n’est pas cochée et la suite reste fermée", async () => {
    api.status.mockResolvedValue({ ...ready, schoolInfoConfirmed: false })
    mount("/onboarding?step=5&school=A")
    await screen.findByRole("heading", { name: "Informations de l'école" })
    expect(screen.getByRole("heading", { name: "Obligatoire · 5 sur 6" })).toBeInTheDocument()
    const list = screen.getByRole("list", { name: "Suivi des prérequis" })
    expect(within(list).getByText("Infos école").closest("li")).toHaveTextContent("À compléter")
    const steps = screen.getByRole("navigation", { name: "Étapes de configuration" })
    expect(within(steps).getByRole("button", { name: /Référentiel scolaire/ })).toBeDisabled()
  })
  it("validation non enregistrée : on reste à l’étape 1, avec une explication", async () => {
    api.status.mockResolvedValue({ ...ready, schoolInfoConfirmed: false })
    api.progress.mockImplementation(async (body: { schoolInfoConfirmed?: true }) => {
      if (body.schoolInfoConfirmed) throw new Error("network")
    })
    mount("/onboarding")
    fireEvent.click(await screen.findByRole("button", { name: "Enregistrer et continuer" }))
    expect(await screen.findByText(/la vérification des prérequis a échoué/)).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Informations de l'école" })).toBeInTheDocument()
  })
  it("« Enregistrer et continuer » à l’étape 1 la marque comme validée", async () => {
    api.status.mockResolvedValue({ ...ready, schoolInfoConfirmed: false })
    mount("/onboarding")
    await screen.findByRole("heading", { name: "Informations de l'école" })
    expect(api.progress).not.toHaveBeenCalledWith({ schoolInfoConfirmed: true })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }))
    await screen.findByRole("heading", { name: "Référentiel scolaire" })
    await waitFor(() => expect(api.progress).toHaveBeenCalledWith({ schoolInfoConfirmed: true }))
  })
  it("rouvre sur l’étape quittée, venue du serveur", async () => {
    api.status.mockResolvedValue({ ...ready, currentStep: 3 })
    mount("/onboarding")
    await screen.findByRole("heading", { name: "Salles et frais" })
  })
  it("la reprise vient de la réponse du serveur, pas d’une copie plus ancienne sur l’appareil", async () => {
    let answer: (status: OnboardingStatus) => void = () => undefined
    api.status.mockReturnValue(new Promise<OnboardingStatus>((resolve) => { answer = resolve }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(["onboarding-status", "A"], { ...ready, currentStep: 1 })
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/onboarding"]}><OnboardingWizard /></MemoryRouter></QueryClientProvider>)
    await waitFor(() => expect(api.status).toHaveBeenCalled())
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument()
    answer({ ...ready, currentStep: 3 })
    await screen.findByRole("heading", { name: "Salles et frais" })
    expect(api.progress).not.toHaveBeenCalledWith({ currentStep: 1 })
  })
  it("étape quittée devenue inaccessible : la première incomplète", async () => {
    api.status.mockResolvedValue({ ...ready, levels: false, canComplete: false, currentStep: 3 })
    mount("/onboarding")
    await screen.findByRole("heading", { name: "Référentiel scolaire" })
  })
  it("l’échec de l’enregistrement de la position ne bloque pas l’assistant", async () => {
    api.progress.mockRejectedValue(new Error("network"))
    mount("/onboarding?step=2&school=A")
    expect(await screen.findByRole("heading", { name: "Référentiel scolaire" })).toBeInTheDocument()
    await waitFor(() => expect(api.progress).toHaveBeenCalled())
    expect(screen.getByRole("button", { name: "Continuer" })).toBeEnabled()
  })
  it("bascule le thème avec un bouton accessible à icône", async () => {
    mount()
    fireEvent.click(await screen.findByRole("button", { name: "Passer au thème sombre" }))
    expect(theme.setTheme).toHaveBeenCalledWith("dark")
  })
  it("affiche une erreur et empêche la finalisation quand la lecture échoue", async () => {
    api.status.mockRejectedValue(new Error("network"))
    mount("/onboarding?step=5&school=A")
    await screen.findByText(/Impossible de vérifier les prérequis/)
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Accéder au tableau de bord" })).not.toBeInTheDocument()
  })
  it("montre les états de chargement sans autoriser une validation en cache", async () => {
    api.status.mockReturnValue(new Promise(() => {}))
    mount("/onboarding?step=5&school=A")
    expect(await screen.findByLabelText("Vérification des prérequis")).toBeInTheDocument()
  })
  it("conserve les champs de l’école pendant le rechargement du statut au retour sur l’onglet", async () => {
    api.status.mockResolvedValueOnce(ready).mockReturnValue(new Promise(() => {}))
    mount("/onboarding?step=1&school=A")
    const nameInput = await screen.findByLabelText("Nom de l’école")
    fireEvent.change(nameInput, { target: { value: "École modifiée" } })
    window.dispatchEvent(new Event("visibilitychange"))
    await screen.findByText("Mise à jour des prérequis…")
    expect(screen.getByLabelText("Nom de l’école")).toHaveValue("École modifiée")
    expect(screen.getByRole("heading", { name: "Informations de l'école" })).toBeInTheDocument()
  })
  it("bloque une réponse d’état qui appartient à une autre école", async () => {
    api.status.mockResolvedValue({ ...ready, schoolId: "B" })
    mount("/onboarding?step=5&school=A")
    await screen.findByText(/Impossible de vérifier les prérequis/)
    expect(screen.queryByRole("button", { name: "Accéder au tableau de bord" })).toBeNull()
  })
  it("relit l’état lorsque l’API refuse une finalisation devenue invalide", async () => {
    api.status.mockResolvedValueOnce(ready).mockResolvedValue({ ...ready, activeYear: false, canComplete: false })
    api.complete.mockRejectedValue(new Error("Année fermée"))
    mount("/onboarding?step=5&school=A")
    const button = await screen.findByRole("button", { name: "Accéder au tableau de bord" })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    await screen.findByRole("heading", { name: "Informations de l'école" })
    expect(screen.queryByRole("button", { name: "Accéder au tableau de bord" })).not.toBeInTheDocument()
    expect(api.status).toHaveBeenCalledTimes(2)
  })
  it("enregistre les infos puis relit l’état serveur", async () => {
    api.status
      .mockResolvedValueOnce({ ...ready, schoolInfoComplete: false, levels: false, subjects: false, rooms: false, fees: false, canComplete: false })
      .mockResolvedValue(ready)
    mount("/onboarding?step=1&school=A")
    const save = await screen.findByRole("button", { name: "Enregistrer et continuer" })
    fireEvent.click(save)
    await screen.findByRole("heading", { name: "Référentiel scolaire" })
    expect(api.save).toHaveBeenCalledWith({ name: "École A", address: "Abidjan", phone: "2250700000000" })
    expect(api.status).toHaveBeenCalledTimes(2)
  })
  it("avance vers l’étape 2 après enregistrement", async () => {
    api.status.mockResolvedValue(ready)
    mount("/onboarding?step=1&school=A", "director")
    fireEvent.click(await screen.findByRole("button", { name: "Enregistrer et continuer" }))
    await screen.findByRole("heading", { name: "Référentiel scolaire" })
  })
  it("revient de l’étape 3 à 2 puis 1", async () => {
    mount("/onboarding?step=3&school=A", "director")
    await screen.findByRole("heading", { name: "Salles et frais" })
    fireEvent.click(screen.getByRole("button", { name: "Retour" }))
    await screen.findByRole("heading", { name: "Référentiel scolaire" })
    fireEvent.click(screen.getByRole("button", { name: "Retour" }))
    await screen.findByRole("heading", { name: "Informations de l'école" })
  })
  it("reste à l’étape 1 si le statut frais ne confirme pas les informations de l’école", async () => {
    api.status.mockResolvedValueOnce({ ...ready, schoolInfoComplete: false }).mockResolvedValue({ ...ready, schoolInfoComplete: false })
    mount("/onboarding?step=1&school=A")
    fireEvent.click(await screen.findByRole("button", { name: "Enregistrer et continuer" }))
    await screen.findByText(/Enregistrez le nom, l’adresse et le téléphone/)
    expect(screen.getByRole("heading", { name: "Informations de l'école" })).toBeInTheDocument()
    expect(api.status).toHaveBeenCalledTimes(2)
  })
  it("reste à l’étape 1 si le statut frais ne confirme pas l’année active", async () => {
    api.status.mockResolvedValueOnce({ ...ready, activeYear: false }).mockResolvedValue({ ...ready, activeYear: false })
    mount("/onboarding?step=1&school=A")
    fireEvent.click(await screen.findByRole("button", { name: "Enregistrer les informations" }))
    await screen.findByText(/L’administration doit ouvrir l’année scolaire/)
    expect(screen.getByRole("heading", { name: "Informations de l'école" })).toBeInTheDocument()
  })
  it("masque les actions sans droits et ne charge pas l’état", async () => {
    mount("/onboarding", "staff")
    expect(screen.getByText(/Seul le directeur de l’école peut accéder/)).toBeInTheDocument()
    expect(api.school).not.toHaveBeenCalled()
    expect(api.status).not.toHaveBeenCalled()
  })
  it("masque les liens de configuration non autorisés", async () => {
    mount("/onboarding?step=2&school=A", "staff")
    await screen.findByText(/Seul le directeur de l’école peut accéder/)
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })
  it.each([
    [2, "Configurer les niveaux", "/academic/levels"], [2, "Configurer les matières", "/academic/subjects"],
    [3, "Configurer les salles", "/rooms"], [3, "Configurer les frais", "/onboarding/fees"],
    [4, "Importer les professeurs", "/import"],
  ])("transmet l’étape %i avec le lien %s", async (step, label, path) => {
    mount(`/onboarding?step=${step}&school=A`)
    const link = await screen.findByRole("link", { name: label as string })
    const url = new URL(link.getAttribute("href")!, "https://school.test")
    expect(url.pathname).toBe(path)
    expect(url.searchParams.get("returnTo")).toBe(`/onboarding?step=${step}&school=A`)
    expect(within(await screen.findByRole("list", { name: "Suivi des prérequis" })).queryByText(/EDT|emploi du temps/)).toBeNull()
    expect(screen.queryByText(/Ajouter le professeur|Ajouter l’élève|Ajouter un créneau/)).not.toBeInTheDocument()
  })

  it("propose de terminer plus tard et replie la liste des étapes sur téléphone", async () => {
    mount("/onboarding?step=5&school=A")
    expect(await screen.findByRole("link", { name: "Terminer plus tard" })).toHaveAttribute("href", "/dashboard")
    const toggle = screen.getByRole("button", { name: /Étape 5 sur 5 · Terminer/ })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute("aria-expanded", "true")
  })
  it("indique qui contacter quand aucune année scolaire n’est active", async () => {
    api.status.mockResolvedValue({ ...ready, activeYear: false, canComplete: false, missing: ["activeYear"] })
    mount("/onboarding?step=1&school=A")
    expect(await screen.findByRole("link", { name: "support@ivoiredu.ci" })).toHaveAttribute("href", "mailto:support@ivoiredu.ci")
  })

  it("après la finalisation, ouvre l’écran « école prête » et non directement le tableau de bord", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
        <MemoryRouter initialEntries={["/onboarding?step=5&school=A"]}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingWizard />} />
            <Route path="/bienvenue/ecole-prete" element={<p>Écran école prête</p>} />
            <Route path="/dashboard" element={<p>Écran tableau de bord</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const button = await screen.findByRole("button", { name: "Accéder au tableau de bord" })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    expect(await screen.findByText("Écran école prête")).toBeInTheDocument()
    expect(screen.queryByText("Écran tableau de bord")).not.toBeInTheDocument()
  })
})

// Audit UI du 06/12 (6.1) : le numéro arrivait au format stocké, le bouton restait désactivé sans erreur
// de champ, et un numéro tapé « comme sur un téléphone » était enregistré tel quel comme identifiant de connexion.
describe("assistant de configuration – étape 1, téléphone", () => {
  it("affiche le numéro stocké au format local et l’envoie au format stocké", async () => {
    api.status
      .mockResolvedValueOnce({ ...ready, schoolInfoComplete: false, schoolInfoConfirmed: false })
      .mockResolvedValue(ready)
    mount("/onboarding?step=1&school=A")
    const phone = await screen.findByLabelText("Téléphone du directeur")
    expect(phone).toHaveValue("07 00 00 00 00")
    fireEvent.change(phone, { target: { value: "07 01 23 45 67" } })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer et continuer" }))
    await waitFor(() => expect(api.save).toHaveBeenCalledWith({ name: "École A", address: "Abidjan", phone: "2250701234567" }))
  })

  it("garde le bouton actif et signale le champ fautif, focus compris", async () => {
    api.status.mockResolvedValue({ ...ready, schoolInfoComplete: false, schoolInfoConfirmed: false })
    mount("/onboarding?step=1&school=A")
    const phone = await screen.findByLabelText("Téléphone du directeur")
    fireEvent.change(phone, { target: { value: "07 01" } })
    const save = screen.getByRole("button", { name: "Enregistrer et continuer" })
    expect(save).toBeEnabled()
    fireEvent.click(save)
    expect(await screen.findByText(/Saisissez un numéro à 10 chiffres/)).toBeInTheDocument()
    expect(phone).toHaveAttribute("aria-invalid", "true")
    expect(phone).toHaveFocus()
    expect(api.save).not.toHaveBeenCalled()
  })
})
