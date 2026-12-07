import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { RadioGroup } from "@/components/ui/radio-group"
import { Sheet } from "@/components/ui/sheet"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { isNetworkUnavailable, userMessageOf } from "@/shared/api/api-error"
import { describePointsAdjustment } from "@/shared/lib/grade-points"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { formatPersonName } from "@/shared/utils/person-name"
import type { StudentItem } from "@/modules/students/students.api"
import { attachGradeAdjustment, type EvaluationWithGrades, type GradeAdjustment } from "../../academic.api"
import { formatDay, pointsAmount } from "../../spontaneous-grade.logic"
import { RadioCard, SheetCard, StudentAvatar, StudentIdentity } from "./parts"
import { FooterHint, SendError, SheetFooterBar, SheetScrollArea, SpontaneousSheetContent, primaryActionClass } from "./SheetFrame"

const NOT_SENT = "Le rattachement n’a pas été enregistré. Vérifiez votre connexion et réessayez."
const NEXT = "__next__"

type Props = {
  adjustment: GradeAdjustment | null
  student: StudentItem | null
  subjectName: string
  className: string
  evaluations: EvaluationWithGrades[]
  onClose: () => void
  onAttached: () => Promise<void>
}

/**
 * Points en attente : « Rattacher les points » à une évaluation de la même classe, matière et période.
 * Points déjà rattachés : « Changer de devoir », avec en plus le prochain devoir.
 */
export function AttachPointsSheet({ adjustment, onClose, ...props }: Props) {
  return (
    <Sheet open={Boolean(adjustment)} onOpenChange={(open) => { if (!open) onClose() }}>
      <SpontaneousSheetContent
        title={adjustment?.evaluationId ? "Changer de devoir" : "Rattacher les points"}
        subtitle={[props.subjectName, props.className, adjustment?.lessonTime ?? formatDay(adjustment?.givenOn ?? null)].filter(Boolean).join(" · ")}
      >
        {adjustment ? <AttachBody key={adjustment.id} adjustment={adjustment} onClose={onClose} {...props} /> : null}
      </SpontaneousSheetContent>
    </Sheet>
  )
}

function AttachBody({ adjustment, student, evaluations, onClose, onAttached }: Omit<Props, "adjustment"> & { adjustment: GradeAdjustment }) {
  const labels = useStudentLabels()
  const { toast } = useToast()
  const changing = Boolean(adjustment.evaluationId)
  // Rien de présélectionné : le professeur choisit toujours l'évaluation lui-même.
  const [choice, setChoice] = useState(adjustment.evaluationId ?? "")
  const candidates = evaluations
    .filter((evaluation) => evaluation.type === "scheduled" && evaluation.subjectId === adjustment.subjectId)
    .sort((a, b) => (a.evaluationDate ?? "").localeCompare(b.evaluationDate ?? ""))
  const selected = candidates.find((evaluation) => evaluation.id === choice) ?? null
  const studentName = student ? formatPersonName(student) : `${labels.singular} parti`
  const points = describePointsAdjustment(adjustment.points)

  const mutation = useMutation({
    mutationFn: () => attachGradeAdjustment(adjustment.id, choice === NEXT ? null : choice, !changing),
    onSuccess: async (result) => {
      await onAttached()
      toast({
        title: result.target ? `Rattaché à « ${result.target.label} »` : "En attente du prochain devoir",
        description: result.target ? `La moyenne de l’${labels.singularLower} a été recalculée.` : undefined,
      })
      onClose()
    },
    // Rattachés ailleurs entre-temps, ou matière validée : la liste se met à jour derrière le message.
    onError: () => void onAttached(),
  })
  const notSent = mutation.isError && isNetworkUnavailable(mutation.error)
  const sendError = !mutation.isError ? null : notSent ? NOT_SENT : userMessageOf(mutation.error, NOT_SENT)
  const unchanged = changing && choice === adjustment.evaluationId
  const ready = choice === NEXT || Boolean(selected)

  return (
    <>
      <SheetScrollArea>
        <div className="space-y-2 rounded-card border bg-card p-3.5">
          <div className="flex items-center gap-3">
            {student ? <StudentAvatar student={student} /> : null}
            <StudentIdentity name={studentName} matricule={student?.matricule} />
            <span className={cn("shrink-0 text-xl font-extrabold tabular-nums", adjustment.points > 0 ? "text-success-soft-foreground" : "text-danger-strong")}>{points.text}</span>
          </div>
          {changing ? null : <p className="inline-block rounded-full bg-warning-soft px-3 py-1 text-[0.8125rem] font-bold text-warning-strong">À rattacher</p>}
        </div>
        <SheetCard titleId="attach-evaluation-title" title="Évaluation">
          {candidates.length === 0 && !changing ? (
            <div className="py-3 text-center">
              <p className="text-sm font-bold">Aucune évaluation pour le moment</p>
              <p className="text-[0.8125rem] text-muted-foreground">Programmez un devoir dans cette matière : vous pourrez ensuite y rattacher ces points.</p>
            </div>
          ) : (
            <RadioGroup aria-labelledby="attach-evaluation-title" value={choice} onValueChange={(value) => { setChoice(value); mutation.reset() }}>
              {changing ? (
                <RadioCard
                  id="attach-next"
                  value={NEXT}
                  checked={choice === NEXT}
                  title="Prochain devoir"
                  description={`Premier devoir daté du ${formatDay(adjustment.givenOn)} ou après ; en attente s’il n’y en a pas.`}
                />
              ) : null}
              {candidates.map((evaluation) => (
                <RadioCard
                  key={evaluation.id}
                  id={`attach-${evaluation.id}`}
                  value={evaluation.id}
                  checked={choice === evaluation.id}
                  title={evaluation.label}
                  description={evaluation.evaluationDate ? `du ${formatDay(evaluation.evaluationDate)}` : "sans date"}
                />
              ))}
            </RadioGroup>
          )}
          <p className="text-[0.8125rem] text-muted-foreground">Ajoutés à la note du devoir ou retirés, sans dépasser 0 ni 20.</p>
        </SheetCard>
      </SheetScrollArea>
      <SheetFooterBar>
        {sendError ? <SendError message={sendError} /> : (
          <FooterHint
            reason={ready || candidates.length === 0 ? null : "Choisissez l’évaluation."}
            reminder={`${studentName} · ${selected?.label ?? (choice === NEXT ? "prochain devoir" : adjustment.reason)}`}
          />
        )}
        <Button type="button" className={primaryActionClass} disabled={!ready || unchanged || mutation.isPending} aria-busy={mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? <><Loader2 className="animate-spin" aria-hidden="true" />Enregistrement…</>
            : notSent ? "Réessayer"
              : changing ? "Enregistrer le rattachement" : `Rattacher ${pointsAmount(adjustment.points)}`}
        </Button>
      </SheetFooterBar>
    </>
  )
}
