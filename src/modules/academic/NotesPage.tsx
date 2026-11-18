import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowRight, CalendarClock, CalendarPlus, Loader2, Lock } from "lucide-react"
import { Link, useSearchParams } from "react-router-dom"

import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { isCivilDate } from "@/shared/lib/date-validation"
import { currentAcademicPeriodId } from "@/shared/lib/academic-context"
import { businessToday } from "@/shared/lib/academic-calendar"
import { type StudentItem } from "@/modules/students/students.api"
import { listClassRoster } from "./class-roster"
import { EmptyState } from "@/shared/components/EmptyState"
import { StatusBadge } from "@/shared/components/StatusBadge"
import {
  createEvaluation,
  dayLabel,
  fetchEntryPeriod,
  fetchEvaluationsScope,
  fetchTeacherAcademicContext,
  type EvaluationWithGrades,
} from "./academic.api"
import { invalidateAcademicReportScope } from "./academic-report-cache"
import { EvaluationGradesDialog, evaluationContextLabel } from "./components/EvaluationGradesDialog"
import { SpontaneousNotesPanel } from "./components/SpontaneousNotesPanel"
import { gradeEntryCounts, isGradeEntryOpen } from "./grade-entry.logic"
import { cn } from "@/lib/utils"

const isForbidden = (error: unknown) => typeof error === "object" && error !== null && "status" in error && error.status === 403

function NotesLoadError({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry: () => void }) {
  return <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center justify-between gap-2">
    <span>{message}</span>
    <Button type="button" variant="outline" className="min-h-12" onClick={onRetry}>{retryLabel}</Button>
  </AlertDescription></Alert>
}

