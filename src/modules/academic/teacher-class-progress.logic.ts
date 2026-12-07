import type { GradeEntry, SubjectPreparation, TeacherAcademicContext } from "./academic.api"
import { gradeEntryState } from "./grade-entry.logic"
import { currentAcademicPeriodId } from "@/shared/lib/academic-context"

/**
 * Où en est une classe pour le professeur, sur une période : lecture synthétique partagée
 * entre « Aujourd'hui » et l'accueil de « Notes » (une seule règle, un seul vocabulaire).
 *
 *  - validated   : toutes ses matières sont validées, les moyennes sont consultables
 *  - closed      : période clôturée pour la classe, consultation seule
 *  - to-schedule : aucune évaluation à noter n'est encore programmée
 *  - in-progress : des notes manquent sur un devoir qui a eu lieu
 *  - upcoming    : les seules notes manquantes sont celles d'un devoir à venir
 *  - to-reschedule : un devoir n'a pas eu lieu et doit être reprogrammé
 *  - to-validate : toutes les notes sont saisies, il reste à valider les moyennes
 */
export type ClassProgressState = "validated" | "closed" | "to-schedule" | "in-progress" | "upcoming" | "to-reschedule" | "to-validate"

export type ClassProgress = {
  state: ClassProgressState
  entered: number
  expected: number
  missing: number
  /** Part des notes saisies, entier de 0 à 100. */
  percent: number
  subjectNames: string[]
}

const isValidated = (subject: SubjectPreparation) => subject.status === "completed" && subject.calculationStarted

/** Notes à saisir maintenant : celles d'un devoir à venir ou non tenu n'en font pas partie. */
export const dueMissingOf = (subject: Pick<SubjectPreparation, "missingGrades" | "dueMissingGrades">): number =>
  subject.dueMissingGrades ?? subject.missingGrades

const notYetDue = (subject: SubjectPreparation) => (subject.upcomingGrades ?? 0) + (subject.notHeldGrades ?? 0)

/** Ce que dit une matière à laquelle il manque des notes, selon que le devoir a eu lieu ou non. */
export function describeMissingGrades(subject: SubjectPreparation): { kind: "due" | "not-held" | "upcoming"; sentence: string } {
  const due = dueMissingOf(subject)
  if (due > 0) {
    const plural = due > 1 ? "s" : ""
    return { kind: "due", sentence: `Terminez la saisie des notes : ${due} note${plural} manquante${plural}.` }
  }
  return (subject.notHeldGrades ?? 0) > 0
    ? { kind: "not-held", sentence: "Un devoir n’a pas eu lieu (présence non confirmée) : reprogrammez-le depuis Évaluations." }
    : { kind: "upcoming", sentence: "Un devoir n’a pas encore eu lieu : le calcul sera possible une fois ses notes saisies." }
}

export function summarizeClassProgress(preparation: SubjectPreparation[], periodClosed: boolean): ClassProgress {
  const sum = (pick: (subject: SubjectPreparation) => number) => preparation.reduce((total, subject) => total + pick(subject), 0)
  const entered = sum((subject) => subject.enteredGrades)
  const expected = sum((subject) => subject.expectedGrades - notYetDue(subject))
  const base = {
    entered,
    expected,
    missing: sum(dueMissingOf),
    percent: expected > 0 ? Math.round((entered / expected) * 100) : 0,
    subjectNames: preparation.map((subject) => subject.subjectName),
  }
  const pending = preparation.filter((subject) => !isValidated(subject))
  if (preparation.length > 0 && pending.length === 0) return { ...base, state: "validated" }
  if (periodClosed) return { ...base, state: "closed" }
  if (pending.length === 0 || pending.every((subject) => subject.evaluationCount === 0)) return { ...base, state: "to-schedule" }
  if (pending.some((subject) => dueMissingOf(subject) > 0)) return { ...base, state: "in-progress" }
  if (pending.some((subject) => (subject.notHeldGrades ?? 0) > 0)) return { ...base, state: "to-reschedule" }
  if (pending.some((subject) => (subject.upcomingGrades ?? 0) > 0)) return { ...base, state: "upcoming" }
  if (pending.some((subject) => subject.evaluationCount === 0)) return { ...base, state: "in-progress" }
  return { ...base, state: "to-validate" }
}

