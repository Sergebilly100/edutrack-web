import { describe, expect, it } from "vitest"

import type { EvaluationWithGrades } from "@/modules/academic/academic.api"
import {
  adjustmentStatus,
  blockingReason,
  parseCoefficient,
  parsePoints,
  parseScore,
  pastEvaluations,
  pointsAmount,
  resolveBonusChoice,
  upcomingEvaluation,
} from "@/modules/academic/spontaneous-grade.logic"
import { retainedScore } from "@/shared/lib/grade-points"

const devoir = (id: string, evaluationDate: string | null, subjectId = "maths", type: "scheduled" | "spontaneous" = "scheduled") =>
  ({ id, label: id, type, subjectId, evaluationDate, coefficient: 1, grades: [] }) as unknown as EvaluationWithGrades

describe("note spontanée : règles d’affichage", () => {
  it("lit les points, la note et le coefficient à la française", () => {
    expect(parsePoints("+2")).toBe(2)
    expect(parsePoints("−1,5")).toBe(-1.5)
    expect(parsePoints("0")).toBeNull()
    expect(parsePoints("21")).toBeNull()
    expect(parseScore("15,5")).toBe(15.5)
    expect(parseScore("20,5")).toBeNull()
    expect(parseCoefficient("0")).toBeNull()
    expect(parseCoefficient("1,5")).toBe(1.5)
  })

  it("choisit le prochain devoir de la matière, à la date du cours ou après", () => {
    const evaluations = [devoir("passé", "2026-10-01"), devoir("lointain", "2026-11-20"), devoir("proche", "2026-10-13"),
      devoir("autre-matière", "2026-10-14", "français"), devoir("note-sur-20", "2026-10-14", "maths", "spontaneous"),
      devoir("ancien-sans-date", null)]
    expect(upcomingEvaluation(evaluations, "maths", "2026-10-13")?.id).toBe("proche")
    expect(pastEvaluations(evaluations, "maths", "2026-10-13").map((item) => item.id)).toEqual(["proche", "passé", "ancien-sans-date"])
    expect(upcomingEvaluation(evaluations, "maths", "2026-12-01")).toBeNull()
  })

  it("range les points selon les devoirs disponibles", () => {
    expect(resolveBonusChoice(null, true, 2)).toBe("next")
    expect(resolveBonusChoice("previous", true, 2)).toBe("previous")
    expect(resolveBonusChoice("previous", true, 0)).toBe("next")
    expect(resolveBonusChoice(null, false, 1)).toBe("previous")
    expect(resolveBonusChoice("next", false, 1)).toBe("previous")
    expect(resolveBonusChoice("previous", false, 0)).toBe("later")
  })

  it("dit pourquoi le bouton est grisé, et écrit les quantités", () => {
    expect(blockingReason({ invalid: "la note", needsDevoir: true, missing: ["le justificatif"] })).toBe("Corrigez la note pour continuer.")
    expect(blockingReason({ invalid: null, needsDevoir: true, missing: ["le justificatif"] })).toBe("Choisissez le devoir concerné.")
    expect(blockingReason({ invalid: null, needsDevoir: false, missing: ["la note"] })).toBe("1 champ obligatoire restant : la note.")
    expect(blockingReason({ invalid: null, needsDevoir: false, missing: [] })).toBeNull()
    expect([pointsAmount(1), pointsAmount(-3), pointsAmount(1.5)]).toEqual(["1 pt", "3 pts", "1,5 pt"])
  })

  it("borne la note retenue et distingue les états d’un bonus / malus", () => {
    expect(retainedScore(19, 20, [3])).toBe(20)
    expect(retainedScore(1, 20, [-2])).toBe(0)
    expect(adjustmentStatus({ appliesTo: "evaluation", evaluationId: "e1" })).toBe("applied")
    expect(adjustmentStatus({ appliesTo: "evaluation", evaluationId: null })).toBe("pending")
    expect(adjustmentStatus({ appliesTo: "average", evaluationId: null })).toBe("average")
  })
})
