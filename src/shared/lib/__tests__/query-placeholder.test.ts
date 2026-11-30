import { describe, expect, it } from "vitest"

import { keepPreviousWithin } from "../query-placeholder"

describe("keepPreviousWithin", () => {
  const sameStudent = keepPreviousWithin((key) => key[1] === "eleve-1")

  it("garde l'ancien résultat quand l'ancienne requête est dans le même périmètre", () => {
    expect(sameStudent(["données"], { queryKey: ["x", "eleve-1", "2026-10"] })).toEqual(["données"])
  })

  it("rejette l'ancien résultat quand le périmètre change (autre élève, classe ou école)", () => {
    expect(sameStudent(["données"], { queryKey: ["x", "eleve-2", "2026-10"] })).toBeUndefined()
  })

  it("ne renvoie rien sans requête précédente", () => {
    expect(sameStudent(undefined, undefined)).toBeUndefined()
    expect(sameStudent(["données"], undefined)).toBeUndefined()
  })
})
