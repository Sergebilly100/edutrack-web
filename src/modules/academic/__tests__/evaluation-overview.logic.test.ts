import { describe, expect, it } from "vitest"

import { classifyEvaluation, evaluationClassAverage, formatDaysUntil, groupEvaluations } from "../evaluation-overview.logic"

const grade = (studentId: string, score = 12, maxScore = 20) => ({ studentId, score, maxScore })
const evaluation = (id: string, evaluationDate: string | null, grades: ReturnType<typeof grade>[] = []) => ({ id, evaluationDate, grades })
const today = "2026-11-18"
const studentIds = ["a", "b"]

describe("classifyEvaluation", () => {
  it("classe selon la date, la complétude et la clôture", () => {
    expect(classifyEvaluation(evaluation("e", "2026-11-17"), { studentIds, closed: false, today })).toBe("to-enter")
    expect(classifyEvaluation(evaluation("e", "2026-11-25"), { studentIds, closed: false, today })).toBe("upcoming")
    expect(classifyEvaluation(evaluation("e", "2026-11-17", [grade("a"), grade("b")]), { studentIds, closed: false, today })).toBe("done")
    expect(classifyEvaluation(evaluation("e", "2026-11-17", [grade("a")]), { studentIds, closed: true, today })).toBe("closed")
  })

  it("garde à saisir une classe sans élève confirmé : rien n'est complet", () => {
    expect(classifyEvaluation(evaluation("e", "2026-11-17"), { studentIds: [], closed: false, today })).toBe("to-enter")
  })

  it("ignore la note d'un élève qui n'est plus dans la classe", () => {
    expect(classifyEvaluation(evaluation("e", "2026-11-17", [grade("a"), grade("gone")]), { studentIds, closed: false, today })).toBe("to-enter")
  })
})

describe("groupEvaluations", () => {
  it("range les saisies avant les évaluations à venir et les terminées par date décroissante", () => {
    const groups = groupEvaluations(
      [
        evaluation("future", "2026-11-25"),
        evaluation("old-closed", "2026-11-04", [grade("a")]),
        evaluation("todo", "2026-11-17"),
        evaluation("recent-done", "2026-11-10", [grade("a"), grade("b")]),
      ],
      { studentIds, isClosed: (item) => item.id === "old-closed", today },
    )
    expect(groups.pending.map((item) => item.evaluation.id)).toEqual(["todo", "future"])
    expect(groups.finished.map((item) => item.evaluation.id)).toEqual(["recent-done", "old-closed"])
    expect(groups.counts).toEqual({ toEnter: 1, upcoming: 1, finished: 2 })
  })
})

describe("evaluationClassAverage", () => {
  it("ramène les notes sur 20 avant de moyenner", () => {
    expect(evaluationClassAverage({ grades: [grade("a", 10, 10), grade("b", 10, 20)] })).toBeCloseTo(15)
  })
  it("renvoie null sans note", () => {
    expect(evaluationClassAverage({ grades: [] })).toBeNull()
  })
})

describe("formatDaysUntil", () => {
  it("exprime le délai en jours", () => {
    expect(formatDaysUntil("2026-11-25", today)).toBe("dans 7 jours")
    expect(formatDaysUntil("2026-11-19", today)).toBe("demain")
    expect(formatDaysUntil("2026-11-18", today)).toBe("aujourd’hui")
  })
  it("ne dit rien d'une date passée ou absente", () => {
    expect(formatDaysUntil("2026-11-10", today)).toBeNull()
    expect(formatDaysUntil(null, today)).toBeNull()
  })
})

describe("classifyEvaluation avec absents et dispensés", () => {
  it("considère le devoir terminé quand chaque élève a une note ou un statut", () => {
    const base = { ...evaluation("e", "2026-11-17"), grades: [{ studentId: "s1", score: 12, maxScore: 20 }], statuses: [{ studentId: "s2" }] }
    expect(classifyEvaluation(base, { studentIds: ["s1", "s2"], closed: false, today: "2026-11-18" })).toBe("done")
    expect(classifyEvaluation(base, { studentIds: ["s1", "s2", "s3"], closed: false, today: "2026-11-18" })).toBe("to-enter")
  })
})

describe("devoir du jour pas encore tenu", () => {
  it("le compte « à venir », jamais « à saisir »", () => {
    const upcoming = { ...evaluation("a", today), gradeEntry: { state: "upcoming" as const, opensAt: "10:00" } }
    const notHeld = { ...evaluation("b", "2026-11-17"), gradeEntry: { state: "not_held" as const, opensAt: null } }
    const groups = groupEvaluations([upcoming, notHeld], { studentIds, isClosed: () => false, today })
    expect(groups.counts).toEqual({ toEnter: 0, upcoming: 2, finished: 0 })
    expect(groups.pending.map((item) => item.bucket)).toEqual(["not-held", "upcoming"])
  })
})
