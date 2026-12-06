import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { DaysRemaining, Kpi, WizardSteps } from "../subscription-ui"

describe("WizardSteps", () => {
  it("annonce l'étape en cours, son pourcentage, et coche les étapes terminées", () => {
    render(<WizardSteps current={2} labels={["Infos parent", "Élèves & durée", "Paiement"]} />)
    expect(screen.getByText("Étape 2 / 3")).toBeInTheDocument()
    expect(screen.getByText("67%")).toBeInTheDocument()
    expect(screen.getByText("Élèves & durée").closest("li")).toHaveAttribute("aria-current", "step")
    expect(screen.getByText("Infos parent").closest("li")).not.toHaveAttribute("aria-current")
    // Étape 1 faite : pastille cochée (pas de chiffre) ; étape 3 à venir : son chiffre reste affiché.
    expect(screen.getByText("Infos parent").closest("li")).not.toHaveTextContent("1")
    expect(screen.getByText("Paiement").closest("li")).toHaveTextContent("3")
  })
})

describe("DaysRemaining", () => {
  it("passe à l'orange à 7 jours et moins, reste neutre au-delà", () => {
    render(<><DaysRemaining days={7} /><DaysRemaining days={8} /></>)
    expect(screen.getByText("7 jours")).toHaveClass("bg-warning-tint")
    expect(screen.getByText("8 jours")).toHaveClass("bg-neutral-soft")
  })

  it("accorde le singulier à 0 et 1 jour", () => {
    render(<><DaysRemaining days={1} /><DaysRemaining days={0} /></>)
    expect(screen.getByText("1 jour")).toHaveClass("bg-warning-tint")
    expect(screen.getByText("0 jour")).toBeInTheDocument()
  })

  it("affiche un tiret quand la valeur est inconnue", () => {
    render(<DaysRemaining days={null} />)
    expect(screen.getByText("-")).toBeInTheDocument()
  })
})

describe("Kpi", () => {
  it("teinte la carte selon le ton et n'utilise jamais de dégradé", () => {
    const { container } = render(<Kpi label="À surveiller" value={3} hint="Échus ou expirant" tone="warning" />)
    expect(screen.getByText("À surveiller")).toBeInTheDocument()
    expect(screen.getByText("3")).toBeInTheDocument()
    expect(container.firstChild).toHaveClass("bg-warning-tint")
    expect((container.firstChild as HTMLElement).className).not.toMatch(/gradient/)
  })

  it("la carte d'emphase est un fond plein bleu", () => {
    const { container } = render(<Kpi label="Encaissé" value="1 000 FCFA" tone="emphasis" />)
    expect(container.firstChild).toHaveClass("bg-blue-700", "text-white")
  })
})
