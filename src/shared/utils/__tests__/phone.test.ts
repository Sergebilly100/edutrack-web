import { describe, expect, it } from "vitest"

import {
  formatIvorianPhone, fromPhoneInputText, phoneHref, toPhoneInputText, toPhoneSearchTerm,
} from "@/shared/utils/phone"

describe("format des numéros de téléphone", () => {
  it("affiche un numéro stocké, local ou avec indicatif en +225 07 01 23 45 67", () => {
    for (const value of ["2250701234567", "+2250701234567", "0701234567", "00225 07 01 23 45 67"]) {
      expect(formatIvorianPhone(value)).toBe("+225 07 01 23 45 67")
    }
  })

  it("laisse tel quel ce qui n'est pas un numéro ivoirien et rend vide une absence", () => {
    expect(formatIvorianPhone("kone0701234567@exemple.ci")).toBe("kone0701234567@exemple.ci")
    expect(formatIvorianPhone("+33 6 12 34 56 78")).toBe("+33 6 12 34 56 78")
    expect(formatIvorianPhone(null)).toBe("")
  })

  it("convertit la saisie vers la valeur stockée, collage avec indicatif compris", () => {
    expect(fromPhoneInputText("07 01")).toBe("2250701")
    expect(fromPhoneInputText("+225 07 01 23 45 67")).toBe("2250701234567")
    expect(fromPhoneInputText("07 01 23 45 67 8")).toBe("2250701234567")
    expect(fromPhoneInputText("")).toBe("")
  })

  it("montre dans le champ les chiffres groupés, sans l'indicatif", () => {
    expect(toPhoneInputText("2250701234567")).toBe("07 01 23 45 67")
    expect(toPhoneInputText("2250701")).toBe("07 01")
    expect(toPhoneInputText("+33612345678")).toBe("+33612345678")
  })

  it("compose un lien d'appel avec le +", () => {
    expect(phoneHref("2250701234567")).toBe("tel:+2250701234567")
  })

  it("cherche un numéro tapé avec des espaces sans toucher à un nom", () => {
    expect(toPhoneSearchTerm("07 01 23")).toBe("070123")
    expect(toPhoneSearchTerm("Koné Aya")).toBe("Koné Aya")
  })
})
