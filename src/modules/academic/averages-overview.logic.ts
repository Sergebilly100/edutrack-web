/** Lecture d'une classe à partir des moyennes enregistrées par le serveur (aucun recalcul de moyenne ici). */

export const PASS_MARK = 10

export type ClassStats = {
  count: number
  mean: number
  median: number
  max: number
  min: number
  passCount: number
  /** Part des élèves à ou au-dessus de la moyenne, entier de 0 à 100. */
  passPercent: number
}

export function computeClassStats(values: number[]): ClassStats | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!
  const passCount = sorted.filter((value) => value >= PASS_MARK).length
  return {
    count: sorted.length,
    mean: sorted.reduce((total, value) => total + value, 0) / sorted.length,
    median,
    max: sorted[sorted.length - 1]!,
    min: sorted[0]!,
    passCount,
    passPercent: Math.round((passCount / sorted.length) * 100),
  }
}

export type DistributionBucket = { label: string; from: number; count: number; belowPass: boolean }

/** Répartition 0–5, 5–10, 10–15, 15–20 (20 compte dans la dernière tranche). */
export function averageDistribution(values: number[]): DistributionBucket[] {
  const edges = [0, 5, 10, 15]
  return edges.map((from, index) => {
    const to = from + 5
    const last = index === edges.length - 1
    return {
      label: `${from}–${to}`,
      from,
      belowPass: to <= PASS_MARK,
      count: values.filter((value) => value >= from && (last ? value <= to : value < to)).length,
    }
  })
}

export type RankedAverage<T extends { average: number | null }> = T & { rank: number | null }

/** Classement par moyenne décroissante ; les ex æquo partagent le rang ; sans moyenne : pas de rang, en fin de liste. */
export function rankAverages<T extends { average: number | null }>(rows: T[]): Array<RankedAverage<T>> {
  const withAverage = rows.filter((row): row is T & { average: number } => row.average !== null)
    .sort((left, right) => right.average - left.average)
  const ranks = new Map<T, number>()
  withAverage.forEach((row, index) => {
    const previous = withAverage[index - 1]
    ranks.set(row, previous && previous.average === row.average ? ranks.get(previous)! : index + 1)
  })
  const without = rows.filter((row) => row.average === null)
  return [...withAverage, ...without].map((row) => ({ ...row, rank: ranks.get(row) ?? null }))
}

/** « 1er », « 2e », « 11e ». */
export const formatRank = (rank: number): string => (rank === 1 ? "1er" : `${rank}e`)

export type AverageFilter = "all" | "below" | "missing"

export function filterAverages<T extends { average: number | null }>(rows: T[], filter: AverageFilter): T[] {
  if (filter === "below") return rows.filter((row) => row.average !== null && row.average < PASS_MARK)
  if (filter === "missing") return rows.filter((row) => row.average === null)
  return rows
}

export type EvaluationPoint = { id: string; label: string; date: string; student: number; classAverage: number | null }

type SeriesEvaluation = {
  id: string
  label: string
  evaluationDate: string | null
  grades: Array<{ studentId: string; score: number; maxScore: number }>
}

/**
 * Notes d'un élève devoir après devoir (ramenées sur 20, bonus / malus du devoir inclus),
 * avec la moyenne de la classe au même devoir pour se situer. Les devoirs sans note de l'élève sont omis.
 */
export function studentEvaluationSeries(
  evaluations: SeriesEvaluation[],
  studentId: string,
  retained: (evaluationId: string, score: number, maxScore: number) => number,
): EvaluationPoint[] {
  return [...evaluations]
    .sort((left, right) => (left.evaluationDate ?? "").localeCompare(right.evaluationDate ?? ""))
    .flatMap((evaluation) => {
      const grade = evaluation.grades.find((item) => item.studentId === studentId)
      if (!grade || grade.maxScore <= 0) return []
      const classScores = evaluation.grades.filter((item) => item.maxScore > 0).map((item) => (item.score / item.maxScore) * 20)
      return [{
        id: evaluation.id,
        label: evaluation.label,
        date: evaluation.evaluationDate ?? "",
        student: (retained(evaluation.id, grade.score, grade.maxScore) / grade.maxScore) * 20,
        classAverage: classScores.length > 0 ? classScores.reduce((total, value) => total + value, 0) / classScores.length : null,
      }]
    })
}

export type PeriodTrendPoint = { periodId: string; label: string; student: number | null; classMean: number | null }

/** « Trimestre 2 » → « T2 », « Semestre 1 » → « S1 » ; tout autre libellé reste tel quel. */
export const shortPeriodLabel = (label: string): string =>
  label.replace(/trimestre\s*/i, "T").replace(/semestre\s*/i, "S").trim()

/**
 * Évolution d'un élève d'une période à l'autre dans une matière : T1, puis T1 et T2, puis T1, T2 et T3 selon la période
 * consultée. `periods` est déjà limité aux périodes jusqu'à la courante ; les moyennes sont celles enregistrées par le serveur.
 * Une période où ni l'élève ni la classe n'ont de moyenne est omise.
 */
export function studentPeriodTrend(
  periods: Array<{ id: string; label: string }>,
  averagesByPeriod: Record<string, Array<{ studentId: string; average: number }> | undefined>,
  studentId: string,
): PeriodTrendPoint[] {
  return periods.flatMap((period) => {
    const averages = averagesByPeriod[period.id] ?? []
    const student = averages.find((item) => item.studentId === studentId)?.average ?? null
    const classMean = averages.length > 0 ? averages.reduce((total, item) => total + item.average, 0) / averages.length : null
    return student === null && classMean === null ? [] : [{ periodId: period.id, label: shortPeriodLabel(period.label), student, classMean }]
  })
}

/** Écart entre les deux dernières périodes où l'élève a une moyenne ; null s'il n'y en a qu'une. */
export function trendDelta(points: PeriodTrendPoint[]): number | null {
  const scored = points.filter((point): point is PeriodTrendPoint & { student: number } => point.student !== null)
  const last = scored[scored.length - 1]
  const previous = scored[scored.length - 2]
  return last && previous ? last.student - previous.student : null
}
