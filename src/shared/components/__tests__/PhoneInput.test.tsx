import { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { PhoneInput } from "@/shared/components/PhoneInput"

function Field({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <PhoneInput aria-label="Téléphone" value={value} onValueChange={setValue} />
      <output>{value}</output>
    </>
  )
}

const field = () => screen.getByLabelText<HTMLInputElement>("Téléphone")
const stored = () => screen.getByRole("status").textContent
const change = (value: string, caret = value.length) =>
  fireEvent.change(field(), { target: { value, selectionStart: caret, selectionEnd: caret } })

describe("PhoneInput", () => {
  it("groupe les chiffres pendant la frappe et garde la valeur stockée", () => {
    render(<Field />)
    change("070")
    expect(field()).toHaveValue("07 0")
    change("07 01234567")
    expect(field()).toHaveValue("07 01 23 45 67")
    expect(stored()).toBe("2250701234567")
  })

  it("retire l'indicatif d'un numéro collé", () => {
    render(<Field />)
    change("+225 07 01 23 45 67")
    expect(field()).toHaveValue("07 01 23 45 67")
    expect(stored()).toBe("2250701234567")
  })

  it("garde le curseur à sa place quand on corrige au milieu", () => {
    render(<Field initial="2250701234567" />)
    change("07 091 23 45 67", 5)
    expect(field().selectionStart).toBe(5)
  })

  it("place le curseur avant l'espace pour que l'effacement atteigne le chiffre", () => {
    render(<Field initial="2250701" />)
    field().setSelectionRange(3, 3)
    fireEvent.keyDown(field(), { key: "Backspace" })
    expect(field().selectionStart).toBe(2)
  })

  it("vide la valeur quand le champ est effacé", () => {
    render(<Field initial="2250701234567" />)
    change("")
    expect(field()).toHaveValue("")
    expect(stored()).toBe("")
  })
})
