import { describe, expect, it } from "vitest"

import { averageDistribution, computeClassStats, filterAverages, formatRank, rankAverages, shortPeriodLabel, studentEvaluationSeries, studentPeriodTrend, trendDelta } from "../averages-overview.logic"

describe("computeClassStats", () => {
  it("calcule moyenne, médiane, extrêmes et taux d'admis", () => {
    const stats = computeClassStats([15, 13, 12, 11, 9.5])
    expect(stats).toMatchObject({ count: 5, median: 12, max: 15, min: 9.5, passCount: 4, passPercent: 80 })
    expect(stats!.mean).toBeCloseTo(12.1)
  })
  it("prend la moyenne des deux valeurs centrales sur un effectif pair", () => {
    expect(computeClassStats([8, 10, 12, 14])!.median).toBe(11)
  })
  it("renvoie null sans moyenne", () => {
    expect(computeClassStats([])).toBeNull()
  })
})

describe("averageDistribution", () => {
  it("répartit par tranche de 5 et range 20 dans la dernière", () => {
    const buckets = averageDistribution([0, 4.9, 5, 9.99, 10, 14, 15, 20])
    expect(buckets.map((bucket) => bucket.count)).toEqual([2, 2, 2, 2])
    expect(buckets.map((bucket) => bucket.belowPass)).toEqual([true, true, false, false])
    expect(buckets[0]!.label).toBe("0–5")
  })
})

describe("rankAverages", () => {
  it("applique le rang dense des bulletins sur la moyenne arrondie, avec ex æquo", () => {
    const ranked = rankAverages([
      { id: "a", average: 15.004 }, { id: "b", average: null }, { id: "c", average: 15 }, { id: "d", average: 14.99 },
    ])
    expect(ranked.map((row) => [row.id, row.rank, row.rankTied])).toEqual([["a", 1, true], ["c", 1, true], ["d", 2, false], ["b", null, false]])
  })
})

describe("filterAverages / formatRank", () => {
  const rows = [{ average: 8 }, { average: 12 }, { average: null }]
  it("filtre sous la moyenne et sans note", () => {
    expect(filterAverages(rows, "below")).toEqual([{ average: 8 }])
    expect(filterAverages(rows, "missing")).toEqual([{ average: null }])
    expect(filterAverages(rows, "all")).toHaveLength(3)
  })
  it("écrit le rang des bulletins en français", () => {
    expect([formatRank(1), formatRank(2), formatRank(11), formatRank(1, true)]).toEqual(["1er", "2e", "11e", "1er ex"])
  })
})

describe("studentEvaluationSeries", () => {
  const grade = (studentId: string, score: number, maxScore = 20) => ({ studentId, score, maxScore })
  const evaluations = [
    { id: "e2", label: "Devoir 2", evaluationDate: "2026-11-04", grades: [grade("a", 14), grade("b", 10)] },
    { id: "e1", label: "Devoir 1", evaluationDate: "2026-10-05", grades: [grade("a", 8, 10), grade("b", 12)] },
    { id: "e3", label: "Devoir 3", evaluationDate: "2026-11-20", grades: [grade("b", 9)] },
  ]
  it("classe par date, ramène sur 20 et situe l'élève par rapport à la classe", () => {
    const series = studentEvaluationSeries(evaluations, "a", (_id, score) => score)
    expect(series.map((point) => point.id)).toEqual(["e1", "e2"])
    expect(series[0]).toMatchObject({ student: 16 })
    expect(series[0]!.classAverage).toBeCloseTo(14)
    expect(series[1]).toMatchObject({ student: 14, classAverage: 12 })
  })
  it("applique la note retenue (bonus / malus) fournie par l'appelant", () => {
    const series = studentEvaluationSeries(evaluations, "a", (id, score) => (id === "e2" ? score + 2 : score))
    expect(series[1]!.student).toBe(16)
  })
})

describe("studentPeriodTrend / trendDelta", () => {
  const periods = [{ id: "p1", label: "Trimestre 1" }, { id: "p2", label: "Trimestre 2" }, { id: "p3", label: "Trimestre 3" }]
  const averages = {
    p1: [{ studentId: "a", average: 10 }, { studentId: "b", average: 14 }],
    p2: [{ studentId: "a", average: 13 }, { studentId: "b", average: 11 }],
    p3: undefined,
  }
  it("ne garde que les périodes avec des moyennes, élève et classe côte à côte", () => {
    const trend = studentPeriodTrend(periods, averages, "a")
    expect(trend.map((point) => [point.label, point.student, point.classMean])).toEqual([["T1", 10, 12], ["T2", 13, 12]])
  })
  it("laisse l'élève vide quand il n'a pas de moyenne à une période", () => {
    expect(studentPeriodTrend(periods, averages, "c").map((point) => point.student)).toEqual([null, null])
  })
  it("calcule la progression entre les deux dernières moyennes", () => {
    expect(trendDelta(studentPeriodTrend(periods, averages, "a"))).toBe(3)
    expect(trendDelta(studentPeriodTrend(periods.slice(0, 1), averages, "a"))).toBeNull()
  })
  it("abrège les libellés de période", () => {
    expect([shortPeriodLabel("Trimestre 3"), shortPeriodLabel("Semestre 1"), shortPeriodLabel("Rentrée")]).toEqual(["T3", "S1", "Rentrée"])
  })
})
