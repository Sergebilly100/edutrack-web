import { beforeEach, describe, expect, it, vi } from "vitest"

import { clearAllGradeDrafts, loadGradeDraft, persistGradeDraft } from "../grade-draft.storage"

const SCOPE = "school_a:user-1"

describe("brouillon local des notes", () => {
  beforeEach(() => window.localStorage.clear())

  it("relit ce qui a été enregistré, sans les valeurs déjà identiques à la note enregistrée", () => {
    persistGradeDraft(SCOPE, "e1", { a: "12", b: "9" }, new Map())
    expect(loadGradeDraft(SCOPE, "e1", new Map())).toEqual({ a: "12", b: "9" })
    persistGradeDraft(SCOPE, "e1", { a: "12", b: "9" }, new Map([["a", "12"]]))
    expect(loadGradeDraft(SCOPE, "e1", new Map([["a", "12"]]))).toEqual({ b: "9" })
  })
  it("sépare les devoirs et supprime le brouillon quand il est vide", () => {
    persistGradeDraft(SCOPE, "e1", { a: "12" }, new Map())
    expect(loadGradeDraft(SCOPE, "e2", new Map())).toEqual({})
    persistGradeDraft(SCOPE, "e1", {}, new Map())
    expect(window.localStorage.getItem(`ivoiredu:grade-draft:${SCOPE}:e1`)).toBeNull()
  })
  it("F2-U7-05 : un autre compte ou une autre école ne voit pas le brouillon", () => {
    persistGradeDraft(SCOPE, "e1", { a: "12" }, new Map())
    expect(loadGradeDraft("school_a:user-2", "e1", new Map())).toEqual({})
    expect(loadGradeDraft("school_b:user-1", "e1", new Map())).toEqual({})
  })
  it("F2-U3-08 : une note enregistrée plus récente n'est jamais écrasée par un vieux brouillon", () => {
    persistGradeDraft(SCOPE, "e1", { a: "12", b: "9" }, new Map([["a", "10"]]))
    // Entre-temps, la note de a a été corrigée à 15 sur un autre appareil ; b est inchangé.
    expect(loadGradeDraft(SCOPE, "e1", new Map([["a", "15"]]))).toEqual({ b: "9" })
  })
  it("F2-U7-05 : la déconnexion efface tous les brouillons de notes, et seulement eux", () => {
    persistGradeDraft(SCOPE, "e1", { a: "12" }, new Map())
    persistGradeDraft("school_b:user-9", "e2", { c: "8" }, new Map())
    window.localStorage.setItem("autre-cle", "garde")
    clearAllGradeDrafts()
    expect(loadGradeDraft(SCOPE, "e1", new Map())).toEqual({})
    expect(loadGradeDraft("school_b:user-9", "e2", new Map())).toEqual({})
    expect(window.localStorage.getItem("autre-cle")).toBe("garde")
  })
  it("ignore un contenu illisible, l'ancien format ou un stockage indisponible", () => {
    window.localStorage.setItem(`ivoiredu:grade-draft:${SCOPE}:e1`, "pas du json")
    expect(loadGradeDraft(SCOPE, "e1", new Map())).toEqual({})
    window.localStorage.setItem(`ivoiredu:grade-draft:${SCOPE}:e1`, JSON.stringify({ a: "12" }))
    expect(loadGradeDraft(SCOPE, "e1", new Map())).toEqual({})
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota") })
    expect(() => persistGradeDraft(SCOPE, "e1", { a: "1" }, new Map())).not.toThrow()
    vi.restoreAllMocks()
  })
})
