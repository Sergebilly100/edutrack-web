import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CardErrorBoundary } from "../CardErrorBoundary"

let shouldThrow = true
function Fragile() {
  if (shouldThrow) throw new Error("forme de réponse inattendue")
  return <p>Carte affichée</p>
}

afterEach(() => vi.restoreAllMocks())

describe("CardErrorBoundary", () => {
  it("n'affiche qu'un message d'erreur à la place de la carte, sans faire tomber ses voisines", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    shouldThrow = true
    render(
      <>
        <CardErrorBoundary label="la progression pédagogique"><Fragile /></CardErrorBoundary>
        <p>Carte voisine</p>
      </>
    )
    expect(screen.getByRole("alert")).toHaveTextContent("Impossible d’afficher la progression pédagogique")
    expect(screen.getByText("Carte voisine")).toBeInTheDocument()
  })

  it("réaffiche la carte après « Réessayer » quand l'erreur a disparu", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    shouldThrow = true
    render(<CardErrorBoundary label="le modèle de SMS"><Fragile /></CardErrorBoundary>)
    shouldThrow = false
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }))
    expect(screen.getByText("Carte affichée")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})
