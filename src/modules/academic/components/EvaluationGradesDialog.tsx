import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CalendarClock, Check, ChevronLeft, ChevronRight, Loader2, MoreVertical, Pencil, Trash2 } from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { useToast } from "@/components/ui/use-toast"
import { EmptyState } from "@/shared/components/EmptyState"
import { isCivilDate } from "@/shared/lib/date-validation"
import { cn } from "@/lib/utils"
import { formatInitials, formatPersonName } from "@/shared/utils/person-name"
import type { StudentItem } from "@/modules/students/students.api"
import { deleteEvaluation, updateEvaluation, upsertEvaluationGrade, type EvaluationWithGrades, type GradeAdjustment, type GradeStatus } from "../academic.api"
import { describePointsAdjustment, formatScoreFr, retainedScore } from "@/shared/lib/grade-points"
import { statusToneText } from "@/shared/utils/status-tone"
import { invalidateAcademicReportScope } from "../academic-report-cache"
import { gradeEntryCounts, gradeEntryState, isEvaluationEditable, parseGrade } from "../grade-entry.logic"
import { loadGradeDraft, persistGradeDraft } from "../grade-draft.storage"
import { useAuthStore } from "@/shared/store/auth.store"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

export const GRADE_MAX = 20

const STATUS_LABEL: Record<GradeStatus, string> = { absent: "Absent", exempt: "Dispensé" }

const formatDate = (value: string | null) => value ? new Intl.DateTimeFormat("fr-FR").format(new Date(`${value}T00:00:00`)) : null
const errorMessage = (error: unknown) => userMessageOf(error)

/** Contexte d'une évaluation, sans séparateur vide quand elle n'a pas de créneau EDT. */
export function evaluationContextLabel(evaluation: EvaluationWithGrades): string {
  return [
    evaluation.subjectName ?? "Matière",
    formatDate(evaluation.evaluationDate),
    evaluation.startTime && evaluation.endTime ? `${evaluation.startTime}-${evaluation.endTime}` : null,
    evaluation.roomName || null,
    `coef. ${evaluation.coefficient}`,
  ].filter(Boolean).join(" · ")
}

type Props = {
  evaluation: EvaluationWithGrades | null
  /** Bonus / malus de la classe : ceux rattachés à ce devoir s'affichent sous l'élève concerné. */
  adjustments?: GradeAdjustment[]
  classId: string
  gradingPeriodId: string
  students: StudentItem[]
  readOnly: boolean
  onOpenChange: (open: boolean) => void
}

export function EvaluationGradesDialog(props: Props) {
  // Le contenu est remonté à chaque évaluation : les brouillons ne passent jamais d'une évaluation à l'autre.
  return props.evaluation ? <GradesDialogBody key={props.evaluation.id} {...props} evaluation={props.evaluation} /> : null
}

