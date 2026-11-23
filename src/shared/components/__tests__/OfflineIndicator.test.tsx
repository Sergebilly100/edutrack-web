import { act, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { reportServerReachable } from "@/shared/api/server-reachability"

import { OfflineIndicator } from "../OfflineIndicator"

describe("OfflineIndicator", () => {
  afterEach(() => reportServerReachable(true))

  it("warns that actions are unavailable when offline on a non-offline-capable page", () => {
    render(<OfflineIndicator forceState="offline" />)
    expect(
      screen.getByText(/Hors ligne - les actions sur cette page sont indisponibles/i)
    ).toBeInTheDocument()
  })

  it("reassures that actions are saved locally when offline on an offline-capable page", () => {
    render(<OfflineIndicator forceState="offline" offlineCapable />)
    expect(
      screen.getByText(/Hors ligne - vos actions sont sauvegardées localement/i)
    ).toBeInTheDocument()
  })

  it("renders a sync message when recovered on an offline-capable page", () => {
    render(<OfflineIndicator forceState="recovered" offlineCapable />)
    expect(
      screen.getByText(/Connexion rétablie - synchronisation en cours/i)
    ).toBeInTheDocument()
  })

  it("renders only 'connection restored' when recovered on a non-offline-capable page", () => {
    render(<OfflineIndicator forceState="recovered" />)
    expect(screen.getByText(/Connexion rétablie$/i)).toBeInTheDocument()
    expect(
      screen.queryByText(/synchronisation en cours/i)
    ).not.toBeInTheDocument()
  })

  it("renders nothing visible when auto + currently online", () => {
    Object.defineProperty(navigator, "onLine", {
      value: true,
      writable: true,
      configurable: true,
    })
    render(<OfflineIndicator />)
    expect(
      screen.queryByText(/Hors ligne/i)
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Connexion rétablie/i)
    ).not.toBeInTheDocument()
  })

  it("en carte (portail parent) : annonce le mode hors ligne comme un statut, sans bandeau collant", () => {
    const { container } = render(<OfflineIndicator forceState="offline" appearance="card" />)
    expect(screen.getByRole("status")).toHaveTextContent(/Hors ligne - les actions sur cette page sont indisponibles/i)
    expect(container.querySelector(".sticky")).toBeNull()
  })

  it("en carte : ne rend rien quand la connexion est normale", () => {
    Object.defineProperty(navigator, "onLine", { value: true, writable: true, configurable: true })
    const { container } = render(<OfflineIndicator appearance="card" />)
    expect(container).toBeEmptyDOMElement()
  })

  it("en pastille (bandeau bleu professeur) : annonce l'état comme un statut vocal, sans bandeau collant", () => {
    const { container } = render(<OfflineIndicator forceState="offline" appearance="chip" offlineCapable />)
    expect(screen.getByRole("status")).toHaveTextContent("Hors ligne - vos actions sont sauvegardées localement")
    expect(container.querySelector(".sticky")).toBeNull()
  })

  it("en pastille : la région vocale reste montée mais vide quand la connexion est normale", () => {
    Object.defineProperty(navigator, "onLine", { value: true, writable: true, configurable: true })
    render(<OfflineIndicator appearance="chip" />)
    expect(screen.getByRole("status")).toHaveTextContent(/^$/)
  })

  it("en pastille : s'affiche aussi quand le navigateur se croit en ligne mais que le serveur est injoignable", () => {
    Object.defineProperty(navigator, "onLine", { value: true, writable: true, configurable: true })
    render(<OfflineIndicator appearance="chip" />)
    expect(screen.getByRole("status")).toHaveTextContent(/^$/)
    act(() => reportServerReachable(false))
    expect(screen.getByRole("status")).toHaveTextContent("Hors ligne - les actions sur cette page sont indisponibles")
    act(() => reportServerReachable(true))
    expect(screen.getByRole("status")).not.toHaveTextContent("Hors ligne")
  })
})
