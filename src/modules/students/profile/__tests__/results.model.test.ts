import { describe, expect, it } from "vitest"

import {
  buildSubjectRows, filterEvaluations, shortPeriodLabel, summarizePeriods, visiblePeriods,
} from "@/modules/students/profile/results.model"
import type { StudentYearResults } from "@/modules/students/students.api"

const results: StudentYearResults = {
  studentId: "s", schoolYearId: "y",
  periods: [
    { id: "t1", label: "Trimestre 1", startDate: "2025-09-01", endDate: "2025-12-15", isCurrent: false, isFuture: false },
    { id: "t2", label: "Trimestre 2", startDate: "2026-01-05", endDate: "2026-03-30", isCurrent: true, isFuture: false },
    { id: "t3", label: "Trimestre 3", startDate: "2026-04-10", endDate: "2026-06-30", isCurrent: false, isFuture: true },
  ],
  evaluations: [
    { id: "e1", gradingPeriodId: "t1", periodLabel: "Trimestre 1", subjectName: "Français", label: "Devoir 1", evaluationDate: "2025-10-02", teacherName: null, score: 17.5, maxScore: 20, coefficient: 2 },
    { id: "e2", gradingPeriodId: "t1", periodLabel: "Trimestre 1", subjectName: "Anglais", label: "Devoir 2", evaluationDate: "2025-11-12", teacherName: null, score: 8, maxScore: 20, coefficient: 1 },
    { id: "e3", gradingPeriodId: "t2", periodLabel: "Trimestre 2", subjectName: "Français", label: "Devoir 3", evaluationDate: "2026-02-03", teacherName: null, score: 16, maxScore: 20, coefficient: 2 },
  ],
  averages: [
    { id: "g1", gradingPeriodId: "t1", periodLabel: "Trimestre 1", subjectName: null, average: 13.43, rank: 9 },
    { id: "f1", gradingPeriodId: "t1", periodLabel: "Trimestre 1", subjectName: "Français", average: 17.5, rank: null },
    { id: "g2", gradingPeriodId: "t2", periodLabel: "Trimestre 2", subjectName: null, average: 16.5, rank: 3 },
  ],
  conduct: [{ id: "c1", gradingPeriodId: "t1", periodLabel: "Trimestre 1", note: 17, coefficient: 1 }],
}

describe("results.model", () => {
  it("résume les périodes, avec moyenne provisoire pour la période en cours et sans période à venir", () => {
    const summaries = summarizePeriods(results)
    expect(summaries).toHaveLength(2)
    expect(summaries[0]).toMatchObject({ average: 13.43, rank: 9, provisional: false })
    expect(summaries[1]).toMatchObject({ average: 16.5, provisional: true, evaluationCount: 1 })
  })

  it("n'affiche plus « provisoire » quand toutes les matières de la période en cours sont validées", () => {
    const validated: StudentYearResults = {
      ...results,
      periods: results.periods.map((period) => (period.id === "t2" ? { ...period, isValidated: true } : period)),
    }
    expect(summarizePeriods(validated)[1]).toMatchObject({ average: 16.5, provisional: false })
  })

  it("donne la raison courte quand la moyenne est indisponible, sans jamais mettre 0", () => {
    const empty: StudentYearResults = { ...results, evaluations: [], averages: [], conduct: [] }
    const [first] = summarizePeriods(empty)
    expect(first.average).toBeNull()
    expect(first.unavailableReason).toBe("0 note publiée")
    const withNotes = summarizePeriods({ ...results, averages: [] })[0]
    expect(withNotes.unavailableReason).toBe("moyenne non calculée")
  })

  it("construit une ligne par matière avec moyenne et notes par période", () => {
    const rows = buildSubjectRows(results, visiblePeriods(results, null))
    expect(rows.map((row) => row.subject)).toEqual(["Anglais", "Français"])
    const french = rows[1].cells.get("t1")
    expect(french?.average).toBe(17.5)
    expect(french?.evaluations).toHaveLength(1)
    expect(rows[0].cells.get("t1")?.average).toBeNull()
    expect(rows[0].cells.get("t2")?.evaluations).toHaveLength(0)
  })

  it("filtre localement par période, par matière et par recherche, du plus récent au plus ancien", () => {
    expect(filterEvaluations(results, { periodId: null, subject: null, search: "" }).map((row) => row.id)).toEqual(["e3", "e2", "e1"])
    expect(filterEvaluations(results, { periodId: "t1", subject: null, search: "" }).map((row) => row.id)).toEqual(["e2", "e1"])
    expect(filterEvaluations(results, { periodId: null, subject: "Français", search: "" })).toHaveLength(2)
    expect(filterEvaluations(results, { periodId: null, subject: null, search: "devoir 3" }).map((row) => row.id)).toEqual(["e3"])
  })

  it("abrège les libellés de période", () => {
    expect(shortPeriodLabel("Trimestre 2")).toBe("T2")
    expect(shortPeriodLabel("Semestre 1")).toBe("S1")
    expect(shortPeriodLabel("Année")).toBe("Année")
  })
})
