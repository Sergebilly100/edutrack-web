import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { BusyZone, busyZoneClass } from "../BusyZone"

describe("BusyZone", () => {
  it("atténue la zone, bloque les clics et la marque occupée tant que les données sont celles de l'ancien paramètre", () => {
    render(<BusyZone busy data-testid="zone">contenu</BusyZone>)
    const zone = screen.getByTestId("zone")
    expect(zone).toHaveAttribute("aria-busy", "true")
    expect(zone).toHaveClass("opacity-60", "pointer-events-none", "transition-opacity")
    expect(screen.getByText("contenu")).toBeInTheDocument()
  })

  it("rend la zone normale quand les données sont à jour", () => {
    render(<BusyZone busy={false} data-testid="zone">contenu</BusyZone>)
    const zone = screen.getByTestId("zone")
    expect(zone).toHaveAttribute("aria-busy", "false")
    expect(zone).not.toHaveClass("opacity-60")
    expect(zone).not.toHaveClass("pointer-events-none")
  })

  it("expose la même règle sous forme de classe pour les éléments existants", () => {
    expect(busyZoneClass(true)).toContain("opacity-60")
    expect(busyZoneClass(true)).toContain("pointer-events-none")
    expect(busyZoneClass(false)).not.toContain("opacity-60")
  })
})
