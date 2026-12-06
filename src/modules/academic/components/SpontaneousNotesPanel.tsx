import { useMemo, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CalendarClock, ChevronRight, Link2, Loader2, Lock, Trash2, Undo2 } from "lucide-react"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { describePointsAdjustment, formatScoreFr } from "@/shared/lib/grade-points"
import { statusToneText } from "@/shared/utils/status-tone"
import { formatPersonName } from "@/shared/utils/person-name"
import type { StudentItem } from "@/modules/students/students.api"
import {
  attachGradeAdjustment,
  cancelGradeAdjustment,
  deleteEvaluation,
  type EvaluationWithGrades,
  type GradeAdjustment,
} from "../academic.api"
import { invalidateAcademicReportScope } from "../academic-report-cache"
import { adjustmentStatus } from "../spontaneous-grade.logic"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type Props = {
  classId: string
  gradingPeriodId: string
  evaluations: EvaluationWithGrades[]
  adjustments: GradeAdjustment[]
  subjects: Array<{ id: string; name: string }>
  students: StudentItem[]
  isSubjectClosed: (subjectId: string | null | undefined) => boolean
}

type NoteRow =
  | { kind: "bonus"; id: string; date: string; studentId: string; subjectId: string; reason: string; adjustment: GradeAdjustment }
  | { kind: "grade"; id: string; date: string; studentId: string; subjectId: string; reason: string; evaluation: EvaluationWithGrades; score: number; maxScore: number }

const formatDay = (value: string | null) =>
  value ? new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" }).format(new Date(`${value}T00:00:00`)) : ""