/** Libellé d'étape suivante affiché sous la barre de progression d'une classe. */
export function classNextStepLabel(progress: ClassProgress): string {
  switch (progress.state) {
    case "validated": return "Moyennes validées, consultables"
    case "closed": return "Période clôturée, consultation seule"
    case "to-validate": return "Prochaine étape : valider les moyennes"
    case "in-progress": return "Prochaine étape : saisir les notes"
    case "upcoming": return "Rien à saisir avant le devoir"
    case "to-reschedule": return "Prochaine étape : reprogrammer le devoir"
    case "to-schedule": return "Prochaine étape : programmer une évaluation"
  }
}

/** Version courte de l'étape, pour la ligne « Notes 22/24 · … » d'une classe. */
export const classStateSummary: Record<ClassProgressState, string> = {
  validated: "moyennes validées",
  closed: "consultation seule",
  "to-schedule": "aucune évaluation",
  "in-progress": "saisie en cours",
  upcoming: "devoir à venir",
  "to-reschedule": "devoir à reprogrammer",
  "to-validate": "moyennes à valider",
}

export const classStateLabel: Record<ClassProgressState, string> = {
  validated: "Validée",
  closed: "Clôturée",
  "to-schedule": "Sans évaluation",
  "in-progress": "En cours",
  upcoming: "À venir",
  "to-reschedule": "À reprogrammer",
  "to-validate": "À valider",
}

type ContextPeriod = TeacherAcademicContext["gradingPeriods"][number]

/** Période de saisie à ouvrir par défaut : la plus récente déjà commencée parmi celles ouvertes aux notes. */
export function defaultEntryPeriodId(periods: ContextPeriod[], today: string): string {
  const open = periods.filter((period) => period.notesEntryOpen)
  return currentAcademicPeriodId(open, today) || open[0]?.id || ""
}

/** Initiales d'une classe pour son pastille (« 3ème A » devient « 3A »). */
export function classBadge(name: string): string {
  const parts = name.trim().split(/\s+/)
  const first = parts[0]?.match(/^\d+/)?.[0] ?? parts[0]?.[0] ?? ""
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : ""
  return `${first}${last}`.toUpperCase()
}

export type PriorityAction<Row extends { progress: ClassProgress | null }> = {
  row: Row
  /** Onglet de Notes où le professeur poursuit son travail. */
  tab: "evaluations" | "moyennes"
  label: string
}

/**
 * La classe à traiter en premier : les moyennes prêtes à valider, sinon la saisie la plus en retard. Seules les notes
 * dues (`dueMissing`, devoirs dont la date est passée) en font une priorité : un devoir à venir n'est rien à saisir.
 */
export function pickPriorityAction<Row extends { className: string; progress: ClassProgress | null; dueMissing: number }>(rows: Row[]): PriorityAction<Row> | null {
  const withProgress = rows.filter((row) => row.progress !== null)
  const toValidate = withProgress.find((row) => row.progress!.state === "to-validate")
  if (toValidate) return { row: toValidate, tab: "moyennes", label: "moyennes à valider" }
  const lagging = withProgress.filter((row) => row.progress!.state === "in-progress" && row.dueMissing > 0).sort((left, right) => right.dueMissing - left.dueMissing)[0]
  if (lagging) return { row: lagging, tab: "evaluations", label: `${lagging.dueMissing} ${lagging.dueMissing > 1 ? "notes manquantes" : "note manquante"}` }
  return null
}

const DAY_MS = 86_400_000
const daysBetween = (from: string, to: string): number =>
  Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / DAY_MS)

export type OldestPending = { id: string; label: string; daysSince: number }

type ProgressEvaluation = {
  type: "scheduled" | "spontaneous"
  subjectId: string | null
  evaluationDate: string | null
  grades: unknown[]
  statuses?: unknown[]
  gradeEntry?: GradeEntry
  missingGrades?: number
}

