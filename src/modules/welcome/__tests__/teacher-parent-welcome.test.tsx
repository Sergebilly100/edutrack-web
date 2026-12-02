import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { schoolMock, pushMock, installMock } = vi.hoisted(() => ({ schoolMock: vi.fn(), pushMock: vi.fn(), installMock: vi.fn() }))

// Le réglage global fige le libellé « Élève » : ici on veut celui de l’école.
vi.unmock("@/shared/hooks/useStudentLabel")
vi.mock("@/shared/api/school-info.query", () => ({ schoolInfoQuery: { queryKey: ["school", "info"], queryFn: schoolMock } }))
vi.mock("@/shared/push/usePushNotifications", () => ({ usePushNotifications: pushMock }))
vi.mock("@/shared/pwa/useInstallPrompt", () => ({ useInstallPrompt: installMock }))

import { Toaster } from "@/components/ui/toaster"
import ParentWelcome from "@/modules/welcome/ParentWelcome"
import TeacherWelcome from "@/modules/welcome/TeacherWelcome"
import { useAideStore } from "@/shared/aide/aide.store"

const subscribeMock = vi.fn()
const promptMock = vi.fn()

const push = (overrides: Record<string, unknown> = {}) => ({
  isSupported: true, permission: "default", isSubscribed: false, isBusy: false, subscribe: subscribeMock, unsubscribe: vi.fn(), ...overrides,
})
const install = (overrides: Record<string, unknown> = {}) => ({
  isInstalled: false, canPromptInstall: false, platform: "android", browser: "chrome", isUnsupportedBrowser: false, promptInstall: promptMock, ...overrides,
})

const mount = (element: React.ReactElement, state?: { returnTo: string }) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[{ pathname: "/ecran", state }]}>
      <Routes>
        <Route path="/ecran" element={element} />
        <Route path="/dashboard" element={<p>Accueil professeur</p>} />
        <Route path="/aide" element={<p>Centre d’aide</p>} />
        <Route path="/attendance" element={<p>Mes cours</p>} />
        <Route path="/parent/dashboard" element={<p>Accueil parent</p>} />
      </Routes>
    </MemoryRouter>
    <Toaster />
  </QueryClientProvider>,
)

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const title = (name: string) => screen.findByRole("heading", { level: 1, name })
const next = (times: number) => { for (let step = 0; step < times; step += 1) click("Suivant") }

beforeEach(() => {
  vi.clearAllMocks()
  schoolMock.mockResolvedValue({ sms_mode: "free", teaching_type: "secondaire" })
  pushMock.mockReturnValue(push())
  installMock.mockReturnValue(install())
  useAideStore.setState({ tourRequest: null })
})

afterEach(() => vi.unstubAllGlobals())

describe("présentation du professeur", () => {
  it("sept écrans, des délais exacts, puis l’accueil", async () => {
    mount(<TeacherWelcome mode="ready" />)
    await title("Pointez en quatre temps")
    expect(screen.getByText("Écran 1 sur 7")).toBeInTheDocument()
    expect(screen.getByText("Appel jusqu’à 15 min après le cours, fin jusqu’à 30 min.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Précédent" })).not.toBeInTheDocument()
    for (const name of ["Pointez même sans réseau", "Votre journée", "Vos notes, sur le téléphone", "Après chaque cours", "Restez informé", "Vous êtes prêt"]) {
      click("Suivant")
      await title(name)
    }
    expect(screen.queryByRole("button", { name: "Suivant" })).not.toBeInTheDocument()
    click("Aller à l’accueil")
    expect(screen.getByText("Accueil professeur")).toBeInTheDocument()
    expect(useAideStore.getState().tourRequest).toBeNull()
  })

  it("reprend le libellé des élèves choisi par l’école", async () => {
    schoolMock.mockResolvedValue({ teaching_type: "superieur" })
    mount(<TeacherWelcome mode="ready" />)
    expect(await screen.findByText(/appel des étudiant/)).toBeInTheDocument()
  })

  it("« Me montrer à l’écran » demande la visite de l’accueil", async () => {
    mount(<TeacherWelcome mode="ready" />)
    await title("Pointez en quatre temps")
    next(6)
    click("Me montrer à l’écran")
    expect(screen.getByText("Accueil professeur")).toBeInTheDocument()
    expect(useAideStore.getState().tourRequest?.id).toBe("teacher-dashboard")
  })

  it("revue depuis l’aide : « Passer » et la fin y ramènent", async () => {
    mount(<TeacherWelcome mode="replay" />)
    await title("Pointez en quatre temps")
    next(6)
    click("Retour à l’aide")
    expect(screen.getByText("Centre d’aide")).toBeInTheDocument()
  })

  it("revue depuis le menu du profil : retour à l’écran d’origine", async () => {
    mount(<TeacherWelcome mode="replay" />, { returnTo: "/attendance" })
    await title("Pointez en quatre temps")
    next(6)
    click("Terminer")
    expect(screen.getByText("Mes cours")).toBeInTheDocument()
  })
})

