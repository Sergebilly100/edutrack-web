import { describe, expect, it } from "vitest"

import { withMatricule } from "../person-name"

describe("withMatricule", () => {
  it("ajoute le matricule entre parenthèses pour distinguer deux homonymes", () => {
    expect(withMatricule("KONÉ Aya", "PRF-0042")).toBe("KONÉ Aya (PRF-0042)")
  })

  it("retourne le nom seul sans matricule ou avec un matricule vide", () => {
    expect(withMatricule("KONÉ Aya", null)).toBe("KONÉ Aya")
    expect(withMatricule("KONÉ Aya", undefined)).toBe("KONÉ Aya")
    expect(withMatricule("KONÉ Aya", "  ")).toBe("KONÉ Aya")
  })
})
