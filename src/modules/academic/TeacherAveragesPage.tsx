import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, Loader2 } from "lucide-react"
import { useState } from "react"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"
import { EmptyState } from "@/shared/components/EmptyState"
import { declareTeacherSubjectWithoutEvaluation, fetchEvaluationsScope, markSubjectCompleted, type SubjectPreparation } from "./academic.api"
import { invalidateAcademicReportScope } from "./academic-report-cache"
import { ClassesHome } from "./components/NotesChrome"
import { SubjectPreparationCard } from "./components/SubjectPreparationCard"
import { useNotesSelection } from "./useNotesSelection"
import { useTeacherClassProgress } from "./useTeacherClassProgress"
import { periodNoun } from "./period-state"
import { userMessageOf } from "@/shared/api/api-error"

export default function TeacherAveragesPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const selection = useNotesSelection()
  const { contextQuery, classes: teacherClasses, classId, periodId, selectedClass, activePeriod } = selection
  const scopeQuery = useQuery({
    queryKey: ["evaluations-scope", classId, periodId],
    queryFn: () => fetchEvaluationsScope(classId, periodId),
    enabled: Boolean(classId && periodId),
  })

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
    onError: (error) => toast({ title: "Calcul impossible", description: userMessageOf(error), variant: "destructive" }),
  })
  const [emptySubject, setEmptySubject] = useState<{ id: string; name: string } | null>(null)
  const noEvaluationMutation = useMutation({
    mutationFn: (subjectId: string) => declareTeacherSubjectWithoutEvaluation({ classId, subjectId, gradingPeriodId: periodId }),
    onSuccess: async () => {
      await invalidateAcademicReportScope(queryClient, classId, periodId)
      setEmptySubject(null)
      toast({ title: "Matière déclarée sans évaluation", description: "La direction peut générer les bulletins sans attendre cette matière." })
    },
    onError: (error) => toast({ title: "Déclaration impossible", description: userMessageOf(error), variant: "destructive" }),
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

  return <section className="space-y-3" aria-label="Moyennes">
    {contextQuery.isLoading || scopeQuery.isLoading ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement des moyennes…</p> : null}
    {contextQuery.isError || scopeQuery.isError ? <Alert variant="destructive"><AlertDescription>Impossible de charger les moyennes. Vérifiez votre accès à cette classe et à cette période.</AlertDescription></Alert> : null}
    {!contextQuery.isLoading && contextQuery.data?.classes.length === 0 ? <EmptyState headingLevel={2} title="Aucune classe attribuée" description="Demandez à la direction de vérifier vos affectations." /> : null}
    {Boolean(contextQuery.data?.classes.length) && (!classId || !periodId) ? <EmptyState headingLevel={2} title="Choisissez une classe et une période" description="La préparation des matières apparaîtra ici." /> : null}
    {classId && selection.periods.length === 0 && !contextQuery.isLoading ? <EmptyState headingLevel={2} title="Aucune période accessible" description="Demandez à la direction de vérifier l’année scolaire de cette classe." /> : null}
    {periodState && (periodState.reason || periodState.isClosed || periodState.reviewOpen) ? <Alert className="border-muted-foreground/20 rounded-card bg-brand-tint p-3 text-muted-foreground"><AlertDescription className="text-xs">{periodState.reason === "SCHOOL_YEAR_CLOSED" ? "Année scolaire clôturée : calculs en lecture seule." : periodState.reason === "CLASS_INACTIVE" ? "Classe inactive : calculs en lecture seule." : periodState.isClosed ? "Classe et période clôturées : calculs en lecture seule." : "Revue en cours : les matières restent révisables jusqu’à leur validation."}</AlertDescription></Alert> : null}
    {scopeQuery.data && preparation.length === 0 ? <EmptyState headingLevel={2} title="Aucune matière attribuée" description="Demandez à la direction de vérifier vos matières ou choisissez une autre classe." /> : null}
    {preparation.map((subject, index) => <SubjectPreparationCard
      key={subject.subjectId}
      subject={subject}
      context={[selectedClass?.name, activePeriod?.label].filter(Boolean).join(" · ")}
      periodNoun={periodNoun(activePeriod?.label)}
      isTourTarget={index === 0}
      canCreateEvaluation={selectedClass?.newEvaluationsOpen !== false}
      canDeclareEmpty={canDeclareEmpty(subject)}
      isStarting={startMutation.isPending && startMutation.variables === subject.subjectId}
      startDisabled={startMutation.isPending}
      detailUrl={detailUrl(subject.subjectId)}
      notesUrl={notesUrl}
      onStart={() => startMutation.mutate(subject.subjectId)}
      onDeclareEmpty={() => setEmptySubject({ id: subject.subjectId, name: subject.subjectName })}
    />)}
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
