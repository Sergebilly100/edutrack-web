import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it } from "vitest"

import { NotFoundPage } from "../NotFoundPage"
import { formatDocumentTitle } from "@/shared/hooks/useDocumentTitle"

// Audit UI du 06/12 : titre d'onglet identique partout (2.4) et adresse inconnue redirigée sans explication (3.7).
describe("titre d'onglet", () => {
  it("préfixe le nom de l'application par le titre de la page", () => {
    expect(formatDocumentTitle("Élèves")).toBe("Élèves · IvoirEdu")
    expect(formatDocumentTitle("  ")).toBe("IvoirEdu")
    expect(formatDocumentTitle(undefined)).toBe("IvoirEdu")
  })
})

describe("NotFoundPage", () => {
  it("nomme l'adresse inconnue, propose l'accueil du rôle et titre l'onglet", () => {
    const { unmount } = render(<MemoryRouter initialEntries={["/eleves-inexistant"]}><NotFoundPage homePath="/dashboard" /></MemoryRouter>)
    expect(screen.getByRole("heading", { level: 1, name: "Page introuvable" })).toBeInTheDocument()
    expect(screen.getByText("/eleves-inexistant")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Retour à l’accueil" })).toHaveAttribute("href", "/dashboard")
    expect(document.title).toBe("Page introuvable · IvoirEdu")
    unmount()
    expect(document.title).toBe("IvoirEdu")
  })
})
