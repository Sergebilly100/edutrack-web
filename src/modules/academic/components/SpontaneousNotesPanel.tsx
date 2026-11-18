import { useMemo, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowUpDown, CalendarClock, Link2, Loader2, Lock, Trash2, Undo2 } from "lucide-react"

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
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/shared/components/EmptyState"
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
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : undefined)

/**
 * Notes spontanées de la classe (onglet Évaluations) : les bonus / malus en attente d'un devoir
 * passent en premier, car ils bloquent le calcul des moyennes.
 */
export function SpontaneousNotesPanel({ classId, gradingPeriodId, evaluations, adjustments, subjects, students, isSubjectClosed }: Props) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [showAll, setShowAll] = useState(false)
  const [attaching, setAttaching] = useState<GradeAdjustment | null>(null)
  const [removing, setRemoving] = useState<NoteRow | null>(null)

  const nameOf = useMemo(() => {
    const names = new Map(students.map((student) => [student.id, formatPersonName({ lastName: student.lastName, firstName: student.firstName })]))
    return (studentId: string) => names.get(studentId) ?? "Élève parti"
  }, [students])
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
  const visibleOthers = showAll ? others : others.slice(0, 5)

  const invalidate = () => invalidateAcademicReportScope(queryClient, classId, gradingPeriodId)
  const removeMutation = useMutation({
    mutationFn: async (row: NoteRow) => {
      if (row.kind === "bonus") await cancelGradeAdjustment(row.id)
      else await deleteEvaluation(row.id)
    },
    onSuccess: async (_result, row) => {
      await invalidate()
      setRemoving(null)
      toast({ title: row.kind === "bonus" ? "Bonus / malus annulé" : "Note spontanée supprimée", description: "La moyenne de l’élève a été recalculée." })
    },
    onError: (error) => toast({ title: "Suppression impossible", description: errorMessage(error), variant: "destructive" }),
  })

  return (
    <section aria-labelledby="spontaneous-notes-title" className="space-y-4 rounded-lg border bg-card p-3 shadow-sm md:p-5" data-tour="notes-spontaneous">
      <div className="flex gap-2 border-b pb-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted"><ArrowUpDown className="h-4 w-4" aria-hidden="true" /></span>
        <div className="min-w-0 space-y-1">
          <h2 id="spontaneous-notes-title" className="flex flex-wrap items-center gap-2 font-semibold">
            Notes spontanées
            {pending.length > 0 ? <StatusBadge tone="warning">{pending.length} en attente</StatusBadge> : null}
          </h2>
          <p className="text-xs text-muted-foreground">Elles se donnent depuis la carte du cours. Un bonus / malus compte sur la note d’un devoir ; une note sur 20 compte comme un devoir.</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="none"
          classNameRendu="py-2"
          title="Aucune note spontanée"
          description="Pendant un cours, ouvrez la carte du cours dans votre emploi du temps puis « Note spontanée »."
        />
      ) : null}

      {pending.length > 0 ? (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:bg-amber-950/30">
          <p className="text-sm font-medium text-amber-900 dark:text-amber-200">En attente d’un devoir</p>
          <p className="text-xs text-amber-900/80 dark:text-amber-200/80">Ils s’appliqueront au prochain devoir que vous programmerez. Rattachez-les ou annulez-les avant de calculer les moyennes.</p>
          <ul className="space-y-2">
            {pending.map((row) => (
              <NoteItem
                key={`${row.kind}-${row.id}-${row.studentId}`}
                row={row}
                studentName={nameOf(row.studentId)}
                subjectName={subjectName.get(row.subjectId) ?? null}
                context="Prochain devoir"
                locked={isSubjectClosed(row.subjectId)}
                onAttach={row.kind === "bonus" ? () => setAttaching(row.adjustment) : undefined}
                onRemove={() => setRemoving(row)}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {others.length > 0 ? (
        <ul className="space-y-2">
          {visibleOthers.map((row) => {
            const status = row.kind === "bonus" ? adjustmentStatus(row.adjustment) : null
            const context = row.kind === "grade" ? `Note sur 20 · coef. ${formatScoreFr(row.evaluation.coefficient)}`
              : status === "average" ? "Ancienne note, comptée sur la moyenne"
                : `Sur « ${evaluationLabel.get(row.adjustment.evaluationId ?? "") ?? "devoir"} »`
            return (
              <NoteItem
                key={`${row.kind}-${row.id}-${row.studentId}`}
                row={row}
                studentName={nameOf(row.studentId)}
                subjectName={subjectName.get(row.subjectId) ?? null}
                context={context}
                locked={status === "average" || isSubjectClosed(row.subjectId)}
                onAttach={row.kind === "bonus" && status === "applied" ? () => setAttaching(row.adjustment) : undefined}
                onRemove={() => setRemoving(row)}
              />
            )
          })}
        </ul>
      ) : null}
      {others.length > 5 ? (
        <Button type="button" variant="ghost" className="min-h-12 w-full" onClick={() => setShowAll((value) => !value)}>
          {showAll ? "Afficher moins" : `Afficher les ${others.length} notes spontanées`}
        </Button>
      ) : null}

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
              La moyenne de l’élève sera recalculée. L’action reste inscrite dans le journal des notes.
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

function NoteItem({ row, studentName, subjectName, context, locked, onAttach, onRemove }: {
  row: NoteRow
  studentName: string
  subjectName: string | null
  context: string
  locked: boolean
  onAttach?: () => void
  onRemove: () => void
}) {
  const points = row.kind === "bonus" ? describePointsAdjustment(row.adjustment.points) : null
  return (
    <li className="rounded-lg border bg-background p-3">
      <div className="flex items-start gap-3">
        <span className={cn(
          "flex h-10 min-w-[3.5rem] shrink-0 items-center justify-center rounded-md px-2 text-sm font-semibold tabular-nums",
          points ? cn("bg-muted", statusToneText[points.tone]) : "bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200",
        )}>
          {points ? points.text : `${formatScoreFr(row.kind === "grade" ? row.score : 0)}/20`}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{studentName}</p>
          <p className="text-xs text-muted-foreground">
            {formatDay(row.date)}{subjectName ? ` · ${subjectName}` : ""} · {context}
          </p>
          {row.reason ? <p className="mt-1 break-words text-sm">{row.reason}</p> : null}
        </div>
      </div>
      {locked ? (
        <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" aria-hidden="true" />Ne se modifie plus</p>
      ) : (
        <div className="mt-2 grid gap-2 sm:flex sm:flex-wrap">
          {onAttach ? (
            <Button type="button" variant="outline" className="min-h-12 w-full sm:w-auto" onClick={onAttach}>
              <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />{row.kind === "bonus" && row.adjustment.evaluationId ? "Changer de devoir" : "Rattacher à un devoir"}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" className="min-h-12 w-full text-destructive sm:w-auto" onClick={onRemove}>
            {row.kind === "bonus" ? <Undo2 className="mr-2 h-4 w-4" aria-hidden="true" /> : <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />}
            {row.kind === "bonus" ? "Annuler" : "Supprimer"}
          </Button>
        </div>
      )}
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
        description: result.target ? "La moyenne de l’élève a été recalculée." : undefined,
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
