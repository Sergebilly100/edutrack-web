import { daysUntil } from "@/shared/lib/academic-calendar"
import type { GradeEntry } from "./academic.api"
import { gradeEntryState } from "./grade-entry.logic"

/**
 * Où en est une évaluation pour le professeur :
 *  - to-enter : le devoir a eu lieu et des notes manquent
 *  - upcoming : programmée, n'a pas encore eu lieu
 *  - not-held : l'heure est passée sans présence confirmée, à reprogrammer
 *  - done     : toutes les notes sont saisies, la matière reste ouverte
 *  - closed   : matière validée ou période clôturée, consultation seule
 */
export type EvaluationBucket = "to-enter" | "upcoming" | "not-held" | "done" | "closed"

type EvaluationLike = {
  id: string
  evaluationDate: string | null
  grades: Array<{ studentId: string; score: number; maxScore: number }>
  statuses?: Array<{ studentId: string }>
  gradeEntry?: GradeEntry
}

export function classifyEvaluation(
  evaluation: EvaluationLike,
  options: { studentIds: string[]; closed: boolean; today: string },
): EvaluationBucket {
  if (options.closed) return "closed"
  const entry = gradeEntryState(evaluation, options.today)
  if (entry !== "open") return entry === "not_held" ? "not-held" : "upcoming"
  const graded = new Set([...evaluation.grades, ...(evaluation.statuses ?? [])].map((item) => item.studentId))
  const complete = options.studentIds.length > 0 && options.studentIds.every((id) => graded.has(id))
  return complete ? "done" : "to-enter"
}

const byDate = (direction: 1 | -1) => <T extends EvaluationLike>(left: T, right: T) =>
  direction * (left.evaluationDate ?? "").localeCompare(right.evaluationDate ?? "")

export type EvaluationGroups<T extends EvaluationLike> = {
  /** « À traiter » : d'abord les saisies à faire, puis les devoirs à reprogrammer et à venir. */
  pending: Array<{ evaluation: T; bucket: "to-enter" | "not-held" | "upcoming" }>
  /** « Terminées » : les plus récentes en premier. */
  finished: Array<{ evaluation: T; bucket: "done" | "closed" }>
  counts: { toEnter: number; upcoming: number; finished: number }
}

export function groupEvaluations<T extends EvaluationLike>(
  evaluations: T[],
  options: { studentIds: string[]; isClosed: (evaluation: T) => boolean; today: string },
): EvaluationGroups<T> {
  const tagged = evaluations.map((evaluation) => ({
    evaluation,
    bucket: classifyEvaluation(evaluation, { studentIds: options.studentIds, closed: options.isClosed(evaluation), today: options.today }),
  }))
  const pick = <B extends EvaluationBucket>(bucket: B, direction: 1 | -1) =>
    tagged.filter((item): item is { evaluation: T; bucket: B } => item.bucket === bucket)
      .sort((left, right) => byDate(direction)(left.evaluation, right.evaluation))
  const toEnter = pick("to-enter", 1)
  const notHeld = pick("not-held", 1)
  const upcoming = pick("upcoming", 1)
  const finished = [...pick("done", -1), ...pick("closed", -1)]
    .sort((left, right) => byDate(-1)(left.evaluation, right.evaluation))
  return {
    pending: [...toEnter, ...notHeld, ...upcoming],
    finished,
    // « À venir » : les devoirs qui n'ont pas eu lieu, y compris ceux à reprogrammer.
    counts: { toEnter: toEnter.length, upcoming: upcoming.length + notHeld.length, finished: finished.length },
  }
}

/** Moyenne de classe d'une évaluation, ramenée sur 20 ; `null` sans aucune note. */
export function evaluationClassAverage(evaluation: Pick<EvaluationLike, "grades">): number | null {
  const scores = evaluation.grades.filter((grade) => grade.maxScore > 0).map((grade) => (grade.score / grade.maxScore) * 20)
  if (scores.length === 0) return null
  return scores.reduce((total, score) => total + score, 0) / scores.length
}

/** « aujourd'hui », « demain », « dans 7 jours » ; `null` si la date est passée ou invalide. */
export function formatDaysUntil(date: string | null, today: string): string | null {
  if (!date) return null
  const days = daysUntil(date, today)
  if (days === null || days < 0) return null
  if (days === 0) return "aujourd’hui"
  if (days === 1) return "demain"
  return `dans ${days} jours`
}
