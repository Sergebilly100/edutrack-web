import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { MonthSelect, formatMonthLabel } from "@/shared/components/MonthSelect"

describe("formatMonthLabel", () => {
  it("met le mois en français avec majuscule", () => {
    expect(formatMonthLabel("2026-10")).toBe("Octobre 2026")
    expect(formatMonthLabel("2027-01")).toBe("Janvier 2027")
  })
})

describe("MonthSelect", () => {
  it("affiche le mois choisi", () => {
    render(<MonthSelect months={["2026-11", "2026-10"]} value="2026-10" onChange={() => {}} aria-label="Mois" />)
    expect(screen.getByRole("combobox", { name: "Mois" })).toHaveTextContent("Octobre 2026")
  })

  it("retombe sur « Tous les mois » si le mois n'est plus proposé", () => {
    render(<MonthSelect months={["2026-11"]} value="2025-09" onChange={() => {}} aria-label="Mois" />)
    expect(screen.getByRole("combobox", { name: "Mois" })).toHaveTextContent("Tous les mois")
  })

  it("est désactivé sans mois", () => {
    render(<MonthSelect months={[]} value="" onChange={() => {}} aria-label="Mois" />)
    expect(screen.getByRole("combobox", { name: "Mois" })).toBeDisabled()
  })
})
