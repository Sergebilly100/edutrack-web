import { describe, expect, it } from "vitest"

import { averageDistribution, computeClassStats, filterAverages, formatRank, rankAverages, studentEvaluationSeries } from "../averages-overview.logic"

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
  it("classe par moyenne décroissante avec ex æquo et rejette les sans note en fin", () => {
    const ranked = rankAverages([
      { id: "a", average: 12 }, { id: "b", average: null }, { id: "c", average: 15 }, { id: "d", average: 12 },
    ])
    expect(ranked.map((row) => [row.id, row.rank])).toEqual([["c", 1], ["a", 2], ["d", 2], ["b", null]])
  })
})

describe("filterAverages / formatRank", () => {
  const rows = [{ average: 8 }, { average: 12 }, { average: null }]
  it("filtre sous la moyenne et sans note", () => {
    expect(filterAverages(rows, "below")).toEqual([{ average: 8 }])
    expect(filterAverages(rows, "missing")).toEqual([{ average: null }])
    expect(filterAverages(rows, "all")).toHaveLength(3)
  })
  it("écrit le rang en français", () => {
    expect([formatRank(1), formatRank(2), formatRank(11)]).toEqual(["1er", "2e", "11e"])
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