type ProgressPreparation = Array<{ subjectId: string; evaluationCount: number; expectedGrades: number }>

/**
 * Notes manquantes d'un devoir qui a eu lieu ; 0 sinon. Sans le compte du serveur (réponse en cache), l'effectif
 * attendu est celui de la matière (notes attendues / devoirs). Les absents et dispensés comptent comme saisis.
 */
function dueMissingOfEvaluation(evaluation: ProgressEvaluation, preparation: ProgressPreparation, today: string): number {
  if (evaluation.type !== "scheduled" || evaluation.evaluationDate === null || gradeEntryState(evaluation, today) !== "open") return 0
  if (evaluation.missingGrades !== undefined) return evaluation.missingGrades
  const subject = preparation.find((item) => item.subjectId === evaluation.subjectId)
  if (!subject || subject.evaluationCount === 0) return 0
  const students = Math.round(subject.expectedGrades / subject.evaluationCount)
  return Math.max(0, students - evaluation.grades.length - (evaluation.statuses?.length ?? 0))
}

/** Le devoir passé qui attend ses notes depuis le plus longtemps. */
export function oldestPendingEvaluation(
  evaluations: Array<ProgressEvaluation & { id: string; label: string }>,
  preparation: ProgressPreparation,
  today: string,
): OldestPending | null {
  const pending = evaluations
    .filter((evaluation) => dueMissingOfEvaluation(evaluation, preparation, today) > 0)
    .sort((left, right) => left.evaluationDate!.localeCompare(right.evaluationDate!))[0]
  return pending ? { id: pending.id, label: pending.label, daysSince: Math.max(0, daysBetween(pending.evaluationDate!, today)) } : null
}

/**
 * Notes réellement dues : celles des devoirs programmés qui ont eu lieu. Le total serveur (`missingGrades` par
 * matière) compte aussi les devoirs à venir ; affiché comme « notes manquantes », il n'y avait rien à saisir.
 */
export function countDueMissingGrades(evaluations: ProgressEvaluation[], preparation: ProgressPreparation, today: string): number {
  return evaluations.reduce((total, evaluation) => total + dueMissingOfEvaluation(evaluation, preparation, today), 0)
}

/** Jours restants avant la fin de la période (0 le dernier jour) ; null si la période est passée ou inconnue. */
export function daysUntilPeriodEnd(endDate: string | null | undefined, today: string): number | null {
  if (!endDate) return null
  const days = daysBetween(today, endDate)
  return days < 0 ? null : days
}

const dayWord = (days: number) => `${days} j`

/**
 * Les éléments qui expliquent pourquoi cette classe passe en premier : devoir en retard, échéance de la période,
 * autres classes qui attendent aussi. `urgent` dès qu'une fin de période est à une semaine ou moins.
 */
export function describePriorityContext(
  row: { oldestPending?: OldestPending | null; periodEndDate?: string | null },
  otherCount: number,
  today: string,
): { details: string[]; urgent: boolean } {
  const details: string[] = []
  if (row.oldestPending) {
    details.push(row.oldestPending.daysSince === 0
      ? `« ${row.oldestPending.label} » à noter aujourd’hui`
      : `« ${row.oldestPending.label} » non noté depuis ${dayWord(row.oldestPending.daysSince)}`)
  }
  const left = daysUntilPeriodEnd(row.periodEndDate, today)
  if (left !== null && left <= 21) details.push(left === 0 ? "dernier jour de la période" : `fin de période dans ${dayWord(left)}`)
  if (otherCount > 0) details.push(`${otherCount} autre${otherCount > 1 ? "s" : ""} classe${otherCount > 1 ? "s" : ""} à traiter`)
  return { details, urgent: left !== null && left <= 7 }
}

/** Nombre de classes (autres que la prioritaire) qui ont encore du travail : saisie en cours ou moyennes à valider. */
export const countOtherPendingClasses = (rows: Array<{ progress: ClassProgress | null }>, priorityIndex: number): number =>
  rows.filter((row, index) => index !== priorityIndex && (row.progress?.state === "in-progress" || row.progress?.state === "to-validate")).length
