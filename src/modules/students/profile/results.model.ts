import type { StudentYearResults } from "@/modules/students/students.api"

type Period = StudentYearResults["periods"][number]
type Evaluation = StudentYearResults["evaluations"][number]

export type PeriodSummary = {
  period: Period
  average: number | null
  rank: number | null
  rankTied: boolean
  evaluationCount: number
  /** Période en cours : la moyenne n'est pas définitive. */
  provisional: boolean
  /** Raison courte affichée quand la moyenne est indisponible. */
  unavailableReason: string | null
}

export type SubjectCell = {
  average: number | null
  evaluations: Evaluation[]
}

export type SubjectRow = {
  subject: string
  cells: Map<string, SubjectCell>
}

/** Matières présentes dans les notes ou les moyennes, triées par ordre alphabétique français. */
export function listSubjects(results: StudentYearResults): string[] {
  return [...new Set([
    ...results.evaluations.flatMap((row) => (row.subjectName ? [row.subjectName] : [])),
    ...results.averages.flatMap((row) => (row.subjectName ? [row.subjectName] : [])),
  ])].sort((left, right) => left.localeCompare(right, "fr", { numeric: true }))
}

/** Une période à venir n'a ni colonne ni synthèse. */
export const visiblePeriods = (results: StudentYearResults, periodId: string | null): Period[] =>
  results.periods.filter((period) => !period.isFuture && (periodId === null || period.id === periodId))

export function summarizePeriods(results: StudentYearResults): PeriodSummary[] {
  return results.periods.filter((period) => !period.isFuture).map((period) => {
    const general = results.averages.find((row) => row.gradingPeriodId === period.id && row.subjectName === null)
    const evaluationCount = results.evaluations.filter((row) => row.gradingPeriodId === period.id).length
    const average = general?.average ?? null
    return {
      period,
      average,
      rank: general?.rank ?? null,
      rankTied: general?.rankTied === true,
      evaluationCount,
      // Provisoire : période en cours dont les matières ne sont pas toutes validées (la date seule ne suffit pas).
      provisional: average !== null && period.isCurrent && period.isValidated !== true,
      unavailableReason: average !== null ? null : evaluationCount === 0 ? "0 note publiée" : "moyenne non calculée",
    }
  })
}

export function buildSubjectRows(results: StudentYearResults, periods: readonly Period[]): SubjectRow[] {
  return listSubjects(results).map((subject) => ({
    subject,
    cells: new Map(periods.map((period) => [period.id, {
      average: results.averages.find((row) => row.gradingPeriodId === period.id && row.subjectName === subject)?.average ?? null,
      evaluations: results.evaluations
        .filter((row) => row.gradingPeriodId === period.id && row.subjectName === subject)
        .sort((left, right) => (left.evaluationDate ?? "").localeCompare(right.evaluationDate ?? "")),
    }])),
  }))
}

/** « Trimestre 1 » → « T1 » ; un libellé sans numéro est conservé. */
export const shortPeriodLabel = (label: string): string => {
  const number = /(\d+)\s*$/.exec(label)?.[1]
  return number && /trimestre/i.test(label) ? `T${number}` : number && /semestre/i.test(label) ? `S${number}` : label
}

export type DetailFilters = { periodId: string | null; subject: string | null; search: string }

/** Liste détaillée : du plus récent au plus ancien, filtrée localement. */
export function filterEvaluations(results: StudentYearResults, filters: DetailFilters): Evaluation[] {
  const needle = filters.search.trim().toLocaleLowerCase("fr")
  return results.evaluations
    .filter((row) =>
      (filters.periodId === null || row.gradingPeriodId === filters.periodId)
      && (filters.subject === null || row.subjectName === filters.subject)
      && (needle === "" || `${row.label} ${row.subjectName ?? ""}`.toLocaleLowerCase("fr").includes(needle)))
    .sort((left, right) => (right.evaluationDate ?? "").localeCompare(left.evaluationDate ?? "") || left.id.localeCompare(right.id))
}
