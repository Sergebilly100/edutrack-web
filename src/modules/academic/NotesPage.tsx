import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowRight, CalendarClock, CalendarPlus, Loader2, Lock, Plus } from "lucide-react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { isCivilDate } from "@/shared/lib/date-validation"
import { businessToday } from "@/shared/lib/academic-calendar"
import { classRosterQueryKey, listClassRoster } from "./class-roster"
import { EmptyState } from "@/shared/components/EmptyState"
import { StatusBadge } from "@/shared/components/StatusBadge"
import {
  createEvaluation,
  dayLabel,
  fetchEntryPeriod,
  fetchEvaluationsScope,
  type EvaluationWithGrades,
} from "./academic.api"
import { invalidateAcademicReportScope } from "./academic-report-cache"
import { EvaluationGradesDialog, evaluationContextLabel } from "./components/EvaluationGradesDialog"
import { ClassesHome } from "./components/NotesChrome"
import { PeriodStartState } from "./components/PeriodStartState"
import { SpontaneousNotesPanel } from "./components/SpontaneousNotesPanel"
import { evaluationClassAverage, formatDaysUntil, groupEvaluations, type EvaluationBucket } from "./evaluation-overview.logic"
import { teacherClaimStatusLabel } from "./report-card-claims"
import { isClassClosedInPeriod, isClassUnderCorrection } from "./period-state"
import { useNotesSelection } from "./useNotesSelection"
import { useTeacherClassProgress } from "./useTeacherClassProgress"
import { formatScoreFr } from "@/shared/lib/grade-points"
import { cn } from "@/lib/utils"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const isForbidden = (error: unknown) => typeof error === "object" && error !== null && "status" in error && error.status === 403

function NotesLoadError({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry: () => void }) {
  return <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center justify-between gap-2">
    <span>{message}</span>
    <Button type="button" variant="outline" className="min-h-10" onClick={onRetry}>{retryLabel}</Button>
  </AlertDescription></Alert>
}

