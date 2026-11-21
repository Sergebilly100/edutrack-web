import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it } from "vitest"

import { HoursAwaitingNotice } from "../components/HoursAwaitingNotice"

const renderNotice = (props: Partial<Parameters<typeof HoursAwaitingNotice>[0]>) =>
  render(
    <MemoryRouter>
      <HoursAwaitingNotice teacherType="vacataire" sessions={2} hours={3} canOpenValidations {...props} />
    </MemoryRouter>
  )

describe("alerte d'heures en attente au moment de marquer payé", () => {
  it("ne s'affiche pas sans heures en attente", () => {
    const { container } = renderNotice({ sessions: 0, hours: 0 })
    expect(container).toBeEmptyDOMElement()
  })

  it("vacataire : prévient d'un complément à payer et propose de traiter les heures", () => {
    renderNotice({})
    expect(screen.getByRole("status")).toHaveTextContent(/2 cours/)
    expect(screen.getByRole("status")).toHaveTextContent(/complément à payer/i)
    expect(screen.getByRole("link", { name: /traiter les heures à valider/i })).toHaveAttribute("href", "/validations")
  })

  it("permanent : le paiement ne change pas, seule l'assiduité est concernée", () => {
    renderNotice({ teacherType: "permanent", sessions: 1, hours: 1 })
    expect(screen.getByRole("status")).toHaveTextContent(/1 cours/)
    expect(screen.getByRole("status")).toHaveTextContent(/salaire fixe/i)
    expect(screen.getByRole("status")).toHaveTextContent(/assiduité/i)
    expect(screen.getByRole("status")).not.toHaveTextContent(/complément à payer/i)
  })

  it("sans permission de validation, aucun lien n'est proposé", () => {
    renderNotice({ canOpenValidations: false })
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })
})
