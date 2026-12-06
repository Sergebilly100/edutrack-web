import { describe, expect, it } from "vitest"

import { AIDE_PAGES } from "../aide-pages"
import { adaptAidePage, adaptTourStep } from "../aide-wording"

const univ = { singular: "Étudiant", plural: "Étudiants", singularLower: "étudiant", pluralLower: "étudiants" }
const pupil = { singular: "Élève", plural: "Élèves", singularLower: "élève", pluralLower: "élèves" }
const textOf = (value: unknown) => JSON.stringify(value)

describe("aide et visites au terme de l'école", () => {
  it("école du supérieur : aucun texte d'aide ne dit plus « élève », identifiants et routes inchangés", () => {
    for (const page of AIDE_PAGES) {
      const adapted = adaptAidePage(page, univ)
      const visible = { espace: adapted.espace, titre: adapted.titre, resume: adapted.resume, prerequis: adapted.prerequis,
        taches: adapted.taches.map(({ titre, etapes, reserve }) => ({ titre, etapes, reserve })), bonASavoir: adapted.bonASavoir }
      expect(textOf(visible), page.id).not.toMatch(/élève/i)
      expect(adapted.id).toBe(page.id)
      expect(adapted.chemins).toEqual(page.chemins)
      expect(adapted.taches.map((task) => task.id)).toEqual(page.taches.map((task) => task.id))
    }
  })

  it("au moins une page parle bien des étudiants après adaptation", () => {
    expect(AIDE_PAGES.some((page) => textOf(adaptAidePage(page, univ)).includes("étudiant"))).toBe(true)
  })

  it("école élève : les pages sont rendues à l'identique", () => {
    for (const page of AIDE_PAGES) expect(adaptAidePage(page, pupil)).toEqual(page)
  })

  it("étape de visite : texte adapté, cible et contenu JSX intacts", () => {
    const step = adaptTourStep({ target: "[data-tour=students]", title: "Liste des élèves", content: "Retrouvez chaque élève." }, univ)
    expect(step).toEqual({ target: "[data-tour=students]", title: "Liste des étudiants", content: "Retrouvez chaque étudiant." })
    const jsx = { type: "p" }
    expect(adaptTourStep({ target: "body", content: jsx as never }, univ).content).toBe(jsx)
  })
})
