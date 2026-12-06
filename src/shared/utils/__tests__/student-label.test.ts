import { describe, expect, it } from "vitest"

import {
  FALLBACK_STUDENT_LABELS,
  adaptStudentWording,
  countedStudents,
  studentNoun,
  studentPlural,
  toFollowColumnLabel,
} from "../student-label"

const students = { singular: "Étudiant(e)", plural: "Étudiants", singularLower: "étudiant(e)", pluralLower: "étudiants" }

describe("student-label", () => {
  it("falls back to « élèves » when no label is configured", () => {
    expect(toFollowColumnLabel(undefined)).toBe("À suivre (élèves)")
    expect(toFollowColumnLabel(null)).toBe("À suivre (élèves)")
    expect(toFollowColumnLabel(FALLBACK_STUDENT_LABELS)).toBe("À suivre (élèves)")
  })

  it("uses the configured plural for the column header", () => {
    expect(toFollowColumnLabel(students)).toBe("À suivre (étudiants)")
  })

  it("agrees singular and plural with the count", () => {
    expect(studentNoun(undefined, 0)).toBe("élève")
    expect(studentNoun(undefined, 1)).toBe("élève")
    expect(studentNoun(undefined, 2)).toBe("élèves")
    expect(studentNoun(students, 2)).toBe("étudiants")
    expect(countedStudents(undefined, 25)).toBe("25 élèves")
  })

  it("capitalizes on demand", () => {
    expect(studentPlural(undefined, { capitalized: true })).toBe("Élèves")
    expect(studentNoun(students, 1, { capitalized: true })).toBe("Étudiant(e)")
  })
})

describe("adaptStudentWording", () => {
  const univ = { singular: "Étudiant", plural: "Étudiants", singularLower: "étudiant", pluralLower: "étudiants" }

  it("remplace chaque forme en gardant majuscule, pluriel et élision", () => {
    expect(adaptStudentWording("Élèves inscrits", univ)).toBe("Étudiants inscrits")
    expect(adaptStudentWording("Fiche de l’élève, d'élèves, cet élève.", univ)).toBe("Fiche de l’étudiant, d'étudiants, cet étudiant.")
  })

  it("ne touche ni les mots voisins ni les identifiants sans accent", () => {
    const text = "La relève est élevée ; route /eleves et clé retrouver-eleve."
    expect(adaptStudentWording(text, univ)).toBe(text)
  })

  it("rend le texte tel quel pour une école élève ou sans terme chargé", () => {
    const text = "Aucun élève pour cet état"
    expect(adaptStudentWording(text, FALLBACK_STUDENT_LABELS)).toBe(text)
    expect(adaptStudentWording(text, undefined)).toBe(text)
  })
})
