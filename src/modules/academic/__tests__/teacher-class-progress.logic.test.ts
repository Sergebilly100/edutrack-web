import { describe, expect, it } from "vitest"

import type { SubjectPreparation } from "../academic.api"
import { classBadge, classNextStepLabel, countDueMissingGrades, countOtherPendingClasses, daysUntilPeriodEnd, defaultEntryPeriodId, describeMissingGrades, describePriorityContext, oldestPendingEvaluation, pickPriorityAction, summarizeClassProgress, type ClassProgress } from "../teacher-class-progress.logic"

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
    dueMissing: overrides.missing ?? 5,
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
    expect(pickPriorityAction([row("6A", { state: "validated", missing: 0 }), { className: "x", dueMissing: 0, progress: null }])).toBeNull()
  })
})

// Audit UI du 06/12 (§4) : « 24 notes manquantes » au tableau de bord pour un seul devoir à venir.
describe("notes dues", () => {
  const preparation = [{ subjectId: "m", evaluationCount: 2, expectedGrades: 48 }]
  const evaluation = (date: string, graded: number) => ({ type: "scheduled" as const, subjectId: "m", evaluationDate: date, grades: Array.from({ length: graded }), statuses: [] })
  it("ne compte que les devoirs dont la date est arrivée", () => {
    expect(countDueMissingGrades([evaluation("2026-11-10", 20), evaluation("2026-11-30", 0)], preparation, "2026-11-18")).toBe(4)
    expect(countDueMissingGrades([evaluation("2026-11-30", 0)], preparation, "2026-11-18")).toBe(0)
  })
  it("ne fait pas d'une classe dont seul un devoir à venir attend ses notes une priorité", () => {
    const progress = { state: "in-progress", entered: 0, expected: 24, missing: 24, percent: 0, subjectNames: [] } as ClassProgress
    expect(pickPriorityAction([{ className: "3A", dueMissing: 0, progress }])).toBeNull()
  })
})

describe("contexte de la classe prioritaire", () => {
  const today = "2026-11-18"
  const preparation = [{ subjectId: "m", evaluationCount: 2, expectedGrades: 48 }]
  const evaluation = (id: string, date: string, graded: number, statuses = 0) => ({
    id, label: id, type: "scheduled" as const, subjectId: "m", evaluationDate: date,
    grades: Array.from({ length: graded }), statuses: Array.from({ length: statuses }),
  })
  it("retient le devoir passé le plus ancien dont des notes manquent", () => {
    const result = oldestPendingEvaluation([evaluation("Devoir 2", "2026-11-12", 20), evaluation("Devoir 1", "2026-11-05", 22, 2), evaluation("Devoir 3", "2026-11-12", 10)], preparation, today)
    expect(result).toEqual({ id: "Devoir 2", label: "Devoir 2", daysSince: 6 })
  })
  it("ignore les devoirs à venir, complets ou sans matière préparée", () => {
    expect(oldestPendingEvaluation([evaluation("Futur", "2026-11-25", 0), evaluation("Complet", "2026-11-05", 24)], preparation, today)).toBeNull()
    expect(oldestPendingEvaluation([{ ...evaluation("X", "2026-11-05", 0), subjectId: "autre" }], preparation, today)).toBeNull()
  })
  it("compte les jours avant la fin de période", () => {
    expect(daysUntilPeriodEnd("2026-11-25", today)).toBe(7)
    expect(daysUntilPeriodEnd("2026-11-18", today)).toBe(0)
    expect(daysUntilPeriodEnd("2026-11-01", today)).toBeNull()
    expect(daysUntilPeriodEnd("", today)).toBeNull()
  })
  it("liste les éléments pertinents et marque l'urgence à une semaine de la fin", () => {
    const calm = describePriorityContext({ oldestPending: { id: "Devoir 2", label: "Devoir 2", daysSince: 6 }, periodEndDate: "2026-12-20" }, 2, today)
    expect(calm).toEqual({ details: ["« Devoir 2 » non noté depuis 6 j", "2 autres classes à traiter"], urgent: false })
    const urgent = describePriorityContext({ oldestPending: null, periodEndDate: "2026-11-23" }, 1, today)
    expect(urgent).toEqual({ details: ["fin de période dans 5 j", "1 autre classe à traiter"], urgent: true })
  })
  it("ne compte comme autres classes que celles qui ont du travail", () => {
    const row = (state: ClassProgress["state"]) => ({ progress: { state, entered: 0, expected: 0, missing: 0, percent: 0, subjectNames: [] } as ClassProgress })
    expect(countOtherPendingClasses([row("in-progress"), row("validated"), row("to-validate"), row("closed")], 0)).toBe(1)
  })
})

describe("devoir qui n’a pas encore eu lieu", () => {
  const waiting = (extra: Partial<SubjectPreparation>) => subject({ evaluationCount: 1, expectedGrades: 24, enteredGrades: 0, missingGrades: 24, dueMissingGrades: 0, ...extra })

  it("ne dit pas « saisie en cours » et ne compte aucune note à saisir", () => {
    const result = summarizeClassProgress([waiting({ upcomingGrades: 24 })], false)
    expect(result).toMatchObject({ state: "upcoming", missing: 0, expected: 0 })
    expect(classNextStepLabel(result)).toBe("Rien à saisir avant le devoir")
    expect(describeMissingGrades(waiting({ upcomingGrades: 24 })).kind).toBe("upcoming")
  })

  it("demande de reprogrammer un devoir qui n’a pas eu lieu", () => {
    expect(summarizeClassProgress([waiting({ notHeldGrades: 24 })], false).state).toBe("to-reschedule")
    expect(describeMissingGrades(waiting({ notHeldGrades: 24 })).kind).toBe("not-held")
  })

  it("suit l’état du serveur le jour du devoir", () => {
    const evaluation = { type: "scheduled" as const, subjectId: "m", evaluationDate: "2026-11-18", grades: [], statuses: [], missingGrades: 24 }
    const count = (state: "open" | "upcoming" | "not_held") => countDueMissingGrades([{ ...evaluation, gradeEntry: { state, opensAt: null } }], [], "2026-11-18")
    expect([count("upcoming"), count("not_held"), count("open")]).toEqual([0, 0, 24])
  })
})
