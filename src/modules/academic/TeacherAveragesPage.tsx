import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { teacherClaimStatusLabel } from "./report-card-claims"
import { periodStateLabel } from "./period-state"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { ArrowRight, Loader2 } from "lucide-react"
import { useState } from "react"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { EmptyState } from "@/shared/components/EmptyState"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { declareTeacherSubjectWithoutEvaluation, fetchEvaluationsScope, fetchTeacherAcademicContext, markSubjectCompleted, type SubjectPreparation } from "./academic.api"
import { invalidateAcademicReportScope } from "./academic-report-cache"
import { currentAcademicPeriodId } from "@/shared/lib/academic-context"
import { businessToday } from "@/shared/lib/academic-calendar"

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
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const contextQuery = useQuery({ queryKey: ["academic", "teacher-context"], queryFn: fetchTeacherAcademicContext })
  const teacherClasses = contextQuery.data?.classes ?? []
  // Même présélection que l'onglet Évaluations : classe unique, période de saisie en cours.
  const classId = searchParams.get("classId") || (teacherClasses.length === 1 ? teacherClasses[0]!.id : "")
  const selectedClass = teacherClasses.find((item) => item.id === classId)
  const periods = (contextQuery.data?.gradingPeriods ?? []).filter((period) => !selectedClass || period.schoolYearId === selectedClass.schoolYearId)
  const periodId = searchParams.get("gradingPeriodId")
    || (classId ? currentAcademicPeriodId(periods.filter((period) => period.notesEntryOpen), businessToday()) || periods.find((period) => period.notesEntryOpen)?.id || "" : "")
  const scopeQuery = useQuery({
    queryKey: ["evaluations-scope", classId, periodId],
    queryFn: () => fetchEvaluationsScope(classId, periodId),
    enabled: Boolean(classId && periodId),
  })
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
  const setParam = (key: string, value: string) => setSearchParams((current) => {
    const next = new URLSearchParams(current)
    next.set(key, value)
    if (key === "classId") next.delete("gradingPeriodId")
    return next
  })
  const periodState = scopeQuery.data?.periodState
  // Seule une matière encore ouverte, sans aucune évaluation, peut être déclarée « sans évaluation ».
  const canDeclareEmpty = (subject: SubjectPreparation) => subject.reasons.includes("NO_EVALUATIONS")
    && !subject.reasons.some((item) => item === "PERIOD_CLOSED" || item === "SCHOOL_YEAR_CLOSED" || item === "CLASS_INACTIVE" || item === "SUBJECT_COMPLETED")
  const preparation = scopeQuery.data?.preparation ?? []

  return <section className="space-y-4" aria-labelledby="averages-heading">
    <div><h1 id="averages-heading" className="text-2xl font-semibold">Moyennes</h1><p className="text-sm text-muted-foreground">Suivez les notes, calculez puis validez chaque matière.</p></div>
    <div className="grid gap-3 sm:grid-cols-2" data-tour="averages-filters">
      <div className="space-y-2"><Label htmlFor="average-class">Classe</Label><Select value={classId} onValueChange={(value) => setParam("classId", value)}><SelectTrigger id="average-class" className="min-h-6"><SelectValue placeholder="Choisir une classe" /></SelectTrigger><SelectContent>{teacherClasses.map((item) => <SelectItem key={item.id} value={item.id}>{item.name} · {item.levelName}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="average-period">Période</Label><Select value={periodId} onValueChange={(value) => setParam("gradingPeriodId", value)}><SelectTrigger id="average-period" className="min-h-6"><SelectValue placeholder="Choisir une période" /></SelectTrigger><SelectContent>{periods.map((item) => <SelectItem key={item.id} value={item.id} disabled={!item.notesEntryOpen && !item.conductReviewOpen && !item.isClosed}>{item.label}{periodStateLabel(item, classId)}</SelectItem>)}</SelectContent></Select></div>
    </div>
    {contextQuery.isLoading || scopeQuery.isLoading ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement des moyennes…</p> : null}
    {contextQuery.isError || scopeQuery.isError ? <Alert variant="destructive"><AlertDescription>Impossible de charger les moyennes. Vérifiez votre accès à cette classe et à cette période.</AlertDescription></Alert> : null}
    {!contextQuery.isLoading && contextQuery.data?.classes.length === 0 ? <EmptyState title="Aucune classe attribuée" description="Demandez à la direction de vérifier vos affectations." /> : null}
    {Boolean(contextQuery.data?.classes.length) && (!classId || !periodId) ? <EmptyState title="Choisissez une classe et une période" description="La préparation des matières apparaîtra ici." /> : null}
    {classId && periods.length === 0 && !contextQuery.isLoading ? <EmptyState title="Aucune période accessible" description="Demandez à la direction de vérifier l’année scolaire de cette classe." /> : null}
    {periodState ? <Alert><AlertDescription>{periodState.reason === "SCHOOL_YEAR_CLOSED" ? "Cette année scolaire est clôturée. Les calculs restent consultables." : periodState.reason === "CLASS_INACTIVE" ? "Cette classe est inactive. Les calculs restent consultables." : periodState.isClosed ? "Cette classe et cette période sont clôturées. Les calculs restent consultables." : periodState.reviewOpen ? "Revue en cours (arrêt des notes). Les matières restent révisables jusqu’à leur validation définitive." : "Classe et période ouvertes au calcul des moyennes."}</AlertDescription></Alert> : null}
    {scopeQuery.data && preparation.length === 0 ? <EmptyState title="Aucune matière attribuée" description="Demandez à la direction de vérifier vos matières ou choisissez une autre classe." /> : null}
    {preparation.map((subject, index) => {
      const completed = subject.status === "completed" && subject.calculationStarted
      const reason = subject.reasons[0]
      const canOpen = subject.calculationStarted
      return <article key={subject.subjectId} data-tour={index === 0 ? "averages-subject" : undefined} className="space-y-3 rounded-lg border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-semibold">{subject.subjectName}</h2>
        {completed && subject.noEvaluation ? <StatusBadge tone="neutral">Sans évaluation</StatusBadge>
          : completed ? <StatusBadge tone="success">Validée</StatusBadge>
          : subject.calculationStarted ? <StatusBadge tone="info">En calcul</StatusBadge>
            : subject.evaluationCount === 0 ? <StatusBadge tone="warning">Sans évaluation</StatusBadge>
              : subject.missingGrades > 0 ? <StatusBadge tone="warning">Saisie incomplète</StatusBadge>
                : (subject.pendingAdjustments ?? 0) > 0 ? <StatusBadge tone="warning">Bonus en attente</StatusBadge>
                  : <StatusBadge tone="info">Prête à calculer</StatusBadge>}
        </div>
        <p className="text-sm text-muted-foreground">{subject.evaluationCount} évaluation{subject.evaluationCount > 1 ? "s" : ""} · {subject.enteredGrades}/{subject.expectedGrades} notes saisies </p>
        {completed && subject.noEvaluation ? <p className="text-sm text-muted-foreground">Aucune évaluation sur cette période : la matière n'a pas de moyenne et n'apparaît pas sur les bulletins.</p> : null}
        {subject.calculationStarted && !subject.noEvaluation ? <p className="text-sm">Moyennes disponibles dans le détail du calcul.</p> : null}
        {subject.correctionStatus ? <p className="text-sm">Réclamation : {teacherClaimStatusLabel(subject.correctionStatus)}</p> : null}
        {reason && !completed ? <p className="text-sm text-muted-foreground">{reasonText[reason]}{reason === "GRADES_INCOMPLETE" ? ` : ${subject.missingGrades} note${subject.missingGrades > 1 ? "s" : ""} manquante${subject.missingGrades > 1 ? "s" : ""}.`
          : reason === "ADJUSTMENTS_PENDING" ? ` (${subject.pendingAdjustments ?? 0}).` : "."}</p> : null}
        <div className="flex flex-wrap gap-2">
          {subject.canStartCalculation ? <Button className="min-h-10 w-full sm:w-auto" disabled={startMutation.isPending} onClick={() => startMutation.mutate(subject.subjectId)}>{startMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Démarrer le calcul <ArrowRight className="ml-2 h-4 w-4" /></Button> : null}
          {canDeclareEmpty(subject) ? <Button type="button" variant="outline" className="min-h-10 w-full sm:w-auto" onClick={() => setEmptySubject({ id: subject.subjectId, name: subject.subjectName })}>Déclarer sans évaluation</Button> : null}
          {canOpen && !subject.noEvaluation ? <Button asChild variant="outline" className="min-h-10 w-full sm:w-auto"><Link to={detailUrl(subject.subjectId)}>{completed ? "Consulter" : subject.canRecalculate ? "Reprendre le calcul" : "Consulter le calcul"}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button> : null}
          {!completed && subject.reasons.some((item) => item === "NO_EVALUATIONS" || item === "GRADES_INCOMPLETE" || item === "ADJUSTMENTS_PENDING") ? <Button asChild variant="outline" className="min-h-10 w-full sm:w-auto"><Link to={notesUrl}>Saisir les notes</Link></Button> : null}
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
