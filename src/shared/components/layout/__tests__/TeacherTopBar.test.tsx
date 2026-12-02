import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
})

vi.mock("idb-keyval", () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => {}),
  del: vi.fn(async () => {}),
}))
vi.mock("@/modules/auth/auth.api", () => ({ logout: vi.fn(async () => undefined) }))
vi.mock("@/shared/components/OfflineQueueBadge", () => ({ OfflineQueueBadge: () => null }))
vi.mock("@/shared/components/layout/TeacherNotificationBell", () => ({
  TeacherNotificationBell: () => <button type="button" aria-label="Mes notifications">cloche</button>,
}))

import { AideButton } from "@/shared/aide/AideButton"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { TeacherBandProvider, TeacherPageBand, TeacherScrollArea } from "@/shared/components/layout/TeacherBand"
import { TeacherTopBar } from "@/shared/components/layout/TeacherTopBar"
import { ThemeProvider } from "@/shared/providers/ThemeProvider"
import { useAuthStore } from "@/shared/store/auth.store"
import { loadAidePages } from "@/shared/aide/useAidePages"

// Le contenu de l'aide est chargé à la demande (F2-U8-05) : on le précharge pour des rendus synchrones.
beforeAll(async () => {
  await loadAidePages()
})

/** Montre l’écran d’origine transmis à la présentation. */
function PresentationProbe() {
  const state = useLocation().state as { returnTo?: string } | null
  return <p>Présentation, retour vers {state?.returnTo}</p>
}

const renderBar = (path = "/dashboard") =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <QueryClientProvider client={new QueryClient()}>
          <TeacherBandProvider>
            <AideButton hideTrigger />
            <TeacherTopBar />
            <TeacherScrollArea>
              <TeacherPageBand title="Titre de page" back={{ to: "/academic/notes", label: "Retour aux moyennes" }} />
              <p>Contenu</p>
            </TeacherScrollArea>
          </TeacherBandProvider>
          <Routes>
            <Route path="/aide" element={<p>Centre d’aide</p>} />
            <Route path="/bienvenue/presentation" element={<PresentationProbe />} />
            <Route path="*" element={null} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    </ThemeProvider>,
  )

