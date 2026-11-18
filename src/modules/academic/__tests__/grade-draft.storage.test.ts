import { beforeEach, describe, expect, it, vi } from "vitest"

import { loadGradeDraft, persistGradeDraft } from "../grade-draft.storage"

describe("brouillon local des notes", () => {
  beforeEach(() => window.localStorage.clear())

  it("relit ce qui a été enregistré, sans les valeurs déjà identiques à la note enregistrée", () => {
    persistGradeDraft("e1", { a: "12", b: "9" })
    expect(loadGradeDraft("e1", new Map([["a", "12"]]))).toEqual({ b: "9" })
  })
  it("sépare les devoirs et supprime le brouillon quand il est vide", () => {
    persistGradeDraft("e1", { a: "12" })
    expect(loadGradeDraft("e2", new Map())).toEqual({})
    persistGradeDraft("e1", {})
    expect(window.localStorage.getItem("ivoiredu:grade-draft:e1")).toBeNull()
  })
  it("ignore un contenu illisible ou un stockage indisponible", () => {
    window.localStorage.setItem("ivoiredu:grade-draft:e1", "pas du json")
    expect(loadGradeDraft("e1", new Map())).toEqual({})
    window.localStorage.setItem("ivoiredu:grade-draft:e1", JSON.stringify({ a: 12 }))
    expect(loadGradeDraft("e1", new Map())).toEqual({})
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota") })
    expect(() => persistGradeDraft("e1", { a: "1" })).not.toThrow()
    vi.restoreAllMocks()
  })
})