export default function NotesPage() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  // La classe et la période vivent dans l'URL : elles suivent le professeur d'un onglet à l'autre.
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedPeriodId = searchParams.get("gradingPeriodId") ?? ""
  const setSelection = (key: "classId" | "gradingPeriodId", value: string) => setSearchParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key === "classId") next.delete("gradingPeriodId")
    return next
  }, { replace: true })
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | null>(null)
  const [draft, setDraft] = useState({ label: "", lessonSlotId: "", subjectId: "", coefficient: "1", evaluationDate: "" })

  const contextQuery = useQuery({
    queryKey: ["academic", "teacher-context"],
    queryFn: fetchTeacherAcademicContext,
  })
  const teacherClasses = contextQuery.data?.classes ?? []
  // Un professeur d'une seule classe n'a rien à choisir.
  const classId = searchParams.get("classId") || (teacherClasses.length === 1 ? teacherClasses[0]!.id : "")
  const selectedClass = teacherClasses.find((item) => item.id === classId)
  const newEvaluationsClosed = selectedClass?.newEvaluationsOpen === false
  const periods = useMemo(
    () => (contextQuery.data?.gradingPeriods ?? []).filter(
      (period) => !selectedClass || period.schoolYearId === selectedClass.schoolYearId,
    ),
    [contextQuery.data?.gradingPeriods, selectedClass],
  )
  const today = businessToday()
  const gradingPeriodId = selectedPeriodId
    || currentAcademicPeriodId(periods.filter((period) => period.notesEntryOpen), today)
    || periods.find((period) => period.notesEntryOpen)?.id || ""
  const activePeriod = periods.find((period) => period.id === gradingPeriodId)
  const isPeriodClosedFromContext = Boolean(activePeriod?.isCompleted || activePeriod?.closedClassIds?.includes(classId))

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
    queryKey: ["students-list", classId],
    queryFn: () => listClassRoster(classId),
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
      description: error instanceof Error ? error.message : undefined,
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
  return (
    <> 
      <div className="space-y-4">

        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-1">

            <h1 className="text-2xl font-semibold tracking-tight">
              Évaluations & notes
            </h1>
            <p className="text-sm text-muted-foreground">
              Programmez les évaluations et saisissez les notes pour une classe et une
              période précises.
            </p>
          </div>
        </header>

        <section
          aria-label="Contexte de notation"
          data-tour="notes-context"
          className="rounded-lg border bg-card p-3 shadow-sm md:p-5"
        >
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-semibold">Classe et période</h2>
              <p className="text-xs text-muted-foreground">
                Toutes les actions ci-dessous concernent cette sélection.
              </p>
            </div>
            {selectedClass && gradingPeriodId ? (
              <StatusBadge tone={isPeriodReadOnly ? "neutral" : "info"} icon={isPeriodReadOnly ? Lock : undefined}>
                {selectedClass.name} · {activePeriod?.label}
                {isPeriodReadOnly ? " · lecture seule" : " · en cours"}
              </StatusBadge>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Classe enseignée</Label>
              <Select
                value={classId || "none"}
                onValueChange={(value) => {
                  setSelection("classId", value === "none" ? "" : value);
                }}
              >
                <SelectTrigger className="min-h-6" aria-label="Classe enseignée">
                  <SelectValue placeholder="Choisir une classe" />
                </SelectTrigger>
                <SelectContent>
                  {(contextQuery.data?.classes ?? []).map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name} · {item.levelName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {contextQuery.isError ? (
                <p className="text-sm text-destructive">
                  Impossible de charger vos classes.
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label>Période</Label>
              <Select
                value={gradingPeriodId || "none"}
                onValueChange={(value) =>
                  setSelection("gradingPeriodId", value === "none" ? "" : value)
                }
              >
                <SelectTrigger className="min-h-6" aria-label="Période">
                  <SelectValue placeholder="Choisir une période" />
                </SelectTrigger>
                <SelectContent>
                  {periods.map((period) => (
                    <SelectItem key={period.id} value={period.id} disabled={!period.notesEntryOpen && !period.conductReviewOpen && !period.isClosed}>
                      {period.label}
                      {period.notesEntryOpen
                        ? " · en cours"
                        : period.conductReviewOpen
                          ? " · en revue"
                          : period.isClosed
                            ? " · finalisée"
                            : " · à venir"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {scopeEnabled && newEvaluationsClosed ? (
            // Arrêt des notes de fin d'année : le bouton disparaît, l'état est expliqué.
            <div className="mt-4 border-t pt-4">
              <StatusBadge tone="neutral" icon={Lock} className="h-auto whitespace-normal">
                Le calcul des moyennes de la dernière période a commencé : plus aucune nouvelle évaluation cette année.
              </StatusBadge>
            </div>
          ) : null}
          {scopeEnabled && !newEvaluationsClosed ? (
            <div className="mt-4 flex flex-col gap-2 border-t pt-4 sm:flex-row sm:justify-end">
              <Button
                type="button"
                className="min-h-5 sm:flex-1"
                data-tour="notes-add-evaluation"
                disabled={isPeriodReadOnly}
                onClick={() => setCreateOpen(true)}
              >
                <CalendarPlus className="mr-2 h-4 w-4" />
                Programmer une évaluation
              </Button>
            </div>
          ) : null}
        </section>

        {!scopeEnabled ? (
          <EmptyState
            title="Choisissez une classe et une période"
            description="Vos évaluations et vos élèves s’afficheront ici."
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
              message={isForbidden(studentsQuery.error) ? "L’accès aux élèves de cette classe est refusé. Vérifiez vos affectations ou votre EDT." : "Impossible de charger les élèves de cette classe."}
              retryLabel="Réessayer les élèves"
              onRetry={() => void studentsQuery.refetch()}
            /> : null}
          </div>
        ) : (
          <>
            {isPeriodReadOnly ? (
              <div className="rounded-lg border border-muted-foreground/20 bg-muted/40 p-4 text-sm text-muted-foreground">
                Cette classe et cette période sont clôturées. Les notes restent consultables.
              </div>
            ) : null}
            <section
              aria-labelledby="evaluations-title"
              data-tour="notes-evaluations"
              className="space-y-4 rounded-lg border bg-card p-2 shadow-sm md:p-5"
            >
              <div className="mb-2 flex gap-2 border-b pb-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted">
                  <CalendarPlus className="h-4 w-4" />
                </span>
                <div className="space-y-2 !mt-0">
                  <h2 id="evaluations-title" className="font-semibold">
                    Évaluations programmées
                    <StatusBadge tone="neutral" icon={null} className="ml-3">
                      {scheduledEvaluations.length} évaluation{scheduledEvaluations.length > 1 ? "s" : ""}
                    </StatusBadge>
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Le coefficient pondère cette évaluation, sans modifier celui
                    de la matière.
                  </p>
                </div>
              </div>
              {(scopeQuery.data?.completion ?? []).filter((item) => item.status === "completed" || correctionBySubject.has(item.subjectId)).map((item) => <p key={item.subjectId} className="mb-2 text-sm text-muted-foreground">{item.subjectName} : {item.status === "completed" ? "Validée, saisie clôturée" : "Correction ouverte, saisie autorisée"}{correctionBySubject.get(item.subjectId) === "approved" ? " · correction demandée par la direction (voir en haut de page)" : correctionBySubject.has(item.subjectId) ? " · réclamation en traitement" : ""}</p>)}
              <div className="space-y-3">
                {scheduledEvaluations.length === 0 ? (
                  <EmptyState
                    title="Aucune évaluation programmée"
                    description=""
                    classNameRendu="py-0"
                    icon="none"
                  />
                ) : (
                  scheduledEvaluations.map((evaluation) => (
                    <EvaluationGradeEditor
                      key={evaluation.id}
                      evaluation={evaluation}
                      adjustmentCount={adjustments.filter((item) => item.evaluationId === evaluation.id).length}
                      students={studentsQuery.data?.data ?? []}
                      readOnly={isSubjectClosed(evaluation.subjectId)}
                      onOpen={() => setSelectedEvaluationId(evaluation.id)}
                    />
                  ))
                )}
              </div>
            </section>

            <SpontaneousNotesPanel
              classId={classId}
              gradingPeriodId={gradingPeriodId}
              evaluations={scopeQuery.data?.evaluations ?? []}
              adjustments={adjustments}
              subjects={scopeQuery.data?.subjects ?? []}
              students={studentsQuery.data?.data ?? []}
              isSubjectClosed={isSubjectClosed}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/50 p-4">
              <p className="text-sm text-muted-foreground">Pour calculer ou valider les moyennes, consultez l’état de la matière dans l'onglet Moyennes.</p>
              <Button asChild variant="outline" className="min-h-10">
                <Link to={`/academic/notes?tab=moyennes&classId=${encodeURIComponent(classId)}&gradingPeriodId=${encodeURIComponent(gradingPeriodId)}`}>
                  Aller aux moyennes <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </>
        )}

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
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
                  <p className="text-sm text-amber-800">La direction doit corriger la matière officielle de ce créneau dans l’emploi du temps.</p>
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
                  min={0.25}
                  step={0.25}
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

function EvaluationGradeEditor({ evaluation, adjustmentCount, students, readOnly, onOpen }: { evaluation: EvaluationWithGrades; adjustmentCount: number; students: StudentItem[]; readOnly: boolean; onOpen: () => void }) {
  const graded = new Set(evaluation.grades.map((grade) => grade.studentId))
  const counts = gradeEntryCounts(students.map((student) => student.id), new Map(evaluation.grades.map((grade) => [grade.studentId, String(grade.score)])), {})
  const complete = counts.total > 0 && counts.missing === 0
  return <div className={cn(
    "rounded-xl border p-2 transition-colors",
    readOnly ? "bg-background" : complete ? "border-green-200 bg-green-50" : graded.size > 0 ? "border-amber-200 bg-amber-50/60" : "bg-background",
  )}>
    <Button type="button" variant="ghost" className="min-h-12 w-full justify-between gap-3 px-1 text-left hover:bg-transparent" onClick={onOpen}>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{evaluation.label}</span>
        <span className="mt-1 block truncate text-xs text-muted-foreground">{evaluationContextLabel(evaluation)}</span>
        {adjustmentCount > 0 ? (
          <span className="mt-1 block text-xs font-medium text-blue-800 dark:text-blue-200">
            {adjustmentCount} bonus / malus rattaché{adjustmentCount > 1 ? "s" : ""}
          </span>
        ) : null}
      </span>
      <span className="shrink-0">
        {readOnly ? <StatusBadge tone="neutral" icon={Lock}>Saisie clôturée</StatusBadge>
          : !isGradeEntryOpen(evaluation.evaluationDate) ? <StatusBadge tone="neutral" icon={CalendarClock}>À venir</StatusBadge>
            : complete ? <StatusBadge tone="success">{counts.graded}/{counts.total} notées</StatusBadge>
              : <StatusBadge tone="warning">{counts.missing} sans note</StatusBadge>}
      </span>
    </Button>
  </div>
}
