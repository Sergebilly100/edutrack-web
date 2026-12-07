import { describe, expect, it } from "vitest"

import type { EvaluationWithGrades } from "../academic.api"
import { evaluationsOnCourse, plannedEvaluationLabel, type CourseRef } from "../planned-evaluations"

// 2026-12-07 est un lundi.
const course = (startTime: string, subjectId: string | null = "maths"): CourseRef => ({ classId: "c1", subjectId, date: "2026-12-07", startTime })
const evaluation = (over: Partial<EvaluationWithGrades> = {}) => ({
  id: "e1", type: "scheduled", subjectId: "maths", evaluationDate: "2026-12-07", dayOfWeek: null, startTime: "", ...over,
}) as EvaluationWithGrades

describe("rappel d’évaluation sur un cours", () => {
  it("retient un devoir du jour dans la matière du cours", () => {
    expect(evaluationsOnCourse(course("08:00"), [course("08:00")], [evaluation()])).toHaveLength(1)
  })

  it("ignore une autre date, une autre matière et une note spontanée", () => {
    const others = [
      evaluation({ evaluationDate: "2026-12-08" }),
      evaluation({ subjectId: "français" }),
      evaluation({ type: "spontaneous" }),
    ]
    expect(evaluationsOnCourse(course("08:00"), [course("08:00")], others)).toEqual([])
  })

  it("ne marque que le créneau choisi quand la matière revient deux fois dans la journée", () => {
    const day = [course("08:00"), course("14:00")]
    const onAfternoon = [evaluation({ dayOfWeek: 1, startTime: "14:00:00" })]
    expect(evaluationsOnCourse(day[0], day, onAfternoon)).toEqual([])
    expect(evaluationsOnCourse(day[1], day, onAfternoon)).toHaveLength(1)
  })

  it("revient à la matière quand le créneau choisi ne tombe pas ce jour-là (date déplacée)", () => {
    const moved = [evaluation({ dayOfWeek: 3, startTime: "14:00:00" })]
    expect(evaluationsOnCourse(course("08:00"), [course("08:00")], moved)).toHaveLength(1)
  })

  it("ne devine rien pour un cours sans matière officielle", () => {
    expect(evaluationsOnCourse(course("08:00", null), [course("08:00", null)], [evaluation()])).toEqual([])
  })

  it("accorde le libellé", () => {
    expect(plannedEvaluationLabel(0)).toBe("")
    expect(plannedEvaluationLabel(1)).toBe("Évaluation prévue")
    expect(plannedEvaluationLabel(2)).toBe("2 évaluations prévues")
  })
})