function GradesDialogBody({ evaluation, adjustments = [], classId, gradingPeriodId, students, readOnly, onOpenChange }: Props & { evaluation: EvaluationWithGrades }) {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const inputRefs = useRef(new Map<string, HTMLInputElement>())
  // Brouillon repris du téléphone : les notes tapées mais non enregistrées ne se perdent pas (coupure, rechargement).
  // Brouillon propre à l'école et au compte (audit F2-U7-05), jamais repris sur une note enregistrée plus récente (F2-U3-08).
  const draftScope = useAuthStore((state) => `${state.user?.schemaName ?? "school"}:${state.user?.id ?? "anonymous"}`)
  const savedAtOpen = useMemo(() => new Map(evaluation.grades.map((grade) => [grade.studentId, String(grade.score)])), [evaluation.grades])
  const [drafts, setDrafts] = useState<Record<string, string>>(() => loadGradeDraft(draftScope, evaluation.id, savedAtOpen))
  const [restoredCount] = useState(() => Object.keys(drafts).length)
  useEffect(() => { persistGradeDraft(draftScope, evaluation.id, drafts, savedAtOpen) }, [draftScope, evaluation.id, drafts, savedAtOpen])
  const [missingOnly, setMissingOnly] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)

  const editable = evaluation.editable ?? isEvaluationEditable(evaluation.evaluationDate)
  const entry = gradeEntryState(evaluation)
  const entryOpen = entry === "open"
  const inputsLocked = readOnly || !entryOpen
  const savedScores = useMemo(() => new Map(evaluation.grades.map((grade) => [grade.studentId, String(grade.score)])), [evaluation.grades])
  const statusByStudent = useMemo(() => new Map((evaluation.statuses ?? []).map((item) => [item.studentId, item.status])), [evaluation.statuses])
  const statusIds = useMemo(() => new Set(statusByStudent.keys()), [statusByStudent])
  const counts = gradeEntryCounts(students.map((student) => student.id), savedScores, drafts, statusIds)
  const visibleStudents = missingOnly ? students.filter((student) => !savedScores.has(student.id) && !statusIds.has(student.id)) : students
  const invalidate = () => invalidateAcademicReportScope(queryClient, classId, gradingPeriodId)
  const adjustmentsByStudent = useMemo(() => {
    const byStudent = new Map<string, GradeAdjustment[]>()
    for (const adjustment of adjustments) {
      if (adjustment.evaluationId !== evaluation.id) continue
      byStudent.set(adjustment.studentId, [...(byStudent.get(adjustment.studentId) ?? []), adjustment])
    }
    return byStudent
  }, [adjustments, evaluation.id])

  const saveOne = (studentId: string, score: number | null) =>
    upsertEvaluationGrade(evaluation.id, { studentId, score, maxScore: GRADE_MAX })

  // Absent / dispensé remplace la note ; `null` remet l'élève « à saisir ».
  const statusMutation = useMutation({
    mutationFn: (input: { studentId: string; status: GradeStatus | null }) =>
      upsertEvaluationGrade(evaluation.id, { studentId: input.studentId, score: null, maxScore: GRADE_MAX, status: input.status }),
    onSuccess: async (_result, input) => {
      setDrafts((current) => {
        if (current[input.studentId] === undefined) return current
        const next = { ...current }
        delete next[input.studentId]
        return next
      })
      await invalidate()
      toast({ title: input.status ? `${studentLabels.singular} marqué ${STATUS_LABEL[input.status].toLowerCase()}` : `${studentLabels.singular} remis à saisir`, duration: 2000 })
    },
    onError: (error) => toast({ title: "Enregistrement impossible", description: errorMessage(error), variant: "destructive" }),
  })

  const rowMutation = useMutation({
    mutationFn: (input: { studentId: string; score: number | null }) => saveOne(input.studentId, input.score),
    onSuccess: async (_result, input) => {
      // Le brouillon n'est retiré que s'il correspond encore à la note envoyée (saisie continue préservée).
      setDrafts((current) => {
        const draft = current[input.studentId]
        if (draft === undefined || (input.score !== null && parseGrade(draft, GRADE_MAX) !== input.score)) return current
        const next = { ...current }
        delete next[input.studentId]
        return next
      })
      await invalidate()
      toast({ title: input.score === null ? "Note effacée" : "Note enregistrée", duration: 2000 })
    },
    onError: (error) => toast({ title: "Enregistrement impossible", description: errorMessage(error), variant: "destructive" }),
  })

  const bulkMutation = useMutation({
    // Enregistrement l'un après l'autre : chaque note recalcule la moyenne de l'élève côté serveur.
    mutationFn: async (entries: Array<{ studentId: string; score: number }>) => {
      const saved: string[] = []
      try {
        for (const entry of entries) {
          await saveOne(entry.studentId, entry.score)
          saved.push(entry.studentId)
        }
      } finally {
        setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !saved.includes(id))))
      }
      return saved.length
    },
    onSuccess: async (count) => {
      await invalidate()
      toast({ title: `${count} note${count > 1 ? "s" : ""} enregistrée${count > 1 ? "s" : ""}` })
    },
    onError: async (error) => {
      await invalidate()
      toast({ title: "Enregistrement interrompu", description: `${errorMessage(error) ?? ""} Les notes non enregistrées restent affichées.`.trim(), variant: "destructive" })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteEvaluation(evaluation.id),
    onSuccess: async (result) => {
      await invalidate()
      setConfirmDelete(false)
      onOpenChange(false)
      toast({ title: "Évaluation supprimée", description: result.deletedGrades ? `${result.deletedGrades} note(s) supprimée(s), moyennes recalculées.` : undefined })
    },
    onError: (error) => toast({ title: "Suppression impossible", description: errorMessage(error), variant: "destructive" }),
  })

  const pendingEntries = Object.entries(drafts)
    .map(([studentId, value]) => ({ studentId, score: parseGrade(value, GRADE_MAX) }))
    .filter((entry): entry is { studentId: string; score: number } => entry.score !== null && String(entry.score) !== savedScores.get(entry.studentId))
  const busy = rowMutation.isPending || bulkMutation.isPending || statusMutation.isPending

  // « Terminer » : on referme, mais sans laisser croire que la saisie est complète.
  const finish = () => {
    if (counts.missing > 0 && counts.dirty === 0) {
      toast({
        title: `${counts.missing} ${studentLabels.singularLower}${counts.missing > 1 ? "s" : ""} sans note`,
        description: "Saisissez la note, ou indiquez Absent / Dispensé si elle est impossible.",
      })
    }
    requestClose()
  }

  const requestClose = () => {
    if (counts.dirty > 0 && !inputsLocked) setConfirmLeave(true)
    else onOpenChange(false)
  }

  const focusNext = (studentId: string) => {
    const index = visibleStudents.findIndex((student) => student.id === studentId)
    const next = visibleStudents[index + 1]
    if (next) inputRefs.current.get(next.id)?.focus()
  }

  // Précédent / Suivant : même déplacement que la touche Entrée, utile sur le clavier tactile.
  const focusStep = (delta: 1 | -1) => {
    const index = visibleStudents.findIndex((student) => student.id === activeId)
    const target = visibleStudents[index === -1 ? (delta === 1 ? 0 : visibleStudents.length - 1) : index + delta]
    if (target) inputRefs.current.get(target.id)?.focus()
  }

  const isLastStudent = visibleStudents.length > 0 && visibleStudents[visibleStudents.length - 1]!.id === activeId

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, studentId: string) => {
    if (event.key !== "Enter") return
    event.preventDefault()
    const draft = drafts[studentId]
    const score = draft === undefined ? null : parseGrade(draft, GRADE_MAX)
    if (score !== null && String(score) !== savedScores.get(studentId)) rowMutation.mutate({ studentId, score })
    focusNext(studentId)
  }

  return <>
    {/* Toute fermeture (croix, Échap, clic extérieur) passe par la garde des notes non enregistrées. */}
    <Dialog open onOpenChange={(open) => { if (!open) requestClose() }}>
    <DialogContent
      className="grid max-h-[calc(95dvh-1rem)] w-[calc(100%-1rem)] max-w-4xl grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-lg p-0 sm:w-full"
      topNone="top-[54%]"
    >
      <DialogHeader className="border-b px-5 py-4 text-left sm:px-6">
        <DialogTitle>{evaluation.label}</DialogTitle>
        <DialogDescription>
          {evaluationContextLabel(evaluation)} · sur {GRADE_MAX}
        </DialogDescription>
        {!readOnly ? <div className="flex flex-wrap items-center gap-2 pt-2">
          {editable ? <Button type="button" variant="outline" className="min-h-12" onClick={() => setEditOpen(true)}><Pencil className="mr-2 h-4 w-4" />Modifier l’évaluation</Button> : null}
          <Button type="button" variant="outline" className="min-h-12 text-destructive" onClick={() => setConfirmDelete(true)}><Trash2 className="mr-2 h-4 w-4" />Supprimer</Button>
          {!editable ? <p className="w-full text-xs text-muted-foreground">L’évaluation a eu lieu il y a plus de 24 h : elle ne se modifie plus, seule la suppression reste possible.</p> : null}
        </div> : null}
      </DialogHeader>

      {!entryOpen && !readOnly ? (
        <div className="flex items-start gap-3 border-b bg-muted/40 px-5 py-4 text-sm sm:px-6" role="status">
          <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <p>{entry === "not_held"
            ? "Votre présence à ce cours n’est pas confirmée : faites-la valider par la direction, ou reprogrammez le devoir avec « Modifier l’évaluation »."
            : `La saisie des notes ouvre après le devoir, le ${formatDate(evaluation.evaluationDate)}${evaluation.gradeEntry?.opensAt ? ` à partir de ${evaluation.gradeEntry.opensAt}` : ""}.`}</p>
        </div>
      ) : null}
      {entryOpen || readOnly ? <div className="space-y-3 border-b px-5 py-3 sm:px-6" aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">{counts.graded} / {counts.total} notes saisies</p>
          {counts.dirty > 0 ? <StatusBadge tone="info">{restoredCount > 0 ? "Brouillon repris · " : ""}{counts.dirty} non enregistrée{counts.dirty > 1 ? "s" : ""}</StatusBadge>
            : counts.missing === 0 && counts.total > 0 ? <StatusBadge tone="success">Toutes saisies</StatusBadge> : null}
        </div>
        <Progress value={counts.total > 0 ? Math.round((counts.graded / counts.total) * 100) : 0} aria-label="Notes saisies" className="h-2" />
        {counts.missing > 0 && counts.graded > 0 ? (
          <div role="group" aria-label={`${studentLabels.plural} affichés`} className="flex gap-2">
            <Button type="button" variant="outline" aria-pressed={!missingOnly} className={cn("h-9 min-h-9 rounded-full px-3 text-xs font-semibold", !missingOnly && "border-foreground bg-muted text-foreground hover:bg-muted")} onClick={() => setMissingOnly(false)}>Tous · {counts.total}</Button>
            <Button type="button" variant="outline" aria-pressed={missingOnly} className={cn("h-9 min-h-9 rounded-full px-3 text-xs font-semibold", missingOnly && "border-foreground bg-muted text-foreground hover:bg-muted")} onClick={() => setMissingOnly(true)}>À saisir · {counts.missing}</Button>
          </div>
        ) : null}
      </div> : null}

      <div className="min-h-0 overflow-y-auto px-2 py-2 sm:px-6 sm:py-4">
        {students.length === 0 ? <EmptyState title={`Aucun ${studentLabels.singularLower} confirmé`} description="Aucune inscription confirmée dans cette classe pour l’année scolaire de la saisie." classNameRendu="py-0" /> : null}
        {students.length > 0 && visibleStudents.length === 0 ? <EmptyState title="Toutes les notes sont saisies" description="Affichez « Toute la classe » pour revoir les notes." classNameRendu="py-0" icon="none" /> : null}
        <div className="space-y-2">
          {visibleStudents.map((student) => {
            const fullName = formatPersonName({ lastName: student.lastName, firstName: student.firstName })
            const saved = savedScores.get(student.id)
            const status = statusByStudent.get(student.id)
            const value = drafts[student.id] ?? saved ?? ""
            const dirty = drafts[student.id] !== undefined && drafts[student.id] !== (saved ?? "")
            const invalid = value !== "" && parseGrade(value, GRADE_MAX) === null
            const inputId = `grade-${student.id}`
            const studentAdjustments = adjustmentsByStudent.get(student.id) ?? []
            const parsedValue = value === "" ? null : parseGrade(value, GRADE_MAX)
            // Note retenue = note saisie + bonus / malus du devoir (affichage seulement, le serveur calcule).
            const retained = studentAdjustments.length > 0 && parsedValue !== null
              ? retainedScore(parsedValue, GRADE_MAX, studentAdjustments.map((adjustment) => adjustment.points))
              : null
            const initials = formatInitials(student)
            return <div
              key={student.id}
              data-testid={`grade-row-${student.id}`}
              data-state={dirty ? "dirty" : saved !== undefined ? "graded" : status ? "status" : "missing"}
              className={cn(
                "flex min-h-14 flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2 shadow-sm transition-colors duration-150 sm:flex-nowrap",
                dirty && "border-sky-300 bg-sky-50/60 dark:bg-sky-950/30",
                activeId === student.id && "border-blue-600 bg-blue-50 dark:bg-blue-950/40",
              )}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-200" aria-hidden="true">{initials}</span>
              <div className="min-w-0 flex-1">
                <Label htmlFor={inputId} className="block truncate text-sm font-semibold">{fullName}</Label>
                {student.matricule ? <span className="block text-xs text-muted-foreground">Matricule {student.matricule}</span> : null}
                {studentAdjustments.length > 0 ? (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {studentAdjustments.map((adjustment) => {
                      const points = describePointsAdjustment(adjustment.points)
                      return (
                        <span key={adjustment.id} className={cn("rounded-md border bg-background px-1.5 py-0.5 text-xs font-medium", statusToneText[points.tone])}>
                          {points.text} · {adjustment.reason}
                        </span>
                      )
                    })}
                  </span>
                ) : null}
              </div>
              {status ? (
                <div className="flex items-center gap-2">
                  <StatusBadge tone={status === "absent" ? "warning" : "neutral"} icon={null}>{STATUS_LABEL[status]}</StatusBadge>
                  {!inputsLocked ? (
                    <Button type="button" variant="ghost" className="min-h-12 px-3" disabled={busy} aria-label={`Remettre ${fullName} à saisir`} onClick={() => statusMutation.mutate({ studentId: student.id, status: null })}>
                      Retirer
                    </Button>
                  ) : null}
                </div>
              ) : (
              <div className="flex items-center gap-2">
                {saved !== undefined && !dirty ? <Check className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" /> : null}
                <Input
                  id={inputId}
                  ref={(node) => { if (node) inputRefs.current.set(student.id, node); else inputRefs.current.delete(student.id) }}
                  aria-label={`Note de ${fullName}`}
                  aria-invalid={invalid}
                  disabled={inputsLocked || bulkMutation.isPending}
                  type="number"
                  inputMode="decimal"
                  enterKeyHint="next"
                  min={0}
                  max={GRADE_MAX}
                  step={0.25}
                  placeholder="–"
                  className="h-12 w-20 bg-background text-center text-lg font-semibold"
                  value={value}
                  onFocus={() => setActiveId(student.id)}
                  onChange={(event) => {
                    const next = event.target.value
                    setDrafts((current) => {
                      if (next === (saved ?? "")) {
                        const rest = { ...current }
                        delete rest[student.id]
                        return rest
                      }
                      return { ...current, [student.id]: next }
                    })
                  }}
                  onKeyDown={(event) => onKeyDown(event, student.id)}
                />
                {saved !== undefined && !inputsLocked ? (
                  <Button type="button" variant="ghost" className="min-h-12 px-3" disabled={busy} aria-label={`Effacer la note de ${fullName}`} onClick={() => rowMutation.mutate({ studentId: student.id, score: null })}>
                    Effacer
                  </Button>
                ) : null}
                {saved === undefined && !inputsLocked ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="ghost" size="icon" className="h-12 w-12" disabled={busy} aria-label={`Absent ou dispensé : ${fullName}`}>
                        <MoreVertical className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem className="min-h-12" onSelect={() => statusMutation.mutate({ studentId: student.id, status: "absent" })}>Absent</DropdownMenuItem>
                      <DropdownMenuItem className="min-h-12" onSelect={() => statusMutation.mutate({ studentId: student.id, status: "exempt" })}>Dispensé</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>              )}
              {retained !== null ? (
                <p className="w-full text-sm font-semibold tabular-nums" data-testid={`retained-${student.id}`}>
                  → {formatScoreFr(retained)} <span className="font-normal text-muted-foreground">retenu</span>
                </p>
              ) : null}
              {invalid ? <p className="w-full text-xs text-destructive">Note entre 0 et {GRADE_MAX}.</p> : null}
            </div>
          })}
        </div>
      </div>

      {!inputsLocked ? (
        <DialogFooter className="flex-col gap-2 border-t bg-background px-5 py-3 sm:flex-col sm:space-x-0 sm:px-6">
          <div className="grid grid-cols-[auto_1fr] gap-3">
            <Button type="button" variant="outline" className="min-h-12 gap-1 px-4 text-sm" onClick={() => focusStep(-1)}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />Précédent
            </Button>
            {pendingEntries.length > 0 ? (
              <Button type="button" className="min-h-12 text-sm font-semibold" disabled={busy} onClick={() => bulkMutation.mutate(pendingEntries)}>
                {bulkMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {`Enregistrer ${pendingEntries.length} note${pendingEntries.length > 1 ? "s" : ""}`}
              </Button>
            ) : (
              <Button type="button" className="min-h-12 gap-1 text-sm font-semibold" onClick={() => (isLastStudent ? finish() : focusStep(1))}>
                {isLastStudent ? "Terminer" : <>Suivant<ChevronRight className="h-4 w-4" aria-hidden="true" /></>}
              </Button>
            )}
          </div>
          <p className="text-center text-xs text-muted-foreground">Entrée = {studentLabels.singularLower} suivant · enregistrez ensuite les notes saisies</p>
        </DialogFooter>
      ) : <div />}
    </DialogContent>
    </Dialog>

    <AlertDialog open={confirmLeave} onOpenChange={setConfirmLeave}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Quitter sans enregistrer ?</AlertDialogTitle>
          <AlertDialogDescription>{counts.dirty} note{counts.dirty > 1 ? "s" : ""} modifiée{counts.dirty > 1 ? "s" : ""} ne {counts.dirty > 1 ? "sont" : "est"} pas encore enregistrée{counts.dirty > 1 ? "s" : ""}.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-12">Continuer la saisie</AlertDialogCancel>
          <AlertDialogAction className="min-h-12" onClick={() => onOpenChange(false)}>Quitter sans enregistrer</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer « {evaluation.label} » ?</AlertDialogTitle>
          <AlertDialogDescription>
            Cette évaluation ne sera plus prise en compte dans le calcul des moyennes.
            {evaluation.grades.length > 0
              ? ` Les ${evaluation.grades.length} note(s) déjà saisie(s) seront supprimées et les moyennes recalculées.`
              : " Aucune note n’a été saisie."}
            {" "}Cette action est définitive.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-12">Annuler</AlertDialogCancel>
          <Button type="button" variant="destructive" className="min-h-12" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate()}>
            {deleteMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Supprimer l’évaluation
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    {editOpen ? <EditEvaluationDialog evaluation={evaluation} classId={classId} gradingPeriodId={gradingPeriodId} onClose={() => setEditOpen(false)} /> : null}
  </>
}

function EditEvaluationDialog({ evaluation, classId, gradingPeriodId, onClose }: { evaluation: EvaluationWithGrades; classId: string; gradingPeriodId: string; onClose: () => void }) {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [label, setLabel] = useState(evaluation.label)
  const [coefficient, setCoefficient] = useState(String(evaluation.coefficient))
  const [evaluationDate, setEvaluationDate] = useState(evaluation.evaluationDate ?? "")
  const parsedCoefficient = Number(coefficient.replace(",", "."))
  const payload = {
    ...(label.trim() !== evaluation.label ? { label: label.trim() } : {}),
    ...(parsedCoefficient !== evaluation.coefficient ? { coefficient: parsedCoefficient } : {}),
    ...(evaluationDate !== (evaluation.evaluationDate ?? "") ? { evaluationDate } : {}),
  }
  const valid = label.trim() !== "" && Number.isFinite(parsedCoefficient) && parsedCoefficient > 0 && isCivilDate(evaluationDate)
  const changed = Object.keys(payload).length > 0
  const mutation = useMutation({
    mutationFn: () => updateEvaluation(evaluation.id, payload),
    onSuccess: async () => {
      await invalidateAcademicReportScope(queryClient, classId, gradingPeriodId)
      toast({ title: "Évaluation modifiée", description: payload.coefficient !== undefined ? "Les moyennes ont été recalculées." : undefined })
      onClose()
    },
    onError: (error) => toast({ title: "Modification impossible", description: errorMessage(error), variant: "destructive" }),
  })
  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-md overflow-y-auto rounded-lg sm:w-full">
      <DialogHeader>
        <DialogTitle>Modifier l’évaluation</DialogTitle>
        <DialogDescription>Les notes déjà saisies sont conservées.</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="space-y-2"><Label htmlFor="edit-evaluation-label">Libellé</Label><Input id="edit-evaluation-label" className="min-h-12" value={label} onChange={(event) => setLabel(event.target.value)} /></div>
        <div className="space-y-2">
          <Label htmlFor="edit-evaluation-coefficient">Coefficient de cette évaluation</Label>
          <Input id="edit-evaluation-coefficient" className="min-h-12" type="number" inputMode="decimal" min={0.25} step={0.25} value={coefficient} onChange={(event) => setCoefficient(event.target.value)} />
          {payload.coefficient !== undefined ? <p className="text-xs text-muted-foreground">Les moyennes des {studentLabels.pluralLower} déjà notés seront recalculées.</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-evaluation-date">Date de l’évaluation</Label>
          <Input id="edit-evaluation-date" className="min-h-12" type="date" value={evaluationDate} onChange={(event) => setEvaluationDate(event.target.value)} />
          {payload.evaluationDate !== undefined && evaluation.startTime ? <p className="text-xs text-muted-foreground">Si la nouvelle date tombe un autre jour, le créneau de l’emploi du temps est retiré.</p> : null}
        </div>
      </div>
      <DialogFooter>
        <Button type="button" className="min-h-12" disabled={!valid || !changed || mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Enregistrer les modifications
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
