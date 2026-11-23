import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { teacherClaimStatusLabel } from "./report-card-claims"
import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, ChevronLeft, Loader2, Lock } from "lucide-react"
import { useState } from "react"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"
import { EmptyState } from "@/shared/components/EmptyState"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { declareTeacherSubjectWithoutEvaluation, fetchEvaluationsScope, markSubjectCompleted, type SubjectPreparation } from "./academic.api"
import { invalidateAcademicReportScope } from "./academic-report-cache"
import { ClassesHome } from "./components/NotesChrome"
import { useNotesSelection } from "./useNotesSelection"
import { useTeacherClassProgress } from "./useTeacherClassProgress"
import { isClassClosedInPeriod, isClassUnderCorrection } from "./period-state"

const reasonText: Record<SubjectPreparation["reasons"][number], string> = {
  PERIOD_CLOSED: "Classe ou période clôturée",
  SCHOOL_YEAR_CLOSED: "Année scolaire clôturée",
  CLASS_INACTIVE: "Classe inactive",
  NO_EVALUATIONS: "Programmez au moins une évaluation",
  GRADES_INCOMPLETE: "Terminez la saisie des notes",
  ADJUSTMENTS_PENDING: "Rattachez ou annulez les bonus / malus en attente",
  SUBJECT_COMPLETED: "Moyennes validées définitivement",
}