const formatFullDay = (value: string) =>
  value ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${value}T00:00:00`)) : "–"
const errorMessage = (error: unknown) => (userMessageOf(error))

/**
 * Notes spontanées de la classe (onglet Évaluations) : les bonus / malus en attente d'un devoir
 * passent en premier, car ils bloquent le calcul des moyennes.
 */
export function SpontaneousNotesPanel({ classId, gradingPeriodId, evaluations, adjustments, subjects, students, isSubjectClosed }: Props) {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [showAll, setShowAll] = useState(false)
  const [attaching, setAttaching] = useState<GradeAdjustment | null>(null)
  const [removing, setRemoving] = useState<NoteRow | null>(null)
  const [detail, setDetail] = useState<NoteRow | null>(null)

  const nameOf = useMemo(() => {
    const names = new Map(students.map((student) => [student.id, formatPersonName({ lastName: student.lastName, firstName: student.firstName })]))
    return (studentId: string) => names.get(studentId) ?? `${studentLabels.singular} parti`
  }, [students, studentLabels])
  const evaluationLabel = useMemo(() => new Map(evaluations.map((evaluation) => [evaluation.id, evaluation.label])), [evaluations])
  const subjectName = useMemo(() => new Map(subjects.map((subject) => [subject.id, subject.name])), [subjects])

  const rows: NoteRow[] = useMemo(() => [
    ...adjustments.map((adjustment): NoteRow => ({
      kind: "bonus", id: adjustment.id, date: adjustment.givenOn, studentId: adjustment.studentId,
      subjectId: adjustment.subjectId, reason: adjustment.reason, adjustment,
    })),
    ...evaluations.filter((evaluation) => evaluation.type === "spontaneous").flatMap((evaluation) =>
      evaluation.grades.map((grade): NoteRow => ({
        kind: "grade", id: evaluation.id, date: evaluation.evaluationDate ?? "", studentId: grade.studentId,
        subjectId: evaluation.subjectId ?? "", reason: grade.comment ?? "", evaluation, score: grade.score, maxScore: grade.maxScore,
      }))),
  ].sort((a, b) => b.date.localeCompare(a.date)), [adjustments, evaluations])

  const pending = rows.filter((row) => row.kind === "bonus" && adjustmentStatus(row.adjustment) === "pending")
  const others = rows.filter((row) => !pending.includes(row))
  const visibleOthers = showAll ? others : others.slice(0, 4)

  const invalidate = () => invalidateAcademicReportScope(queryClient, classId, gradingPeriodId)
  const removeMutation = useMutation({
    mutationFn: async (row: NoteRow) => {
      if (row.kind === "bonus") await cancelGradeAdjustment(row.id)
      else await deleteEvaluation(row.id)
    },
    onSuccess: async (_result, row) => {
      await invalidate()
      setRemoving(null)
      toast({ title: row.kind === "bonus" ? "Bonus / malus annulé" : "Note spontanée supprimée", description: `La moyenne de l’${studentLabels.singularLower} a été recalculée.` })
    },
    onError: (error) => toast({ title: "Suppression impossible", description: errorMessage(error), variant: "destructive" }),
  })

  // Rien à montrer tant que le professeur n'a donné aucune note spontanée.
  if (rows.length === 0) return null

  const describe = (row: NoteRow) => {
    const status = row.kind === "bonus" ? adjustmentStatus(row.adjustment) : null
    const isPending = row.kind === "bonus" && status === "pending"
    const context = row.kind === "grade" ? `Note sur 20 · coef. ${formatScoreFr(row.evaluation.coefficient)}`
      : isPending ? "Prochain devoir"
        : status === "average" ? "Ancienne note, comptée sur la moyenne"
          : `Sur « ${evaluationLabel.get(row.adjustment.evaluationId ?? "") ?? "devoir"} »`
    return {
      context,
      locked: status === "average" || isSubjectClosed(row.subjectId),
      canAttach: row.kind === "bonus" && (isPending || status === "applied"),
    }
  }
  const detailInfo = detail ? describe(detail) : null

  return (
    <section aria-labelledby="spontaneous-notes-title" className="space-y-2" data-tour="notes-spontaneous">
      <h2 id="spontaneous-notes-title" className="flex flex-wrap items-center gap-2 text-base font-semibold tracking-tight">
        Notes spontanées
        {pending.length > 0 ? <StatusBadge tone="warning">{pending.length} en attente d’un devoir</StatusBadge> : null}
      </h2>
      <ul className="divide-y overflow-hidden rounded-lg border bg-card shadow-sm">
        {[...pending, ...visibleOthers].map((row) => (
          <NoteItem key={`${row.kind}-${row.id}-${row.studentId}`} row={row} studentName={nameOf(row.studentId)} onOpen={() => setDetail(row)} />
        ))}
      </ul>
      {others.length > 4 ? (
        <Button type="button" variant="ghost" className="min-h-12 w-full text-sm" onClick={() => setShowAll((value) => !value)}>
          {showAll ? "Afficher moins" : `Afficher les ${others.length} notes spontanées`}
        </Button>
      ) : null}

      <Dialog open={Boolean(detail)} onOpenChange={(open) => { if (!open) setDetail(null) }}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-md overflow-y-auto rounded-lg">
          {detail && detailInfo ? (
            <>
              <DialogHeader className="text-left">
                <DialogTitle>{nameOf(detail.studentId)}</DialogTitle>
                <DialogDescription>
                  {detail.kind === "bonus"
                    ? <span className={cn("font-semibold", statusToneText[describePointsAdjustment(detail.adjustment.points).tone])}>{describePointsAdjustment(detail.adjustment.points).text}</span>
                    : <span className="font-semibold">{formatScoreFr(detail.score)}/{detail.maxScore}</span>}
                  {" · "}{detail.kind === "bonus" ? "Bonus / malus" : "Note sur 20"}
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Date</dt><dd>{formatFullDay(detail.date)}</dd>
                {subjectName.get(detail.subjectId) ? <><dt className="text-muted-foreground">Matière</dt><dd>{subjectName.get(detail.subjectId)}</dd></> : null}
                <dt className="text-muted-foreground">Compte sur</dt><dd>{detailInfo.context}</dd>
                {detail.reason ? <><dt className="text-muted-foreground">Motif</dt><dd className="break-words">{detail.reason}</dd></> : null}
              </dl>
              {detailInfo.locked ? (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" aria-hidden="true" />Ne se modifie plus</p>
              ) : (
                <div className="grid gap-2">
                  {detailInfo.canAttach && detail.kind === "bonus" ? (
                    <Button type="button" variant="outline" className="min-h-12 w-full" onClick={() => { setAttaching(detail.adjustment); setDetail(null) }}>
                      <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />{detail.adjustment.evaluationId ? "Changer de devoir" : "Rattacher à un devoir"}
                    </Button>
                  ) : null}
                  <Button type="button" variant="ghost" className="min-h-12 w-full text-destructive" onClick={() => { setRemoving(detail); setDetail(null) }}>
                    {detail.kind === "bonus" ? <Undo2 className="mr-2 h-4 w-4" aria-hidden="true" /> : <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />}
                    {detail.kind === "bonus" ? "Annuler" : "Supprimer"}
                  </Button>
                </div>
              )}
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <AttachAdjustmentSheet
        adjustment={attaching}
        studentName={attaching ? nameOf(attaching.studentId) : ""}
        evaluations={evaluations}
        onClose={() => setAttaching(null)}
        onAttached={invalidate}
      />

      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{removing?.kind === "grade" ? "Supprimer cette note sur 20 ?" : "Annuler ce bonus / malus ?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {removing ? `${nameOf(removing.studentId)} · ${removing.kind === "grade" ? `${formatScoreFr(removing.score)}/${removing.maxScore}` : describePointsAdjustment(removing.adjustment.points).text} · ${removing.reason}. ` : ""}
              La moyenne de l’{studentLabels.singularLower} sera recalculée. L’action reste inscrite dans le journal des notes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12">Garder</AlertDialogCancel>
            <Button type="button" variant="destructive" className="min-h-12" disabled={removeMutation.isPending} onClick={() => removing && removeMutation.mutate(removing)}>
              {removeMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {removing?.kind === "grade" ? "Supprimer la note" : "Annuler le bonus / malus"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

/** Ligne essentielle : valeur, élève, date et motif. Le détail et les actions s'ouvrent au toucher. */
function NoteItem({ row, studentName, onOpen }: { row: NoteRow; studentName: string; onOpen: () => void }) {
  const points = row.kind === "bonus" ? describePointsAdjustment(row.adjustment.points) : null
  return (
    <li>
      <Button type="button" variant="ghost" className="h-auto min-h-14 w-full justify-start gap-3 whitespace-normal rounded-none px-3 py-2 text-left font-normal" onClick={onOpen}>
        <span className={cn(
          "flex h-9 min-w-[3.25rem] shrink-0 items-center justify-center rounded-md px-2 text-sm font-semibold tabular-nums",
          points ? cn("bg-muted", statusToneText[points.tone]) : "bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200",
        )}>
          {points ? points.text : `${formatScoreFr(row.kind === "grade" ? row.score : 0)}/20`}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{studentName}</span>
          <span className="block truncate text-xs text-muted-foreground">{formatDay(row.date)}{row.reason ? ` · ${row.reason}` : ""}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Button>
    </li>
  )
}

const NEXT = "__next__"

function AttachAdjustmentSheet({ adjustment, studentName, evaluations, onClose, onAttached }: {
  adjustment: GradeAdjustment | null
  studentName: string
  evaluations: EvaluationWithGrades[]
  onClose: () => void
  onAttached: () => Promise<void>
}) {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const [choice, setChoice] = useState<string>("")
  const candidates = adjustment
    ? evaluations
      .filter((evaluation) => evaluation.type === "scheduled" && evaluation.subjectId === adjustment.subjectId)
      .sort((a, b) => (b.evaluationDate ?? "").localeCompare(a.evaluationDate ?? ""))
    : []
  const selected = choice || adjustment?.evaluationId || NEXT
  const mutation = useMutation({
    mutationFn: () => attachGradeAdjustment(adjustment!.id, selected === NEXT ? null : selected),
    onSuccess: async (result) => {
      await onAttached()
      toast({
        title: result.target ? `Rattaché à « ${result.target.label} »` : "En attente du prochain devoir",
        description: result.target ? `La moyenne de l’${studentLabels.singularLower} a été recalculée.` : undefined,
      })
      setChoice("")
      onClose()
    },
    onError: (error) => toast({ title: "Rattachement impossible", description: errorMessage(error), variant: "destructive" }),
  })
  const points = adjustment ? describePointsAdjustment(adjustment.points) : null

  return (
    <Sheet open={Boolean(adjustment)} onOpenChange={(open) => { if (!open) { setChoice(""); onClose() } }}>
      <SheetContent side="bottom" className="mx-auto flex max-h-[85dvh] w-full max-w-xl flex-col gap-0 rounded-t-lg p-0 sm:bottom-4 sm:rounded-lg sm:border">
        <SheetHeader className="border-b px-4 pb-3 pt-4 text-left sm:px-6">
          <SheetTitle>Rattacher à un devoir</SheetTitle>
          <SheetDescription>
            {studentName}{points ? <> · <span className={cn("font-semibold", statusToneText[points.tone])}>{points.text}</span></> : null}
            {adjustment ? ` · ${adjustment.reason}` : ""}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <RadioGroup aria-label="Devoir concerné" value={selected} onValueChange={setChoice} className="gap-0 divide-y rounded-lg border">
            <Label htmlFor="attach-next" className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 font-normal">
              <RadioGroupItem id="attach-next" value={NEXT} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Prochain devoir</span>
                <span className="block text-xs text-muted-foreground">Premier devoir daté du {formatDay(adjustment?.givenOn ?? null)} ou après ; en attente s’il n’y en a pas.</span>
              </span>
              <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Label>
            {candidates.map((evaluation) => {
              const grade = adjustment ? evaluation.grades.find((item) => item.studentId === adjustment.studentId) : undefined
              return (
                <Label key={evaluation.id} htmlFor={`attach-${evaluation.id}`} className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 font-normal">
                  <RadioGroupItem id={`attach-${evaluation.id}`} value={evaluation.id} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{evaluation.label}</span>
                    <span className="block text-xs text-muted-foreground">{[formatDay(evaluation.evaluationDate), `coef. ${formatScoreFr(evaluation.coefficient)}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{grade ? `${formatScoreFr(grade.score)}/${grade.maxScore}` : "pas encore notée"}</span>
                </Label>
              )
            })}
          </RadioGroup>
          {candidates.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Aucun devoir programmé dans cette matière pour la période.</p> : null}
        </div>
        <div className="border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
          <Button type="button" className="min-h-12 w-full" disabled={mutation.isPending || selected === (adjustment?.evaluationId ?? NEXT)} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Enregistrement…</> : "Enregistrer le rattachement"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
