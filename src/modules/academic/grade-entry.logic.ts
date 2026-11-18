import { businessToday } from "@/shared/lib/academic-calendar"

const addDays = (isoDate: string, days: number): string => {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Même règle que l'API : l'évaluation se corrige jusqu'au lendemain de sa date ; ensuite, suppression seulement. */
export function isEvaluationEditable(evaluationDate: string | null | undefined, today = businessToday()): boolean {
  return !evaluationDate || today <= addDays(evaluationDate, 1)
}

/** Même règle que l'API : les notes se saisissent à partir du jour de l'évaluation. */
export function isGradeEntryOpen(evaluationDate: string | null | undefined, today = businessToday()): boolean {
  return !evaluationDate || evaluationDate <= today
}

/** Note saisie au clavier (virgule acceptée) ; `null` si vide ou hors barème. */
export function parseGrade(value: string, max: number): number | null {
  const trimmed = value.trim()
  if (trimmed === "") return null
  const parsed = Number(trimmed.replace(",", "."))
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= max ? parsed : null
}

/**
 * Compteurs de la saisie, sur les seuls élèves actuellement confirmés de la classe
 * (une note d'un élève parti ne gonfle plus le total : « 32/30 » devient impossible).
 */
export function gradeEntryCounts(
  studentIds: string[],
  savedScores: ReadonlyMap<string, string>,
  drafts: Readonly<Record<string, string>>,
  /** Élèves absents ou dispensés : sans note, mais comptés comme saisis. */
  statusIds: ReadonlySet<string> = new Set(),
) {
  const graded = studentIds.filter((id) => savedScores.has(id) || statusIds.has(id)).length
  const dirty = studentIds.filter((id) => drafts[id] !== undefined && drafts[id] !== (savedScores.get(id) ?? "")).length
  return { total: studentIds.length, graded, missing: studentIds.length - graded, dirty }
}
