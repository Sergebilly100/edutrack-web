/**
 * Audit lot 10, F-T12-15 : les pastilles ne polluent plus le nom accessible des boutons de menu et
 * des fenêtres de détail ; leur information reste disponible comme description.
 */
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { Badge } from "@/components/ui/badge"
import { ActionBadge, actionBadgeId } from "@/shared/components/ActionBadge"
import { DetailDialog } from "@/shared/components/DetailDialog"

describe("F-T12-15 : noms accessibles sans pastilles", () => {
  it("un groupe de menu garde son nom ; la pastille devient sa description", () => {
    const id = actionBadgeId("group", "Vie scolaire")
    render(
      <button type="button" aria-describedby={id}>
        Vie scolaire
        <ActionBadge describedById={id} count={1} details={["Valider les absences"]} />
      </button>
    )
    const button = screen.getByRole("button", { name: "Vie scolaire" })
    expect(button).toHaveAccessibleDescription("1 action à effectuer : Valider les absences")
  })

  it("sans identifiant, la pastille garde son étiquette propre (usage hors bouton)", () => {
    render(<ActionBadge count={2} />)
    expect(screen.getByLabelText("2 actions à effectuer")).toBeInTheDocument()
  })

  it("le titre d'une fenêtre de détail ne contient pas ses pastilles", () => {
    render(
      <DetailDialog open onOpenChange={() => undefined} title="Remise sur frais" badges={<><Badge>Actif</Badge><Badge>En retard</Badge></>}>
        <p>Contenu</p>
      </DetailDialog>
    )
    expect(screen.getByRole("dialog", { name: "Remise sur frais" })).toBeInTheDocument()
    expect(screen.getByText("En retard")).toBeInTheDocument()
  })
})
