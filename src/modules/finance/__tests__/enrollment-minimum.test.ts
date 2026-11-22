import { describe, expect, it } from "vitest"

import { EMPTY_ENROLLMENT_MINIMUM, enrollmentMinimumValue, isEnrollmentMinimumValid } from "../enrollment-minimum"

describe("enrollment-minimum", () => {
  it("n’envoie rien tant que l’option est décochée ou que l’élève n’est pas en attente de caisse", () => {
    expect(enrollmentMinimumValue(EMPTY_ENROLLMENT_MINIMUM, true)).toBeUndefined()
    expect(enrollmentMinimumValue({ enabled: true, amount: "25000" }, false)).toBeUndefined()
  })

  it("envoie le montant saisi quand l’option est cochée pour une inscription en attente", () => {
    expect(enrollmentMinimumValue({ enabled: true, amount: "25000" }, true)).toBe(25000)
  })

  it("ignore un montant vide ou nul", () => {
    expect(enrollmentMinimumValue({ enabled: true, amount: "" }, true)).toBeUndefined()
    expect(enrollmentMinimumValue({ enabled: true, amount: "0" }, true)).toBeUndefined()
  })

  it("valide : option décochée toujours valide, cochée exige un montant > 0 et ≤ plafond (borne incluse)", () => {
    expect(isEnrollmentMinimumValid(EMPTY_ENROLLMENT_MINIMUM, true)).toBe(true)
    expect(isEnrollmentMinimumValid({ enabled: true, amount: "10" }, false)).toBe(true)
    expect(isEnrollmentMinimumValid({ enabled: true, amount: "" }, true)).toBe(false)
    expect(isEnrollmentMinimumValid({ enabled: true, amount: "0" }, true)).toBe(false)
    expect(isEnrollmentMinimumValid({ enabled: true, amount: "100000" }, true, 100000)).toBe(true)
    expect(isEnrollmentMinimumValid({ enabled: true, amount: "100001" }, true, 100000)).toBe(false)
    expect(isEnrollmentMinimumValid({ enabled: true, amount: "999999" }, true)).toBe(true)
  })
})