describe("présentation du parent", () => {
  it.each([
    ["free", "Vos alertes sont incluses"],
    ["subscription", "Vos alertes, par abonnement"],
    ["disabled", "Restez informé"],
  ])("plan %s : dernier écran « %s »", async (mode, last) => {
    schoolMock.mockResolvedValue({ sms_mode: mode })
    mount(<ParentWelcome mode="ready" />)
    await title("Bienvenue")
    expect(screen.getByText("Écran 1 sur 5")).toBeInTheDocument()
    next(4)
    await title(last)
    expect(screen.queryByText(/FCFA/)).not.toBeInTheDocument()
    expect(screen.queryByText(/abonnement actif par enfant/) !== null).toBe(mode === "subscription")
    click("Voir mon enfant")
    expect(screen.getByText("Accueil parent")).toBeInTheDocument()
  })

  it("plan inconnu : aucune promesse de SMS", async () => {
    schoolMock.mockRejectedValue(new Error("hors ligne"))
    mount(<ParentWelcome mode="ready" />)
    await title("Bienvenue")
    next(4)
    await title("Restez informé")
    expect(screen.getByText(/Les SMS dépendent de l’offre de votre école/)).toBeInTheDocument()
  })

  it("« Passer » entre dans le portail ; en revue le bouton final s’appelle « Terminer »", async () => {
    mount(<ParentWelcome mode="replay" />)
    await title("Bienvenue")
    next(4)
    expect(screen.getByRole("button", { name: "Terminer" })).toBeInTheDocument()
    click("Passer")
    expect(screen.getByText("Accueil parent")).toBeInTheDocument()
  })
})

describe("notifications et installation", () => {
  const openLastParentScreen = async () => {
    mount(<ParentWelcome mode="ready" />)
    await title("Bienvenue")
    next(4)
  }

  it("refus au moment de la demande : le toast l’explique et le parcours continue", async () => {
    vi.stubGlobal("Notification", { permission: "denied" })
    subscribeMock.mockResolvedValue(false)
    await openLastParentScreen()
    click("Notifications")
    expect(await screen.findByText("Notifications bloquées")).toBeInTheDocument()
    click("Voir mon enfant")
    expect(screen.getByText("Accueil parent")).toBeInTheDocument()
  })

  it("échec après autorisation : jamais silencieux", async () => {
    vi.stubGlobal("Notification", { permission: "granted" })
    subscribeMock.mockResolvedValue(false)
    await openLastParentScreen()
    click("Notifications")
    expect(await screen.findByText("Activation impossible")).toBeInTheDocument()
  })

  it("déjà refusées ou non prises en charge : bouton inactif et explication", async () => {
    pushMock.mockReturnValue(push({ permission: "denied" }))
    await openLastParentScreen()
    expect(screen.getByRole("button", { name: "Notifications" })).toBeDisabled()
    expect(screen.getByText(/Notifications bloquées : autorisez-les/)).toBeInTheDocument()
  })

  it("appareil incompatible et application déjà installée", async () => {
    pushMock.mockReturnValue(push({ isSupported: false, permission: "unsupported" }))
    installMock.mockReturnValue(install({ isInstalled: true }))
    await openLastParentScreen()
    expect(screen.getByText(/Cet appareil n’affiche pas les notifications/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "App installée" })).toBeDisabled()
  })

  it("installation : invite du navigateur si elle existe, sinon le mode d’emploi", async () => {
    await openLastParentScreen()
    click("Installer l’app")
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveTextContent("Installer IvoirEdu"))
    expect(promptMock).not.toHaveBeenCalled()
  })
})
