import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { StatusBadge } from "@/shared/components/StatusBadge"

describe("StatusBadge", () => {
  it.each([
    ["success", "emerald"],
    ["warning", "amber"],
    ["danger", "red"],
    ["info", "sky"],
    ["neutral", "slate"],
  ] as const)("le ton %s porte la couleur %s", (tone, color) => {
    render(<StatusBadge tone={tone}>Libellé</StatusBadge>)
    expect(screen.getByText("Libellé").className).toContain(color)
  })

  it("double la couleur d’une icône masquée aux lecteurs d’écran", () => {
    render(<StatusBadge tone="warning">Sans note</StatusBadge>)
    const badge = screen.getByText("Sans note")
    expect(badge.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    expect(badge).toHaveTextContent("Sans note")
  })

  it("n’affiche aucune icône quand on la retire", () => {
    render(<StatusBadge tone="neutral" icon={null}>1er trimestre</StatusBadge>)
    expect(screen.getByText("1er trimestre").querySelector("svg")).toBeNull()
  })
})