export default function TeacherAveragesPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const selection = useNotesSelection()
  const { contextQuery, classes: teacherClasses, classId, periodId, selectedClass, periodId: gradingPeriodId, activePeriod } = selection
    const isPeriodClosedFromContext = isClassClosedInPeriod(activePeriod, classId)
      const scopeQuery = useQuery({
    queryKey: ["evaluations-scope", classId, periodId],
    queryFn: () => fetchEvaluationsScope(classId, periodId),
    enabled: Boolean(classId && periodId),
  })
    const isPeriodReadOnly = isPeriodClosedFromContext || Boolean(scopeQuery.data?.periodState?.isClosed)

  const showClassesHome = !classId && teacherClasses.length > 1
  const classProgress = useTeacherClassProgress(contextQuery.data, { periodId, enabled: showClassesHome })

  const detailUrl = (subjectId: string) => `/academic/calculation?classId=${encodeURIComponent(classId)}&gradingPeriodId=${encodeURIComponent(periodId)}&subjectId=${encodeURIComponent(subjectId)}`
  const notesUrl = `/academic/notes?tab=evaluations&classId=${encodeURIComponent(classId)}&gradingPeriodId=${encodeURIComponent(periodId)}`
  const startMutation = useMutation({
    mutationFn: (subjectId: string) => markSubjectCompleted({ classId, subjectId, gradingPeriodId: periodId, status: "in_progress" }),
    onSuccess: async (_result, subjectId) => {
      await invalidateAcademicReportScope(queryClient, classId, periodId)
      toast({ title: "Calcul des moyennes démarré" })
      navigate(detailUrl(subjectId))
    },
    onError: (error) => toast({ title: "Calcul impossible", description: error instanceof Error ? error.message : undefined, variant: "destructive" }),
  })
  const [emptySubject, setEmptySubject] = useState<{ id: string; name: string } | null>(null)
  const noEvaluationMutation = useMutation({
    mutationFn: (subjectId: string) => declareTeacherSubjectWithoutEvaluation({ classId, subjectId, gradingPeriodId: periodId }),
    onSuccess: async () => {
      await invalidateAcademicReportScope(queryClient, classId, periodId)
      setEmptySubject(null)
      toast({ title: "Matière déclarée sans évaluation", description: "La direction peut générer les bulletins sans attendre cette matière." })
    },
    onError: (error) => toast({ title: "Déclaration impossible", description: error instanceof Error ? error.message : undefined, variant: "destructive" }),
  })
  const periodState = scopeQuery.data?.periodState
  // Seule une matière encore ouverte, sans aucune évaluation, peut être déclarée « sans évaluation ».
  const canDeclareEmpty = (subject: SubjectPreparation) => subject.reasons.includes("NO_EVALUATIONS")
    && !subject.reasons.some((item) => item === "PERIOD_CLOSED" || item === "SCHOOL_YEAR_CLOSED" || item === "CLASS_INACTIVE" || item === "SUBJECT_COMPLETED")
  const preparation = scopeQuery.data?.preparation ?? []

  if (showClassesHome) {
    return <ClassesHome rows={classProgress.rows} isLoading={classProgress.isLoading}
      onOpen={(row) => navigate(`/academic/notes?tab=moyennes&classId=${encodeURIComponent(row.classId)}${row.periodId ? `&gradingPeriodId=${encodeURIComponent(row.periodId)}` : ""}`)} />
  }

  return <section className="space-y-3" aria-labelledby="averages-heading">
    
    {/* 
    <h1 id="averages-heading" className="sr-only">Moyennes</h1>
    k<div data-tour="averages-filters">
      <ClassChips classes={teacherClasses} classId={classId} onChange={selection.setClassId} /> 
    </div> */}
    {teacherClasses.length > 1 && classId ? (
      <Button type="button" variant="ghost" className="-ml-2 !min-h-8 gap-1 px-2 text-sm font-semibold !m-0" onClick={() => selection.setClassId("")}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />Mes classes
      </Button>
    ) : null}
    {selectedClass && gradingPeriodId ? (
      <div data-tour="notes-context" className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={isPeriodReadOnly ? "neutral" : "info"} icon={isPeriodReadOnly ? Lock : undefined}>
          {selectedClass.name} · {activePeriod?.label}
          {isPeriodReadOnly ? " · lecture seule" : isClassUnderCorrection(activePeriod, classId) ? " · en correction" : " · en cours"}
        </StatusBadge>
      </div>
    ) : null}
    {contextQuery.isLoading || scopeQuery.isLoading ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement des moyennes…</p> : null}
    {contextQuery.isError || scopeQuery.isError ? <Alert variant="destructive"><AlertDescription>Impossible de charger les moyennes. Vérifiez votre accès à cette classe et à cette période.</AlertDescription></Alert> : null}
    {!contextQuery.isLoading && contextQuery.data?.classes.length === 0 ? <EmptyState title="Aucune classe attribuée" description="Demandez à la direction de vérifier vos affectations." /> : null}
    {Boolean(contextQuery.data?.classes.length) && (!classId || !periodId) ? <EmptyState title="Choisissez une classe et une période" description="La préparation des matières apparaîtra ici." /> : null}
    {classId && selection.periods.length === 0 && !contextQuery.isLoading ? <EmptyState title="Aucune période accessible" description="Demandez à la direction de vérifier l’année scolaire de cette classe." /> : null}
    {periodState && (periodState.reason || periodState.isClosed || periodState.reviewOpen) ? <Alert className="border-muted-foreground/20 rounded-card bg-brand-tint p-3 text-muted-foreground"><AlertDescription className="text-xs">{periodState.reason === "SCHOOL_YEAR_CLOSED" ? "Année scolaire clôturée : calculs en lecture seule." : periodState.reason === "CLASS_INACTIVE" ? "Classe inactive : calculs en lecture seule." : periodState.isClosed ? "Classe et période clôturées : calculs en lecture seule." : "Revue en cours : les matières restent révisables jusqu’à leur validation."}</AlertDescription></Alert> : null}
    {scopeQuery.data && preparation.length === 0 ? <EmptyState title="Aucune matière attribuée" description="Demandez à la direction de vérifier vos matières ou choisissez une autre classe." /> : null}
    {preparation.map((subject, index) => {
      const completed = subject.status === "completed" && subject.calculationStarted
      const reason = subject.reasons[0]
      const canOpen = subject.calculationStarted
      return <article key={subject.subjectId} data-tour={index === 0 ? "averages-subject" : undefined} className="space-y-2 rounded-card bg-card p-4 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-section font-extrabold">{subject.subjectName}</h2>
        {completed && subject.noEvaluation ? <StatusBadge tone="neutral">Sans évaluation</StatusBadge>
          : completed ? <StatusBadge tone="success">Validée</StatusBadge>
          : subject.calculationStarted ? <StatusBadge tone="info">En calcul</StatusBadge>
            : subject.evaluationCount === 0 ? <StatusBadge tone="warning">Sans évaluation</StatusBadge>
              : subject.missingGrades > 0 ? <StatusBadge tone="warning">Saisie incomplète</StatusBadge>
                : (subject.pendingAdjustments ?? 0) > 0 ? <StatusBadge tone="warning">Bonus en attente</StatusBadge>
                  : <StatusBadge tone="info">Prête à calculer</StatusBadge>}
        </div>
        <p className="text-xs text-muted-foreground">{subject.evaluationCount} évaluation{subject.evaluationCount > 1 ? "s" : ""} · {subject.enteredGrades}/{subject.expectedGrades} notes saisies </p>
        {completed && subject.noEvaluation ? <p className="text-sm text-muted-foreground">Aucune évaluation sur cette période : la matière n'a pas de moyenne et n'apparaît pas sur les bulletins.</p> : null}
        {subject.calculationStarted && !subject.noEvaluation ? <p className="text-sm">Moyennes disponibles dans le détail du calcul.</p> : null}
        {subject.correctionStatus ? <p className="text-sm">Réclamation : {teacherClaimStatusLabel(subject.correctionStatus)}</p> : null}
        {reason && !completed ? <p className="text-xs text-muted-foreground">{reasonText[reason]}{reason === "GRADES_INCOMPLETE" ? ` : ${subject.missingGrades} note${subject.missingGrades > 1 ? "s" : ""} manquante${subject.missingGrades > 1 ? "s" : ""}.`
          : reason === "ADJUSTMENTS_PENDING" ? ` (${subject.pendingAdjustments ?? 0}).` : "."}</p> : null}
        <div className="flex flex-wrap gap-2">
          {subject.canStartCalculation ? <Button className="min-h-10 w-full text-sm sm:w-auto" disabled={startMutation.isPending} onClick={() => startMutation.mutate(subject.subjectId)}>{startMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Démarrer le calcul <ArrowRight className="ml-2 h-4 w-4" /></Button> : null}
          {canDeclareEmpty(subject) ? <Button type="button" variant="outline" className="min-h-10 w-full text-sm sm:w-auto" onClick={() => setEmptySubject({ id: subject.subjectId, name: subject.subjectName })}>Déclarer sans évaluation</Button> : null}
          {canOpen && !subject.noEvaluation ? <Button asChild variant="outline" className="min-h-10 w-full text-sm sm:w-auto"><Link to={detailUrl(subject.subjectId)}>{completed ? "Consulter" : subject.canRecalculate ? "Reprendre le calcul" : "Consulter le calcul"}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button> : null}
          {!completed && subject.reasons.some((item) => item === "NO_EVALUATIONS" || item === "GRADES_INCOMPLETE" || item === "ADJUSTMENTS_PENDING") ? <Button asChild variant="outline" className="min-h-10 w-full text-sm sm:w-auto"><Link to={notesUrl}>Saisir les notes</Link></Button> : null}
        </div>
      </article>
    })}
    <AlertDialog open={Boolean(emptySubject)} onOpenChange={(open) => { if (!open) setEmptySubject(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Déclarer {emptySubject?.name} sans évaluation ?</AlertDialogTitle>
          <AlertDialogDescription>
            Vous n'avez aucune évaluation à noter sur cette période. La matière est validée à vide : sans moyenne et absente des bulletins.
            Pour la rouvrir plus tard, la direction devra ouvrir une réclamation.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-12">Annuler</AlertDialogCancel>
          <AlertDialogAction className="min-h-12" disabled={noEvaluationMutation.isPending}
            onClick={(event) => { event.preventDefault(); if (emptySubject) noEvaluationMutation.mutate(emptySubject.id) }}>
            {noEvaluationMutation.isPending ? "Déclaration…" : "Déclarer sans évaluation"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
}
