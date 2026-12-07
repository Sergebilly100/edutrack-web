import { AlertCircle, ArrowRight, CheckCircle2, Circle, Loader2, Plus } from "lucide-react"
import { Link } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { StatusBadge } from "@/shared/components/StatusBadge"
import type { SubjectPreparation } from "../academic.api"
import { teacherClaimStatusLabel } from "../report-card-claims"
import { describeMissingGrades } from "../teacher-class-progress.logic"

type Reason = SubjectPreparation["reasons"][number]

const ACTION = "min-h-12 w-full gap-2 rounded-button text-item font-bold shadow-none"
const CLOSED_REASONS: Reason[] = ["PERIOD_CLOSED", "SCHOOL_YEAR_CLOSED", "CLASS_INACTIVE", "SUBJECT_COMPLETED"]

function reasonSentence(reason: Reason, subject: SubjectPreparation, canCreateEvaluation: boolean): string {
  switch (reason) {
    case "PERIOD_CLOSED": return "Classe ou période clôturée."
    case "SCHOOL_YEAR_CLOSED": return "Année scolaire clôturée."
    case "CLASS_INACTIVE": return "Classe inactive."
    case "SUBJECT_COMPLETED": return "Moyennes validées définitivement."
    case "NO_EVALUATIONS": return canCreateEvaluation
      ? "Programmez au moins une évaluation pour pouvoir calculer les moyennes."
      : "Le calcul des moyennes de la dernière période a commencé : plus aucune nouvelle évaluation cette année."
    case "GRADES_INCOMPLETE": return describeMissingGrades(subject).sentence
    case "ADJUSTMENTS_PENDING": return `Rattachez ou annulez les bonus / malus en attente (${subject.pendingAdjustments ?? 0}).`
  }
}

function SubjectBadge({ subject, completed }: { subject: SubjectPreparation; completed: boolean }) {
  if (completed) return subject.noEvaluation ? <StatusBadge tone="neutral">Sans évaluation</StatusBadge> : <StatusBadge tone="success">Validée</StatusBadge>
  if (subject.calculationStarted) return <StatusBadge tone="info">En calcul</StatusBadge>
  if (subject.evaluationCount === 0) return <StatusBadge tone="warning" icon={AlertCircle}>Sans évaluation</StatusBadge>
  if (subject.missingGrades > 0) {
    const { kind } = describeMissingGrades(subject)
    if (kind === "upcoming") return <StatusBadge tone="info">Devoir à venir</StatusBadge>
    return <StatusBadge tone="warning">{kind === "not-held" ? "À reprogrammer" : "Saisie incomplète"}</StatusBadge>
  }
  if ((subject.pendingAdjustments ?? 0) > 0) return <StatusBadge tone="warning">Bonus en attente</StatusBadge>
  return <StatusBadge tone="info">Prête à calculer</StatusBadge>
}

