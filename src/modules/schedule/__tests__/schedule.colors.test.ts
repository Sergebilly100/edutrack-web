import { describe, expect, it } from "vitest"

import {
  buildSubjectColorMap,
  getSubjectColor,
  NEUTRAL_SUBJECT_COLOR,
  SUBJECT_PALETTE,
  subjectColorKey,
} from "../schedule.colors"

describe("couleur unique par matière", () => {
  it("donne une couleur différente à chaque matière", () => {
    const names = ["Mathématiques", "Français", "Anglais", "SVT", "Histoire-Géo", "EPS"]
    const colors = buildSubjectColorMap(names)
    const cards = names.map((name) => getSubjectColor(colors, { subject: name }).card)
    expect(new Set(cards).size).toBe(names.length)
  })

  it("remplit toute la palette sans doublon, puis réutilise les couleurs", () => {
    const names = Array.from({ length: SUBJECT_PALETTE.length + 2 }, (_, i) => `Matière ${String(i).padStart(2, "0")}`)
    const colors = buildSubjectColorMap(names)
    const distinct = new Set(names.slice(0, SUBJECT_PALETTE.length).map((n) => getSubjectColor(colors, { subject: n }).card))
    expect(distinct.size).toBe(SUBJECT_PALETTE.length)
  })

  it("ne dépend pas de l'ordre des cours reçus", () => {
    const a = buildSubjectColorMap(["Maths", "Français", "SVT"])
    const b = buildSubjectColorMap(["SVT", "Maths", "Français", "Maths"])
    for (const subject of ["Maths", "Français", "SVT"]) {
      expect(getSubjectColor(a, { subject })).toEqual(getSubjectColor(b, { subject }))
    }
  })

  it("traite casse, accents et espaces comme la même matière", () => {
    expect(subjectColorKey("  Français ")).toBe(subjectColorKey("francais"))
    const colors = buildSubjectColorMap(["Français", "francais", "Maths"])
    expect(colors.size).toBe(2)
  })

  it("repli neutre pour une matière inconnue", () => {
    expect(getSubjectColor(buildSubjectColorMap(["Maths"]), { subject: "Inconnue" })).toBe(NEUTRAL_SUBJECT_COLOR)
  })
})
