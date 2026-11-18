import { describe, expect, it } from "vitest"

import type { SubjectPreparation } from "../academic.api"
import { classBadge, classNextStepLabel, defaultEntryPeriodId, pickPriorityAction, summarizeClassProgress, type ClassProgress } from "../teacher-class-progress.logic"

const subject = (overrides: Partial<SubjectPreparation> = {}): SubjectPreparation => ({
  subjectId: "s1", subjectName: "Anglais", status: "in_progress", calculationStarted: false, noEvaluation: false,
  correctionStatus: null, evaluationCount: 2, expectedGrades: 24, enteredGrades: 24, missingGrades: 0,
  reasons: [], canStartCalculation: true, canRecalculate: false, canFinalize: false,
  ...overrides,
})

describe("summarizeClassProgress", () => {
  it("signale les notes manquantes comme saisie en cours", () => {
    const result = summarizeClassProgress([subject({ enteredGrades: 10, missingGrades: 14, expectedGrades: 24 })], false)
    expect(result).toMatchObject({ state: "in-progress", entered: 10, expected: 24, missing: 14, percent: 42 })
    expect(classNextStepLabel(result)).toBe("Prochaine étape : saisir les notes")
  })

  it("passe à valider quand toutes les notes sont saisies", () => {
    expect(summarizeClassProgress([subject()], false)).toMatchObject({ state: "to-validate", percent: 100 })
  })

  it("reconnaît une classe dont toutes les matières sont validées", () => {
    const result = summarizeClassProgress([subject({ status: "completed", calculationStarted: true })], false)
    expect(result.state).toBe("validated")
  })

  it("garde la validation même si la période est clôturée", () => {
    expect(summarizeClassProgress([subject({ status: "completed", calculationStarted: true })], true).state).toBe("validated")
    expect(summarizeClassProgress([subject()], true).state).toBe("closed")
  })

  it("propose de programmer une évaluation quand aucune n'existe", () => {
    const result = summarizeClassProgress([subject({ evaluationCount: 0, expectedGrades: 0, enteredGrades: 0 })], false)
    expect(result).toMatchObject({ state: "to-schedule", percent: 0 })
  })

  it("additionne les matières d'une même classe", () => {
    const result = summarizeClassProgress([
      subject({ subjectName: "Anglais", enteredGrades: 20, expectedGrades: 20 }),
      subject({ subjectId: "s2", subjectName: "Français", enteredGrades: 5, missingGrades: 15, expectedGrades: 20 }),
    ], false)
    expect(result).toMatchObject({ state: "in-progress", entered: 25, expected: 40, missing: 15, subjectNames: ["Anglais", "Français"] })
  })

  it("ne divise pas par zéro sans matière", () => {
    expect(summarizeClassProgress([], false)).toMatchObject({ state: "to-schedule", percent: 0 })
  })
})

describe("defaultEntryPeriodId", () => {
  const period = (id: string, startDate: string, notesEntryOpen: boolean) => ({ id, startDate, notesEntryOpen }) as never
  it("prend la période de saisie ouverte la plus récente déjà commencée", () => {
    expect(defaultEntryPeriodId([period("t1", "2026-09-01", true), period("t2", "2026-12-01", true)], "2026-12-10")).toBe("t2")
  })
  it("retombe sur la première période ouverte quand aucune n'a commencé", () => {
    expect(defaultEntryPeriodId([period("t1", "2027-01-01", true)], "2026-12-10")).toBe("t1")
  })
  it("renvoie vide sans période ouverte", () => {
    expect(defaultEntryPeriodId([period("t1", "2026-09-01", false)], "2026-12-10")).toBe("")
  })
})

describe("classBadge", () => {
  it("abrège le niveau et la lettre de la classe", () => {
    expect(classBadge("3ème A")).toBe("3A")
    expect(classBadge("6ème B")).toBe("6B")
  })
  it("garde le nom court tel quel", () => {
    expect(classBadge("Tle")).toBe("T")
  })
})

describe("pickPriorityAction", () => {
  const row = (className: string, overrides: Partial<ClassProgress>) => ({
    className,
    progress: { state: "in-progress", entered: 0, expected: 10, missing: 5, percent: 0, subjectNames: [], ...overrides } as ClassProgress,
  })
  it("met les moyennes à valider avant la saisie", () => {
    const result = pickPriorityAction([row("6A", {}), row("3A", { state: "to-validate", missing: 0 })])
    expect(result).toMatchObject({ tab: "moyennes", label: "moyennes à valider", row: { className: "3A" } })
  })
  it("prend la saisie la plus en retard", () => {
    const result = pickPriorityAction([row("6A", { missing: 2 }), row("4A", { missing: 9 })])
    expect(result).toMatchObject({ tab: "evaluations", label: "9 notes manquantes", row: { className: "4A" } })
  })
  it("ne propose rien quand tout est à jour", () => {
    expect(pickPriorityAction([row("6A", { state: "validated", missing: 0 }), { className: "x", progress: null }])).toBeNull()
  })
})