export default function NotesPage() {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const selection = useNotesSelection()
  const { contextQuery, classes: teacherClasses, classId, selectedClass, periodId: gradingPeriodId, activePeriod } = selection
  const newEvaluationsClosed = selectedClass?.newEvaluationsOpen === false
  const isPeriodClosedFromContext = isClassClosedInPeriod(activePeriod, classId)
  const showClassesHome = !classId && teacherClasses.length > 1
  const classProgress = useTeacherClassProgress(contextQuery.data, { periodId: gradingPeriodId, enabled: showClassesHome })
  const [searchParams, setSearchParams] = useSearchParams()
  // « Programmer une évaluation » depuis Moyennes arrive ici avec ?nouvelle=1 : la saisie s'ouvre une fois.
  const [createOpen, setCreateOpen] = useState(() => searchParams.get("nouvelle") === "1")
  useEffect(() => {
    if (!searchParams.has("nouvelle")) return
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.delete("nouvelle")
      return next
    }, { replace: true })
  }, [searchParams, setSearchParams])
  // Un lien « À faire » peut ouvrir directement la saisie d'un devoir (?evaluationId=…).
  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("evaluationId"))
  const [draft, setDraft] = useState({ label: "", lessonSlotId: "", subjectId: "", coefficient: "1", evaluationDate: "" })

  const scopeEnabled = Boolean(classId) && Boolean(gradingPeriodId)
  const scopeQuery = useQuery({
    queryKey: ["evaluations-scope", classId, gradingPeriodId],
    queryFn: () => fetchEvaluationsScope(classId, gradingPeriodId),
    enabled: scopeEnabled,
  })
  const isPeriodReadOnly = isPeriodClosedFromContext || Boolean(scopeQuery.data?.periodState?.isClosed)
  const entryPeriodQuery = useQuery({
    queryKey: ["evaluations", "entry-period", classId, draft.evaluationDate],
    queryFn: () => fetchEntryPeriod(classId, draft.evaluationDate),
    enabled: createOpen && Boolean(classId && draft.evaluationDate && isCivilDate(draft.evaluationDate)),
  })
  const creationPeriodId = entryPeriodQuery.data?.period?.id ?? ""
  const creationScopeQuery = useQuery({
    queryKey: ["evaluations-scope", classId, creationPeriodId, draft.evaluationDate],
    queryFn: () => fetchEvaluationsScope(classId, creationPeriodId, draft.evaluationDate),
    enabled: createOpen && Boolean(creationPeriodId && draft.evaluationDate),
  })
  const creationScope = creationScopeQuery.data
  const studentsQuery = useQuery({
    queryKey: classRosterQueryKey(classId, gradingPeriodId, true),
    queryFn: () => listClassRoster(classId, gradingPeriodId, true),
    enabled: Boolean(classId),
  })
  const invalidateScope = (periodId = gradingPeriodId) => invalidateAcademicReportScope(queryClient, classId, periodId)

  const createMutation = useMutation({
    mutationFn: () => createEvaluation({
      ...(draft.lessonSlotId ? { lessonSlotId: draft.lessonSlotId } : {}),
      subjectId: draft.subjectId,
      classId,
      gradingPeriodId: creationPeriodId,
      type: "scheduled",
      coefficient: Number(draft.coefficient),
      label: draft.label.trim(),
      evaluationDate: draft.evaluationDate,
    }),
    onSuccess: async () => {
      await invalidateScope(creationPeriodId)
      setCreateOpen(false)
      setDraft({ label: "", lessonSlotId: "", subjectId: "", coefficient: "1", evaluationDate: "" })
      toast({ title: "Évaluation programmée" })
    },
    onError: (error) => toast({
      title: "Création impossible",
      description: userMessageOf(error),
      variant: "destructive",
    }),
  })

  const scheduledEvaluations = scopeQuery.data?.evaluations.filter((item) => item.type === "scheduled") ?? []
  const adjustments = scopeQuery.data?.adjustments ?? []
  const completionBySubject = new Map((scopeQuery.data?.completion ?? []).map((item) => [item.subjectId, item]))
  const correctionBySubject = new Map((scopeQuery.data?.correctionStatuses ?? []).map((item) => [item.subjectId, item.status]))
  const isSubjectClosed = (subjectId: string | null | undefined) =>
    isPeriodReadOnly || completionBySubject.get(subjectId ?? "")?.status === "completed"
  const draftDayOfWeek = draft.evaluationDate && isCivilDate(draft.evaluationDate)
    ? new Date(`${draft.evaluationDate}T00:00:00Z`).getUTCDay() || 7
    : null
  const draftLessonSlots = (creationScope?.lessonSlots ?? []).filter((item) => item.dayOfWeek === draftDayOfWeek)
  const draftDayLabel = draftDayOfWeek ? dayLabel(draftDayOfWeek).toLowerCase() : null
  const selectedDraftSlot = draftLessonSlots.find((item) => item.id === draft.lessonSlotId)
  const availableDraftSubjects = selectedDraftSlot?.subjectId
    ? (creationScope?.subjects ?? []).filter((item) => item.id === selectedDraftSlot.subjectId)
    : (creationScope?.subjects ?? [])
  const draftSubjectIsLocked = creationScope?.completion.some((item) => item.subjectId === draft.subjectId && item.status === "completed") ?? false
  const evaluationDateError = draft.evaluationDate && !isCivilDate(draft.evaluationDate)
    ? "Choisissez une date réelle." : entryPeriodQuery.data && !entryPeriodQuery.data.period
      ? entryPeriodQuery.data.code === "FINAL_PERIOD_CALCULATION_STARTED"
        ? "Le calcul des moyennes de la dernière période a commencé : aucune nouvelle évaluation ne peut être programmée pour cette année."
        : "Aucune période de saisie n’est ouverte pour cette date. Demandez à la direction de vérifier le calendrier."
      : entryPeriodQuery.isError ? "Impossible de vérifier le calendrier. Réessayez." : null
  const canCreate = draft.label.trim() !== "" && draft.subjectId !== "" && draft.evaluationDate !== "" && !evaluationDateError
    && Boolean(creationPeriodId && creationScope) && !creationScope?.periodState.isClosed && !draftSubjectIsLocked
    && (!selectedDraftSlot || Boolean(selectedDraftSlot.subjectId))
    && availableDraftSubjects.some((subject) => subject.id === draft.subjectId)
    && Number.isFinite(Number(draft.coefficient)) && Number(draft.coefficient) > 0
  const selectedEvaluation = scheduledEvaluations.find((evaluation) => evaluation.id === selectedEvaluationId) ?? null
  const today = businessToday()
  const studentIds = (studentsQuery.data?.data ?? []).map((student) => student.id)
  const groups = groupEvaluations(scheduledEvaluations, { studentIds, isClosed: (evaluation) => isSubjectClosed(evaluation.subjectId), today })
  const hasNothingRecorded = (scopeQuery.data?.evaluations.length ?? 0) === 0 && adjustments.length === 0
  const allSubjectsCompleted = completionBySubject.size > 0 && [...completionBySubject.values()].every((item) => item.status === "completed")
  const canCreateEvaluation = !newEvaluationsClosed && !isPeriodReadOnly
  // Début de période : rien à compter ni à calculer, l'écran ne montre que la première action.
  const isPeriodStart = scopeEnabled && Boolean(scopeQuery.data) && studentsQuery.isSuccess && hasNothingRecorded && canCreateEvaluation && !allSubjectsCompleted
  // Plus rien à saisir ni à venir : le seul moment où l'étape « moyennes » mérite d'être proposée ici. Le reste du
  // temps, l'onglet « Moyennes » du bandeau suffit (le bouton pleine largeur prenait une place inutile).
  const readyForAverages = scheduledEvaluations.length > 0 && groups.counts.toEnter === 0 && groups.counts.upcoming === 0 && !allSubjectsCompleted && !isPeriodReadOnly
  // Le bouton flottant « + Évaluation » reste collé en bas : une réserve sous le contenu évite qu'il masque la dernière carte.
  const showAddEvaluation = scopeEnabled && !newEvaluationsClosed && !isPeriodStart && !(hasNothingRecorded && isPeriodReadOnly)
  const openClass = (nextClassId: string, tab: "evaluations" | "moyennes", periodId: string) =>
    navigate(`/academic/notes?tab=${tab}&classId=${encodeURIComponent(nextClassId)}${periodId ? `&gradingPeriodId=${encodeURIComponent(periodId)}` : ""}`)

  if (showClassesHome) {
    return <ClassesHome rows={classProgress.rows} isLoading={classProgress.isLoading} onOpen={(row, tab) => openClass(row.classId, tab, row.periodId)} />
  }

  return (
    <>
      <div className={cn("space-y-2", showAddEvaluation && "pb-16")}>
        {contextQuery.isError ? <p className="text-sm text-destructive">Impossible de charger vos classes.</p> : null}
        {contextQuery.isSuccess && teacherClasses.length === 0 ? (
          // Même message que l'onglet Moyennes : sans affectation, il n'y a ni classe ni période à choisir.
          <EmptyState headingLevel={2} title="Aucune classe attribuée" description="Demandez à la direction de vérifier vos affectations." />
        ) : !scopeEnabled ? (
          <EmptyState headingLevel={2}
            title="Choisissez une classe et une période"
            description={`Vos évaluations et vos ${studentLabels.pluralLower} s’afficheront ici.`}
            classNameRendu="py-0"
          />
        ) : scopeQuery.isLoading || studentsQuery.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
          </p>
        ) : scopeQuery.isError || studentsQuery.isError ? (
          <div className="space-y-2">
            {scopeQuery.isError ? <NotesLoadError
              message={isForbidden(scopeQuery.error) ? "Cette classe n’est plus dans votre périmètre de notation. Vérifiez vos affectations ou votre EDT." : "Impossible de charger les évaluations de cette classe."}
              retryLabel="Réessayer les évaluations"
              onRetry={() => void scopeQuery.refetch()}
            /> : null}
            {studentsQuery.isError ? <NotesLoadError
              message={isForbidden(studentsQuery.error) ? `L’accès aux ${studentLabels.pluralLower} de cette classe est refusé. Vérifiez vos affectations ou votre EDT.` : `Impossible de charger les ${studentLabels.pluralLower} de cette classe.`}
              retryLabel={`Réessayer les ${studentLabels.pluralLower}`}
              onRetry={() => void studentsQuery.refetch()}
            /> : null}
          </div>
        ) : isPeriodStart ? (
          <PeriodStartState
            className={selectedClass?.name}
            periodLabel={activePeriod?.label}
            onCreate={() => setCreateOpen(true)}
          />
        ) : (
          <>
            {isPeriodReadOnly ? (
              <div className="border border-muted-foreground/20 rounded-card bg-brand-tint p-3 text-xs text-muted-foreground">
                Cette classe et cette période sont clôturées. Les notes restent consultables.
              </div>
            ) : null}
            {hasNothingRecorded ? null : <div className="grid grid-cols-3 gap-2" aria-label="Résumé des évaluations">
              <Counter label="À saisir" value={groups.counts.toEnter} tone="text-amber-800 dark:text-amber-200" />
              <Counter label="À venir" value={groups.counts.upcoming} tone="text-foreground" />
              <Counter label="Terminées" value={groups.counts.finished} tone="text-foreground" />
            </div>}
            {(scopeQuery.data?.completion ?? []).filter((item) => item.status === "completed" || correctionBySubject.has(item.subjectId)).map((item) => <p key={item.subjectId} className="text-xs text-muted-foreground">{item.subjectName} : {item.status === "completed" ? "Validée, saisie clôturée" : "Correction ouverte, saisie autorisée"}{correctionBySubject.has(item.subjectId) ? ` · ${teacherClaimStatusLabel(correctionBySubject.get(item.subjectId)!)}` : ""}</p>)}

            <div data-tour="notes-evaluations" className="space-y-5">
              {scheduledEvaluations.length === 0 ? (
                <EmptyState headingLevel={2} title="Aucune évaluation programmée"
                  description={canCreateEvaluation && !allSubjectsCompleted ? "Programmez votre première évaluation avec le bouton Évaluation." : "Aucune évaluation n’a été programmée sur cette période."}
                  classNameRendu="py-6" icon="none" />
              ) : null}
              {groups.pending.length > 0 ? (
                <section aria-labelledby="evaluations-pending" className="space-y-3">
                  <h2 id="evaluations-pending" className="text-section font-bold">À traiter</h2>
                  {groups.pending.map(({ evaluation, bucket }) => (
                    <EvaluationCard key={evaluation.id} evaluation={evaluation} bucket={bucket} studentCount={studentIds.length}
                      adjustmentCount={adjustments.filter((item) => item.evaluationId === evaluation.id).length} today={today}
                      onOpen={() => setSelectedEvaluationId(evaluation.id)} />
                  ))}
                </section>
              ) : null}
              {groups.finished.length > 0 ? (
                <section aria-labelledby="evaluations-finished" className="space-y-3">
                  <h2 id="evaluations-finished" className="text-section font-bold">Terminées</h2>
                  {groups.finished.map(({ evaluation, bucket }) => (
                    <EvaluationCard key={evaluation.id} evaluation={evaluation} bucket={bucket} studentCount={studentIds.length}
                      adjustmentCount={adjustments.filter((item) => item.evaluationId === evaluation.id).length} today={today}
                      onOpen={() => setSelectedEvaluationId(evaluation.id)} />
                  ))}
                </section>
              ) : null}
            </div>

            {readyForAverages ? (
              <Link
                to={`/academic/notes?tab=moyennes&classId=${encodeURIComponent(classId)}&gradingPeriodId=${encodeURIComponent(gradingPeriodId)}`}
                className="flex min-h-12 items-center justify-between gap-2 rounded-card border border-border bg-card px-4 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Toutes les notes sont saisies : calculer et valider les moyennes</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            ) : null}

            {hasNothingRecorded && !canCreateEvaluation ? null : <SpontaneousNotesPanel
              classId={classId}
              className={selectedClass?.name}
              gradingPeriodId={gradingPeriodId}
              evaluations={scopeQuery.data?.evaluations ?? []}
              adjustments={adjustments}
              subjects={scopeQuery.data?.subjects ?? []}
              students={studentsQuery.data?.data ?? []}
              isSubjectClosed={isSubjectClosed}
            />}
          </>
        )}

        {scopeEnabled && newEvaluationsClosed ? (
          // Arrêt des notes de fin d'année : le bouton disparaît, l'état est expliqué.
          <StatusBadge tone="neutral" icon={Lock} className="h-auto whitespace-normal">
            Le calcul des moyennes de la dernière période a commencé : plus aucune nouvelle évaluation cette année.
          </StatusBadge>
        ) : null}
        {showAddEvaluation ? (
          // Bouton d'action flottant : collé au bas de la zone de défilement, au-dessus de la barre de navigation.
          <div className="pointer-events-none sticky bottom-2 z-20 flex justify-end">
            <Button
              type="button"
              aria-label="Programmer une évaluation"
              data-tour="notes-add-evaluation"
              className="pointer-events-auto min-h-10 gap-1.5 rounded-full px-5 text-sm font-semibold shadow-lg"
              disabled={isPeriodReadOnly}
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />Évaluation
            </Button>
          </div>
        ) : null}

        <Dialog open={createOpen && Boolean(classId) && canCreateEvaluation} onOpenChange={setCreateOpen}>
          <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-xl overflow-y-auto rounded-lg sm:w-full">
            <DialogHeader>
              <DialogTitle>Programmer une évaluation</DialogTitle>
              <DialogDescription>
                Choisissez d’abord la date pour charger les matières et les créneaux de l’emploi du temps. Le créneau reste facultatif.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="evaluation-date">Date de l’évaluation</Label>
                <Input
                  id="evaluation-date"
                  type="date"
                  required
                  aria-invalid={Boolean(evaluationDateError)}
                  aria-describedby={evaluationDateError ? "evaluation-date-error" : undefined}
                  value={draft.evaluationDate}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      evaluationDate: event.target.value,
                      lessonSlotId: "",
                      subjectId: "",
                    }))
                  }
                />
                {evaluationDateError ? <p id="evaluation-date-error" role="alert" className="text-sm text-destructive">{evaluationDateError}</p> : null}
                {entryPeriodQuery.isLoading || creationScopeQuery.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Vérification de la période…</p> : null}
                {entryPeriodQuery.data?.period ? <p className="text-sm text-muted-foreground">Période de saisie : {entryPeriodQuery.data.period.label}</p> : null}
                {creationScopeQuery.isError ? <p role="alert" className="text-sm text-destructive">Impossible de charger les matières et les créneaux pour cette date. Réessayez.</p> : null}
              </div>
              <div className="space-y-2">
                <Label>Créneau {draftDayLabel ? `du ${draftDayLabel}` : "de cours"} (facultatif)</Label>
                <Select
                  value={draft.lessonSlotId || "none"}
                  disabled={!creationScope}
                  onValueChange={(value) => {
                    const slot = draftLessonSlots.find(
                      (item) => item.id === value,
                    );
                    setDraft((previous) => ({
                      ...previous,
                      lessonSlotId: value === "none" ? "" : value,
                      subjectId: slot?.subjectId ?? previous.subjectId,
                    }));
                  }}
                >
                  <SelectTrigger className="min-h-6" aria-label="Créneau de cours">
                    <SelectValue placeholder="Aucun créneau EDT" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sans créneau EDT</SelectItem>
                    {draftLessonSlots.map((slot) => (
                      <SelectItem key={slot.id} value={slot.id}>
                        {dayLabel(slot.dayOfWeek)} · {slot.startTime}-
                        {slot.endTime} · {slot.roomName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {creationScope && draftLessonSlots.length === 0 ? <p className="text-sm text-muted-foreground">Aucun créneau EDT {draftDayLabel ? `le ${draftDayLabel}` : ""} pour cette classe à cette date. Vous pouvez programmer l’évaluation sans créneau.</p> : null}
              </div>
              <div className="space-y-2">
                <Label>Matière</Label>
                {selectedDraftSlot && !selectedDraftSlot.subjectId ? (
                  <p className="text-sm text-warning-strong">La direction doit corriger la matière officielle de ce créneau dans l’emploi du temps.</p>
                ) : null}
                <Select
                  value={draft.subjectId || "none"}
                  disabled={!creationScope || availableDraftSubjects.length === 0}
                  onValueChange={(value) =>
                    setDraft((previous) => ({
                      ...previous,
                      subjectId: value === "none" ? "" : value,
                    }))
                  }
                >
                  <SelectTrigger className="min-h-6" aria-label="Matière de l’évaluation">
                    <SelectValue placeholder="Choisir une matière" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableDraftSubjects.map((subject) => (
                      <SelectItem key={subject.id} value={subject.id}>
                        {subject.name} · coef. matière {subject.coefficient}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {creationScope && creationScope.subjects.length === 0 ? <p role="alert" className="text-sm text-destructive">Aucune matière officielle n’est liée à votre affectation ou à votre EDT pour cette classe. Demandez à la direction de vérifier les matières des créneaux.</p> : null}
                {draftSubjectIsLocked ? (
                  <p className="text-xs text-muted-foreground">
                    La saisie est clôturée pour cette matière dans la période indiquée.
                  </p>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label>Libellé</Label>
                <Input
                  placeholder="Devoir surveillé n°1"
                  maxLength={40}
                  value={draft.label}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      label: event.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Coefficient de cette évaluation</Label>
                <Input
                  type="number"
                  min={0.5}
                  step={1}
                  value={draft.coefficient}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      coefficient: event.target.value,
                    }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Ce coefficient ne modifie pas le coefficient général de la
                  matière.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                disabled={!canCreate || createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                {createMutation.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                Programmer
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <EvaluationGradesDialog
          evaluation={selectedEvaluation}
          adjustments={adjustments}
          classId={classId}
          gradingPeriodId={gradingPeriodId}
          students={studentsQuery.data?.data ?? []}
          readOnly={
            selectedEvaluation
              ? isSubjectClosed(selectedEvaluation.subjectId)
              : true
          }
          onOpenChange={(open) => !open && setSelectedEvaluationId(null)}
        />
      </div>
    </>
  );
}

function Counter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-card bg-card px-4 py-4 shadow-soft">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-xl font-semibold tabular-nums", tone)}>{value}</p>
    </div>
  )
}

const BUCKET_BADGE: Record<EvaluationBucket, { tone: "warning" | "info" | "success" | "neutral"; label: string }> = {
  "to-enter": { tone: "warning", label: "Notes à saisir" },
  upcoming: { tone: "info", label: "Programmée" },
  "not-held": { tone: "warning", label: "À reprogrammer" },
  done: { tone: "success", label: "Toutes notées" },
  closed: { tone: "neutral", label: "Clôturée" },
}

function EvaluationCard({ evaluation, bucket, studentCount, adjustmentCount, today, onOpen }: {
  evaluation: EvaluationWithGrades
  bucket: EvaluationBucket
  studentCount: number
  adjustmentCount: number
  today: string
  onOpen: () => void
}) {
  const badge = BUCKET_BADGE[bucket]
  const graded = new Set([...evaluation.grades, ...(evaluation.statuses ?? [])].map((item) => item.studentId)).size
  const average = bucket === "done" || bucket === "closed" ? evaluationClassAverage(evaluation) : null
  const until = formatDaysUntil(evaluation.evaluationDate, today)
  const opensAt = evaluation.gradeEntry?.opensAt
  const side = bucket === "upcoming"
    ? until && evaluation.evaluationDate === today && opensAt ? `saisie à partir de ${opensAt}` : until
    : bucket === "not-held" ? "présence non confirmée" : `${Math.min(graded, studentCount)} / ${studentCount} notes`
  const meta = [evaluationContextLabel(evaluation), average !== null ? `moyenne de classe ${formatScoreFr(average)}` : null].filter(Boolean).join(" · ")
  return (
    <article className="overflow-hidden rounded-card bg-card shadow-soft">
      <Button type="button" variant="ghost" className="h-auto min-h-10 w-full flex-col items-stretch gap-1.5 whitespace-normal rounded-none px-4 py-3.5 text-left font-normal" onClick={onOpen}>
        <span className="flex items-center justify-between gap-2">
          <StatusBadge tone={badge.tone} icon={bucket === "closed" ? Lock : bucket === "upcoming" || bucket === "not-held" ? CalendarClock : undefined}>{badge.label}</StatusBadge>
          {side ? <span className="text-xs text-muted-foreground">{side}</span> : null}
        </span>
        <span className="block text-item font-extrabold leading-snug">{evaluation.label}</span>
        <span className="block text-xs text-muted-foreground">{meta}</span>
        {adjustmentCount > 0 ? <span className="block text-xs font-medium text-blue-800 dark:text-blue-200">{adjustmentCount} bonus / malus rattaché{adjustmentCount > 1 ? "s" : ""}</span> : null}
      </Button>
      {bucket === "to-enter" ? (
        <div className="px-4 pb-4">
          <Button type="button" className="min-h-10 w-full text-sm font-semibold" onClick={onOpen}>Saisir les notes</Button>
        </div>
      ) : null}
    </article>
  )
}