describe("TeacherTopBar — bandeau commun de l'espace professeur", () => {
  beforeEach(() => {
    window.localStorage.clear()
    useAuthStore.setState({
      user: {
        id: "teacher-1", name: "Mariam Coulibaly", role: "teacher", phone: null,
        email: "mariam@example.com", profilePhotoUrl: null, mustChangePassword: false,
        tenantId: "tenant-1", schemaName: "school_test", plan: "standard",
      },
      permissions: [], accessToken: "token",
    })
  })

  it("montre le logo, la cloche et le bouton profil, sans le nom du professeur, et accueille le titre de la page", () => {
    renderBar()

    expect(screen.getByText("IvoirEdu")).toBeInTheDocument()
    expect(screen.getByText("Professeur")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Mes notifications" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ouvrir le menu du profil" })).toHaveTextContent("MC")
    expect(screen.queryByText("Mariam Coulibaly")).not.toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Titre de page" })).toBeInTheDocument()
  })

  it("affiche le titre court de l'écran dans la ligne 1 quand l'en-tête a défilé, puis le logo en haut de page", () => {
    renderBar()
    const area = screen.getByRole("main")
    const identity = () => screen.getByText("IvoirEdu").closest("[aria-hidden]")!
    const compactTitle = () => screen.getAllByText("Titre de page").find((node) => node.tagName === "P")!.closest("[aria-hidden]")!

    expect(identity()).toHaveAttribute("aria-hidden", "false")
    expect(compactTitle()).toHaveAttribute("aria-hidden", "true")

    area.scrollTop = 200
    fireEvent.scroll(area)
    expect(identity()).toHaveAttribute("aria-hidden", "true")
    expect(compactTitle()).toHaveAttribute("aria-hidden", "false")
    // Le retour reste atteignable depuis la ligne 1 (en plus de celui de l'en-tête, passé sous la ligne 1).
    expect(screen.getAllByRole("link", { name: "Retour aux moyennes" }).some((link) => link.getAttribute("tabindex") === "0")).toBe(true)

    area.scrollTop = 0
    fireEvent.scroll(area)
    expect(identity()).toHaveAttribute("aria-hidden", "false")
  })

  it("l'en-tête de l'écran défile avec le contenu (dans la zone défilante, pas dans l'en-tête fixe)", () => {
    renderBar()
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { name: "Titre de page" }))
  })

  it("le menu profil donne l'identité, le choix d'apparence, l'aide et la déconnexion", () => {
    renderBar()

    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu du profil" }))
    const menu = screen.getByRole("dialog")

    expect(within(menu).getByText("Mariam Coulibaly")).toBeInTheDocument()
    expect(within(menu).getByText("Professeur · IvoirEdu")).toBeInTheDocument()
    expect(within(menu).getByRole("radio", { name: "Clair" })).toBeInTheDocument()
    expect(within(menu).getByRole("radio", { name: "Sombre" })).toBeInTheDocument()
    expect(within(menu).getByRole("radio", { name: "Auto" })).toBeInTheDocument()
    expect(within(menu).getByRole("button", { name: "Aide et support" })).toBeInTheDocument()
    expect(within(menu).getByRole("button", { name: "Revoir la présentation" })).toBeInTheDocument()
    expect(within(menu).getByRole("button", { name: "Se déconnecter" })).toBeInTheDocument()
  })

  it("choisir Sombre change le thème et marque le choix actif", () => {
    renderBar()

    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu du profil" }))
    fireEvent.click(screen.getByRole("radio", { name: "Sombre" }))

    expect(screen.getByRole("radio", { name: "Sombre" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("radio", { name: "Clair" })).toHaveAttribute("aria-checked", "false")
    expect(document.documentElement).toHaveClass("dark")
  })

  it("« Aide et support » ouvre l'aide de l'écran courant (avec « Toute l'aide ») et ferme le menu", async () => {
    renderBar("/dashboard")

    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu du profil" }))
    fireEvent.click(screen.getByRole("button", { name: "Aide et support" }))

    const panel = await waitFor(() => {
      const found = document.querySelector<HTMLElement>("[data-aide-panel]")
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    expect(within(panel).getByText(/^Aide :/)).toBeInTheDocument()
    expect(within(panel).getByRole("link", { name: "Toute l'aide" })).toHaveAttribute("href", "/aide")
    expect(screen.queryByText("Centre d’aide")).not.toBeInTheDocument()
  })

  it("« Aide et support » mène au centre d'aide quand l'écran n'a pas d'aide propre", async () => {
    renderBar("/ecran-sans-aide")

    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu du profil" }))
    fireEvent.click(screen.getByRole("button", { name: "Aide et support" }))

    expect(await screen.findByText("Centre d’aide")).toBeInTheDocument()
  })

  it.each(["/dashboard", "/attendance?date=2026-10-15", "/aide"])("« Revoir la présentation » s’ouvre depuis le menu sur %s", async (path) => {
    renderBar(path)

    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le menu du profil" }))
    fireEvent.click(screen.getByRole("button", { name: "Revoir la présentation" }))

    expect(await screen.findByText(`Présentation, retour vers ${path}`)).toBeInTheDocument()
  })

  it("aucun bouton d'aide n'est posé sur les pages : l'aide passe uniquement par « Aide et support »", () => {
    renderBar("/dashboard")
    expect(screen.queryByRole("button", { name: "Ouvrir l'aide de la page" })).not.toBeInTheDocument()
  })
})

describe("TeacherTopBar — état de la connexion", () => {
  const setOnline = (value: boolean) => Object.defineProperty(navigator, "onLine", { value, writable: true, configurable: true })

  beforeEach(() => {
    window.localStorage.clear()
    useAuthStore.setState({
      user: {
        id: "teacher-1", name: "Mariam Coulibaly", role: "teacher", phone: null,
        email: "mariam@example.com", profilePhotoUrl: null, mustChangePassword: false,
        tenantId: "tenant-1", schemaName: "school_test", plan: "standard",
      },
      permissions: [], accessToken: "token",
    })
  })
  afterEach(() => setOnline(true))

  it("hors ligne : le bandeau commun l'annonce sur l'écran de pointage, rassurant car les actions sont sauvegardées", () => {
    setOnline(false)
    renderBar("/attendance")
    expect(within(screen.getByRole("banner")).getByText("Hors ligne - vos actions sont sauvegardées localement")).toBeInTheDocument()
  })

  it("hors ligne : il prévient que les actions sont indisponibles sur un écran qui exige le réseau (Notes)", () => {
    setOnline(false)
    renderBar("/academic/notes")
    expect(within(screen.getByRole("banner")).getByText("Hors ligne - les actions sur cette page sont indisponibles")).toBeInTheDocument()
  })

  it("en ligne : aucun message de connexion n'est affiché", () => {
    setOnline(true)
    renderBar("/attendance")
    expect(screen.queryByText(/Hors ligne/)).not.toBeInTheDocument()
  })

  it("le bandeau propre à une page s'efface dans le shell professeur (un seul message, jamais deux)", () => {
    setOnline(false)
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/attendance"]}>
          <QueryClientProvider client={new QueryClient()}>
            <TeacherBandProvider>
              <TeacherTopBar />
              <OfflineIndicator offlineCapable />
            </TeacherBandProvider>
          </QueryClientProvider>
        </MemoryRouter>
      </ThemeProvider>,
    )
    expect(screen.getAllByText("Hors ligne - vos actions sont sauvegardées localement")).toHaveLength(1)
  })
})