function ProgressLine({ label, value, done }: { label: string; value: string; done: boolean }) {
  const Icon = done ? CheckCircle2 : Circle
  return (
    <li className="flex items-center gap-3 py-3">
      <Icon className={cn("h-5 w-5 shrink-0", done ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
      <span className="min-w-0 flex-1 text-sm">{label}<span className="sr-only">{done ? " (fait)" : " (à faire)"}</span></span>
      <span className="text-sm font-bold tabular-nums">{value}</span>
    </li>
  )
}

/** Où en est une matière, de la première évaluation à la validation des moyennes, et l'action suivante. */
export function SubjectPreparationCard({ subject, context, periodNoun, isTourTarget, canCreateEvaluation, canDeclareEmpty, isStarting, startDisabled, detailUrl, notesUrl, onStart, onDeclareEmpty }: {
  subject: SubjectPreparation
  context: string
  periodNoun: string
  isTourTarget: boolean
  canCreateEvaluation: boolean
  canDeclareEmpty: boolean
  isStarting: boolean
  startDisabled: boolean
  detailUrl: string
  notesUrl: string
  onStart: () => void
  onDeclareEmpty: () => void
}) {
  const completed = subject.status === "completed" && subject.calculationStarted
  const declaredEmpty = completed && subject.noEvaluation
  const reason = completed ? undefined : subject.reasons[0]
  const isClosed = subject.reasons.some((item) => CLOSED_REASONS.includes(item))
  const mustSchedule = !completed && !isClosed && subject.evaluationCount === 0 && subject.reasons.includes("NO_EVALUATIONS") && canCreateEvaluation
  const missingKind = subject.missingGrades > 0 ? describeMissingGrades(subject).kind : null
  const mustEnterGrades = !completed && subject.evaluationCount > 0
    && (missingKind === "due" || subject.reasons.includes("ADJUSTMENTS_PENDING"))
  const mustSeeEvaluations = !completed && !isClosed && !mustEnterGrades && (missingKind === "upcoming" || missingKind === "not-held")
  // Les notes d'un devoir qui n'a pas eu lieu ne sont pas encore attendues.
  const dueExpected = subject.expectedGrades - (subject.upcomingGrades ?? 0) - (subject.notHeldGrades ?? 0)
  const demonstrative = periodNoun === "période" ? "sur cette période" : `ce ${periodNoun}`

  return (
    <article data-tour={isTourTarget ? "averages-subject" : undefined} className="space-y-3 rounded-card bg-card p-4 shadow-soft">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-section font-extrabold">{subject.subjectName}</h2>
          <SubjectBadge subject={subject} completed={completed} />
        </div>
        {context ? <p className="text-xs text-muted-foreground">{context}</p> : null}
      </div>

      {declaredEmpty ? (
        <p className="text-sm text-muted-foreground">Aucune évaluation sur cette période : la matière n'a pas de moyenne et n'apparaît pas sur les bulletins.</p>
      ) : (
        <ul className="divide-y border-t">
          <ProgressLine label="Évaluations" value={String(subject.evaluationCount)} done={subject.evaluationCount > 0} />
          <ProgressLine label="Notes saisies" value={dueExpected === 0 && subject.missingGrades > 0 ? "Pas encore" : `${subject.enteredGrades} / ${dueExpected}`} done={subject.expectedGrades > 0 && subject.missingGrades === 0} />
          <ProgressLine label="Moyennes" value={completed ? "Validées" : subject.calculationStarted ? "En calcul" : "À calculer"} done={completed} />
        </ul>
      )}

      {subject.correctionStatus ? <p className="text-sm">Réclamation : {teacherClaimStatusLabel(subject.correctionStatus)}</p> : null}
      {reason ? (
        <p className={cn(
          "rounded-card border p-3 text-sm",
          CLOSED_REASONS.includes(reason) || (reason === "GRADES_INCOMPLETE" && missingKind === "upcoming")
            ? "border-border bg-muted text-muted-foreground" : "border-warning-border bg-warning-tint text-warning-strong",
        )}>
          {reasonSentence(reason, subject, canCreateEvaluation)}
        </p>
      ) : null}

      <div className="space-y-2">
        {subject.canStartCalculation ? (
          <Button type="button" className={ACTION} disabled={startDisabled} onClick={onStart}>
            {isStarting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}Démarrer le calcul <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
        {mustSchedule ? (
          <Button asChild className={ACTION}><Link to={`${notesUrl}&nouvelle=1`}><Plus className="h-4 w-4" aria-hidden="true" />Programmer une évaluation</Link></Button>
        ) : null}
        {mustEnterGrades ? (
          <Button asChild variant={subject.canStartCalculation ? "outline" : "default"} className={ACTION}><Link to={notesUrl}>Saisir les notes</Link></Button>
        ) : null}
        {mustSeeEvaluations ? (
          <Button asChild variant="outline" className={ACTION}><Link to={notesUrl}>Voir les évaluations</Link></Button>
        ) : null}
        {subject.calculationStarted && !subject.noEvaluation ? (
          <Button asChild variant="outline" className={ACTION}><Link to={detailUrl}>{completed ? "Consulter" : subject.canRecalculate ? "Reprendre le calcul" : "Consulter le calcul"}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link></Button>
        ) : null}
        {canDeclareEmpty ? (
          <>
            <Button type="button" variant="outline" className={ACTION} onClick={onDeclareEmpty}>Déclarer sans évaluation</Button>
            <p className="text-center text-xs text-muted-foreground">À utiliser si aucune évaluation n’a lieu {demonstrative}.</p>
          </>
        ) : null}
      </div>
    </article>
  )
}
