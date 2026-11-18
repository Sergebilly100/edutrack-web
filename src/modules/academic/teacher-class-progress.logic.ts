import type { SubjectPreparation, TeacherAcademicContext } from "./academic.api"
import { currentAcademicPeriodId } from "@/shared/lib/academic-context"

/**
 * Où en est une classe pour le professeur, sur une période : lecture synthétique partagée
 * entre « Aujourd'hui » et l'accueil de « Notes » (une seule règle, un seul vocabulaire).
 *
 *  - validated   : toutes ses matières sont validées, les moyennes sont consultables
 *  - closed      : période clôturée pour la classe, consultation seule
 *  - to-schedule : aucune évaluation à noter n'est encore programmée
 *  - in-progress : des notes manquent
 *  - to-validate : toutes les notes sont saisies, il reste à valider les moyennes
 */
export type ClassProgressState = "validated" | "closed" | "to-schedule" | "in-progress" | "to-validate"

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

export function summarizeClassProgress(preparation: SubjectPreparation[], periodClosed: boolean): ClassProgress {
  const entered = preparation.reduce((total, subject) => total + subject.enteredGrades, 0)
  const expected = preparation.reduce((total, subject) => total + subject.expectedGrades, 0)
  const missing = preparation.reduce((total, subject) => total + subject.missingGrades, 0)
  const base = {
    entered,
    expected,
    missing,
    percent: expected > 0 ? Math.round((entered / expected) * 100) : 0,
    subjectNames: preparation.map((subject) => subject.subjectName),
  }
  const pending = preparation.filter((subject) => !isValidated(subject))
  if (preparation.length > 0 && pending.length === 0) return { ...base, state: "validated" }
  if (periodClosed) return { ...base, state: "closed" }
  if (pending.length === 0 || pending.every((subject) => subject.evaluationCount === 0)) return { ...base, state: "to-schedule" }
  if (pending.some((subject) => subject.evaluationCount === 0 || subject.missingGrades > 0)) return { ...base, state: "in-progress" }
  return { ...base, state: "to-validate" }
}

/** Libellé d'étape suivante affiché sous la barre de progression d'une classe. */
export function classNextStepLabel(progress: ClassProgress): string {
  switch (progress.state) {
    case "validated": return "Moyennes validées, consultables"
    case "closed": return "Période clôturée, consultation seule"
    case "to-validate": return "Prochaine étape : valider les moyennes"
    case "in-progress": return "Prochaine étape : saisir les notes"
    case "to-schedule": return "Prochaine étape : programmer une évaluation"
  }
}

/** Version courte de l'étape, pour la ligne « Notes 22/24 · … » d'une classe. */
export const classStateSummary: Record<ClassProgressState, string> = {
  validated: "moyennes validées",
  closed: "consultation seule",
  "to-schedule": "aucune évaluation",
  "in-progress": "saisie en cours",
  "to-validate": "moyennes à valider",
}

export const classStateLabel: Record<ClassProgressState, string> = {
  validated: "Validée",
  closed: "Clôturée",
  "to-schedule": "Sans évaluation",
  "in-progress": "En cours",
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

/** La classe à traiter en premier : les moyennes prêtes à valider, sinon la saisie la plus en retard. */
export function pickPriorityAction<Row extends { className: string; progress: ClassProgress | null }>(rows: Row[]): PriorityAction<Row> | null {
  const withProgress = rows.filter((row) => row.progress !== null)
  const toValidate = withProgress.find((row) => row.progress!.state === "to-validate")
  if (toValidate) return { row: toValidate, tab: "moyennes", label: "moyennes à valider" }
  const lagging = withProgress.filter((row) => row.progress!.state === "in-progress").sort((left, right) => right.progress!.missing - left.progress!.missing)[0]
  if (lagging) return { row: lagging, tab: "evaluations", label: `${lagging.progress!.missing} ${lagging.progress!.missing > 1 ? "notes manquantes" : "note manquante"}` }
  return null
}
