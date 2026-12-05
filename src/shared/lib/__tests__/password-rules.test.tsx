import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { PasswordChecklist } from "@/shared/components/PasswordChecklist"
import { passwordRuleError } from "../password-rules"

describe("règles du mot de passe", () => {
  it.each(["Abc12", "abcdefg1", "Abcdefgh"])("refuse « %s »", (value) => {
    expect(passwordRuleError(value)).toEqual(expect.any(String))
  })

  it("accepte huit caractères avec une majuscule et un chiffre", () => {
    expect(passwordRuleError("Abcdefg1")).toBeNull()
  })

  it("affiche chaque contrainte et la concordance des deux saisies", () => {
    render(<PasswordChecklist id="rules" password="Abcdefg1" confirmation="Abcdefg1" />)
    expect(screen.getByText(/majuscule/i)).toBeInTheDocument()
    expect(screen.getByText(/saisies sont identiques/i)).toBeInTheDocument()
  })
})
