import { act, fireEvent, render, screen } from "@testing-library/react"
import { lazy, type ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { isMainPublicDomainMock } = vi.hoisted(() => ({ isMainPublicDomainMock: vi.fn(() => false) }))
vi.mock("@/shared/lib/public-site", () => ({ isMainPublicDomain: isMainPublicDomainMock }))

import { useParentAuthStore } from "@/modules/parent-portal/parent-auth.store"
import { BootBoundary, SLOW_AFTER_MS, STALLED_AFTER_MS, UNREACHABLE_AFTER_MS } from "@/shared/boot/BootBoundary"
import { BOOT_ANIMATION_TIMEOUT_MS, BOOT_MIN_VISIBLE_MS } from "@/shared/boot/boot-shell"
import { useBootStore } from "@/shared/boot/boot.store"
import { useAuthStore, type AuthUser } from "@/shared/store/auth.store"

const director: AuthUser = {
  id: "director-1", name: "Mariam Koné", role: "director", phone: null, email: null, profilePhotoUrl: null,
  mustChangePassword: false, tenantId: "school_a", schemaName: "school_a", plan: "standard",
}

/** Coque d'index.html, avec une animation de logo pilotable depuis le test. */
const installShell = () => {
  let finishAnimation: () => void = () => undefined
  const finished = new Promise<void>((resolve) => { finishAnimation = resolve })
  const shell = document.createElement("div")
  shell.id = "boot"
  shell.innerHTML = '<p id="boot-hint">Ouverture…</p><div id="boot-status"></div>'
  Object.defineProperty(shell, "getAnimations", { value: () => [{ finished }] })
  document.body.appendChild(shell)
  return { finishAnimation }
}

const saveSnapshot = () =>
  localStorage.setItem("edutrack-auth-snapshot-v1", JSON.stringify({ version: 1, savedAt: Date.now(), user: director, tenant: null, permissions: ["students.view"] }))

const preloadLogin = vi.fn(async () => undefined)

const renderBoot = (ready: boolean, children: ReactElement = <p>Premier écran</p>) => {
  const view = (isReady: boolean, content: ReactElement) => (
    <BootBoundary ready={isReady} preloadLogin={preloadLogin} fallback={<p>Chargement de l’écran</p>}>{content}</BootBoundary>
  )
  const result = render(view(ready, children))
  return { setReady: () => result.rerender(view(true, children)) }
}

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

describe("ouverture de l’application", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.history.replaceState(null, "", "/login")
    isMainPublicDomainMock.mockReturnValue(false)
    preloadLogin.mockClear()
    localStorage.clear()
    useBootStore.getState().reset()
    useAuthStore.setState({ user: null, tenant: null, permissions: [], isSessionRestored: false })
    useParentAuthStore.setState({ user: null })
  })

  afterEach(() => {
    vi.useRealTimers()
    document.getElementById("boot")?.remove()
  })

  it("vers la connexion : garde le logo jusqu’à la fin de son animation", async () => {
    const shell = installShell()
    const boot = renderBoot(false)
    expect(screen.getByRole("status")).toHaveTextContent("Ouverture…")
    expect(document.getElementById("boot-hint")).toBeNull()

    boot.setReady()
    await wait(0)
    expect(document.getElementById("boot")).not.toBeNull()
    expect(preloadLogin).toHaveBeenCalledWith("/login")

    shell.finishAnimation()
    await wait(BOOT_MIN_VISIBLE_MS)
    expect(document.getElementById("boot")).toBeNull()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
    expect(screen.getByText("Premier écran")).toBeInTheDocument()
  })

  it("actualisation avec une session active : le logo a le temps d’être vu", async () => {
    const shell = installShell()
    window.history.replaceState(null, "", "/dashboard")
    useAuthStore.setState({ user: director })
    renderBoot(true)
    shell.finishAnimation()
    await wait(0)
    expect(document.getElementById("boot")).not.toBeNull()
    await wait(BOOT_MIN_VISIBLE_MS)
    expect(document.getElementById("boot")).toBeNull()
    expect(preloadLogin).not.toHaveBeenCalled()
  })

  it("animation jamais terminée (onglet en arrière-plan) : le logo est retiré quand même", async () => {
    installShell()
    useAuthStore.setState({ user: director })
    renderBoot(true)
    await wait(BOOT_ANIMATION_TIMEOUT_MS)
    expect(document.getElementById("boot")).toBeNull()
  })

  it("garde le logo tant que le premier écran charge son code", async () => {
    installShell()
    useAuthStore.setState({ user: director })
    const Pending = lazy(() => new Promise<never>(() => undefined))
    renderBoot(true, <Pending />)
    await wait(0)
    expect(document.getElementById("boot")).not.toBeNull()
  })

  it("premier écran jamais chargé (réseau au repos) : « Réessayer » au lieu d’un logo sans fin", async () => {
    installShell()
    useAuthStore.setState({ user: director })
    const Pending = lazy(() => new Promise<never>(() => undefined))
    renderBoot(true, <Pending />)
    await wait(STALLED_AFTER_MS - 1)
    expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument()
    await wait(1)
    expect(screen.getByRole("status")).toHaveTextContent("L’ouverture prend plus de temps que prévu.")
    expect(screen.getByRole("button", { name: "Réessayer" })).toHaveClass("min-h-[48px]")
    expect(document.getElementById("boot")).not.toBeNull()
  })

  it("premier écran qui finit par charger après l’alerte : l’alerte disparaît", async () => {
    installShell()
    useAuthStore.setState({ user: director })
    let release: (module: { default: () => ReactElement }) => void = () => undefined
    const Late = lazy(() => new Promise<{ default: () => ReactElement }>((resolve) => { release = resolve }))
    renderBoot(true, <Late />)
    await wait(STALLED_AFTER_MS)
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument()
    release({ default: () => <p>Premier écran</p> })
    await wait(0)
    await wait(BOOT_ANIMATION_TIMEOUT_MS)
    expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument()
    expect(screen.getByText("Premier écran")).toBeInTheDocument()
    expect(document.getElementById("boot")).toBeNull()
  })

  it("code du premier écran introuvable (version remplacée) : « Réessayer » tout de suite", async () => {
    installShell()
    useAuthStore.setState({ user: director })
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const Broken = lazy(() => Promise.reject(new Error("Failed to fetch dynamically imported module")))
    renderBoot(true, <Broken />)
    await wait(0)
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument()
    expect(document.getElementById("boot")).not.toBeNull()
    consoleError.mockRestore()
  })

  it("site public : ni attente du logo ni état de connexion", async () => {
    installShell()
    window.history.replaceState(null, "", "/")
    isMainPublicDomainMock.mockReturnValue(true)
    saveSnapshot()
    const boot = renderBoot(false)
    await wait(UNREACHABLE_AFTER_MS)
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    boot.setReady()
    await wait(0)
    expect(document.getElementById("boot")).toBeNull()
  })

  it("serveur lent avec session mémorisée : propose de continuer hors ligne après 4 s", async () => {
    installShell()
    window.history.replaceState(null, "", "/dashboard")
    saveSnapshot()
    renderBoot(false)
    await wait(SLOW_AFTER_MS - 1)
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    await wait(1)
    expect(screen.getByRole("status")).toHaveTextContent("La connexion est lente.")
    await wait(UNREACHABLE_AFTER_MS)
    expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Continuer hors ligne" }))
    expect(useAuthStore.getState().user?.id).toBe("director-1")
    expect(useAuthStore.getState().permissions).toEqual(["students.view"])
    expect(useAuthStore.getState().isSessionRestored).toBe(true)
    expect(useBootStore.getState().continuedUserId).toBe("director-1")
  })

  it("serveur muet sans session mémorisée : « Réessayer » après 12 s seulement", async () => {
    installShell()
    renderBoot(false)
    await wait(UNREACHABLE_AFTER_MS - 1)
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    await wait(1)
    expect(screen.getByRole("heading", { name: "Impossible de joindre IvoirEdu" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Réessayer" })).toHaveClass("h-[48px]", "min-h-[48px]")
    expect(document.getElementById("boot")).toHaveAttribute("aria-hidden", "true")
  })

  it("une réponse tardive remplace « Réessayer » par l’application", async () => {
    installShell()
    const boot = renderBoot(false)
    await wait(UNREACHABLE_AFTER_MS)
    act(() => useAuthStore.setState({ user: director }))
    boot.setReady()
    await wait(BOOT_ANIMATION_TIMEOUT_MS)
    expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument()
    expect(screen.getByText("Premier écran")).toBeInTheDocument()
    expect(document.getElementById("boot")).toBeNull()
  })

  it("portail parent : n’ouvre pas une session personnel mémorisée", async () => {
    installShell()
    window.history.replaceState(null, "", "/parent/dashboard")
    saveSnapshot()
    renderBoot(false)
    await wait(SLOW_AFTER_MS)
    expect(screen.queryByRole("button", { name: "Continuer hors ligne" })).not.toBeInTheDocument()
    await wait(UNREACHABLE_AFTER_MS - SLOW_AFTER_MS)
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument()
  })

  it("aucune réponse et aucune session : écran « Réessayer » au lieu de la connexion", async () => {
    installShell()
    useBootStore.getState().setNoResponse()
    renderBoot(true)
    await wait(0)
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument()
    expect(screen.queryByText("Premier écran")).not.toBeInTheDocument()
  })
})
