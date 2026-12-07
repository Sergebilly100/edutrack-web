import { describePointsAdjustment } from "@/shared/lib/grade-points"
import type { EvaluationWithGrades, GradeAdjustment } from "./academic.api"

/**
 * Note spontanée (décision de Serge, nov. 2026) : à chaque note, le professeur choisit
 * - `grade` : une note sur 20 qui compte comme un devoir, avec son coefficient ;
 * - `bonus` : des points ajoutés à la note d'un devoir ou retirés (devoir passé, ou prochain devoir).
 */
export type SpontaneousMode = "grade" | "bonus"
export type BonusTarget = "next" | "previous"
/** `later` : ni devoir passé ni devoir programmé, les points seront rattachés par le professeur. */
export type BonusChoice = BonusTarget | "later"
export type AdjustmentStatus = "applied" | "pending" | "average"

export const SPONTANEOUS_MAX = 20

/** Justificatifs proposés en un geste ; le professeur peut toujours écrire le sien. */
export const REASON_SUGGESTIONS: Record<SpontaneousMode, string[]> = {
  grade: ["Interrogation orale", "Exercice au tableau", "Exposé", "Participation"],
  bonus: ["Participation", "Bonne réponse", "Travail non fait", "Perturbation"],
}

export const QUICK_POINTS = [-2, -1, 1, 2] as const

export const adjustmentStatus = (adjustment: Pick<GradeAdjustment, "appliesTo" | "evaluationId">): AdjustmentStatus =>
  adjustment.appliesTo === "average" ? "average" : adjustment.evaluationId ? "applied" : "pending"

/** Saisie décimale française (« 1,5 », « +2 », « −1 ») ; `null` si vide ou invalide. */
export function parseDecimal(value: string): number | null {
  const normalized = value.trim().replace(",", ".").replace("−", "-")
  if (normalized === "" || normalized === "-" || normalized === "+") return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

/** Points d'un bonus / malus : différents de zéro, entre −20 et +20. */
export function parsePoints(value: string): number | null {
  const parsed = parseDecimal(value)
  return parsed !== null && parsed !== 0 && Math.abs(parsed) <= SPONTANEOUS_MAX ? parsed : null
}

/** Note sur 20 : entre 0 et 20. */
export function parseScore(value: string): number | null {
  const parsed = parseDecimal(value)
  return parsed !== null && parsed >= 0 && parsed <= SPONTANEOUS_MAX ? parsed : null
}

/** Coefficient d'une note sur 20 : strictement positif, 20 au plus (même borne que l'API). */
export function parseCoefficient(value: string): number | null {
  const parsed = parseDecimal(value)
  return parsed !== null && parsed > 0 && parsed <= SPONTANEOUS_MAX ? parsed : null
}

const subjectDevoirs = (evaluations: EvaluationWithGrades[], subjectId: string) =>
  evaluations.filter((evaluation) => evaluation.type === "scheduled" && evaluation.subjectId === subjectId)

/**
 * « Prochain devoir » : même règle que l'API, le premier devoir du professeur daté du jour
 * du cours ou après. `null` : le bonus attendra le prochain devoir programmé.
 */
export function upcomingEvaluation(evaluations: EvaluationWithGrades[], subjectId: string, fromDate: string): EvaluationWithGrades | null {
  return subjectDevoirs(evaluations, subjectId)
    .filter((evaluation) => evaluation.evaluationDate !== null && evaluation.evaluationDate >= fromDate)
    .sort((a, b) => a.evaluationDate!.localeCompare(b.evaluationDate!))[0] ?? null
}

/** Devoirs déjà passés à la date du cours (un ancien devoir sans date compte comme passé), du plus récent au plus ancien. */
export function pastEvaluations(evaluations: EvaluationWithGrades[], subjectId: string, untilDate: string): EvaluationWithGrades[] {
  return subjectDevoirs(evaluations, subjectId)
    .filter((evaluation) => evaluation.evaluationDate === null || evaluation.evaluationDate <= untilDate)
    .sort((a, b) => (b.evaluationDate ?? "").localeCompare(a.evaluationDate ?? ""))
}

/** Bonus / malus déjà rattachés au devoir pour cet élève. */
export function studentPointsOn(adjustments: GradeAdjustment[], evaluationId: string, studentId: string): number[] {
  return adjustments
    .filter((adjustment) => adjustment.evaluationId === evaluationId && adjustment.studentId === studentId)
    .map((adjustment) => adjustment.points)
}

/**
 * Où vont les points selon les devoirs disponibles : sans aucun devoir, à rattacher plus tard ;
 * sinon le choix du professeur s'il est possible, à défaut le prochain devoir.
 */
export function resolveBonusChoice(picked: BonusTarget | null, hasUpcoming: boolean, pastCount: number): BonusChoice {
  if (!hasUpcoming && pastCount === 0) return "later"
  if (picked === "previous" && pastCount > 0) return "previous"
  return hasUpcoming ? "next" : "previous"
}

/** Ce qui empêche d'enregistrer, écrit au-dessus du bouton grisé ; `null` quand tout est prêt. */
export function blockingReason({ invalid, needsDevoir, missing }: {
  invalid: "la note" | "les points" | null
  needsDevoir: boolean
  missing: string[]
}): string | null {
  if (invalid) return `Corrigez ${invalid} pour continuer.`
  if (needsDevoir) return "Choisissez le devoir concerné."
  if (missing.length === 0) return null
  return missing.length === 1
    ? `1 champ obligatoire restant : ${missing[0]}.`
    : `${missing.length} champs obligatoires restants : ${missing.join(" et ")}.`
}

/** Quantité sans le signe, pour les boutons : « 1 pt », « 3 pts ». */
export const pointsAmount = (points: number): string => describePointsAdjustment(points).text.slice(1)

/** Jour et mois d'une date civile : « 07/12 ». */
export const formatDay = (value: string | null): string =>
  value ? new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" }).format(new Date(`${value}T00:00:00`)) : ""

const modeKey = (classId: string, subjectId: string) => `ivoiredu:spontaneous-mode:${classId}:${subjectId}`

/** Dernier choix du professeur pour cette classe et cette matière (simple confort, jamais bloquant). */
export function loadPreferredMode(classId: string, subjectId: string): SpontaneousMode {
  try {
    return window.localStorage.getItem(modeKey(classId, subjectId)) === "grade" ? "grade" : "bonus"
  } catch {
    return "bonus"
  }
}

export function savePreferredMode(classId: string, subjectId: string, mode: SpontaneousMode): void {
  try {
    window.localStorage.setItem(modeKey(classId, subjectId), mode)
  } catch {
    // Stockage indisponible (navigation privée) : le choix n'est simplement pas retenu.
  }
}
