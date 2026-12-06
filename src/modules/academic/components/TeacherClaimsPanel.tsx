import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, ChevronRight, Loader2, MessageSquareWarning, ShieldCheck } from "lucide-react"
import { useSearchParams } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import {
  getTeacherReportCardClaimDetail, listTeacherReportCardClaims, respondToTeacherReportCardClaim, TEACHER_CLAIMS_QUERY_KEY,
  type TeacherClaimEvaluation, type TeacherReportCardClaim,
} from "../academic.api"
import { invalidateAcademicReportScope } from "../academic-report-cache"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type Outcome = "corrected" | "grade_maintained"

const OUTCOMES: Array<{ value: Outcome; title: string; description: string; icon: typeof CheckCircle2 }> = [
  { value: "corrected", title: "J’ai corrigé la note", description: "La note a été modifiée dans l’onglet Évaluations.", icon: CheckCircle2 },
  { value: "grade_maintained", title: "La note est juste", description: "Vous l’avez vérifiée : elle ne change pas.", icon: ShieldCheck },
]

/** Feuille de réponse : le professeur dit ce qu'il a fait, ses moyennes sont revalidées. */
function ClaimResponseSheet({ claim, onClose }: { claim: TeacherReportCardClaim | null; onClose: () => void }) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const isMobile = !useMediaQuery("(min-width: 640px)", true)
  const [outcome, setOutcome] = useState<Outcome>("corrected")
  const [comment, setComment] = useState("")
  const [attempted, setAttempted] = useState(false)
  const trimmed = comment.trim()
  const commentMissing = outcome === "grade_maintained" && trimmed.length < 10

  const mutation = useMutation({
    mutationFn: (target: TeacherReportCardClaim) =>
      respondToTeacherReportCardClaim(target.id, { outcome, comment: trimmed || undefined }),
    onSuccess: async (_result, target) => {
      await queryClient.invalidateQueries({ queryKey: TEACHER_CLAIMS_QUERY_KEY })
      await queryClient.invalidateQueries({ queryKey: ["academic", "teacher-context"] })
      await queryClient.invalidateQueries({ queryKey: ["teacher", "notifications"] })
      await invalidateAcademicReportScope(queryClient, target.classId, target.gradingPeriodId)
      toast({ title: "Réponse envoyée à la direction", description: `Les moyennes de ${target.subjectName} sont revalidées.` })
      onClose()
    },
    onError: (error) => toast({ title: "Réponse impossible", description: userMessageOf(error), variant: "destructive" }),
  })

  return <Sheet open={Boolean(claim)} onOpenChange={(open) => { if (!open) onClose() }}>
    <SheetContent side={isMobile ? "bottom" : "right"}
      className={cn("flex flex-col gap-0 p-0 [&>button]:min-h-12 [&>button]:min-w-12", isMobile ? "max-h-[92dvh] rounded-t-2xl" : "w-full sm:max-w-md")}>
      <SheetHeader className="px-5 pb-3 pr-16 pt-5 text-left">
        <SheetTitle>Répondre à la direction</SheetTitle>
        <SheetDescription>{claim ? `${claim.subjectName} · ${claim.className} · ${claim.periodLabel}` : null}</SheetDescription>
      </SheetHeader>
      {claim ? <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-4">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Qu’avez-vous fait ?</legend>
          {OUTCOMES.map((item) => {
            const Icon = item.icon
            const selected = outcome === item.value
            return <Button key={item.value} type="button" variant="outline" aria-pressed={selected}
              className={cn("h-auto min-h-16 w-full justify-start gap-3 whitespace-normal px-4 py-3 text-left font-normal hover:translate-y-0 active:translate-y-0",
                selected && "border-primary bg-blue-50 hover:bg-blue-50 dark:bg-blue-950/40")}
              onClick={() => { setOutcome(item.value); setAttempted(false) }}>
              <Icon className={cn("h-5 w-5 shrink-0", selected ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
              <span className="min-w-0"><span className="block font-medium">{item.title}</span>
                <span className="block text-sm text-muted-foreground">{item.description}</span></span>
            </Button>
          })}
        </fieldset>
        <div className="space-y-2">
          <Label htmlFor="claim-response-comment">{outcome === "grade_maintained" ? "Pourquoi la note est juste" : "Commentaire (facultatif)"}</Label>
          <Textarea id="claim-response-comment" rows={4} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)}
            placeholder={outcome === "grade_maintained" ? "Ex. : copie revue, le barème a bien été appliqué." : "Ex. : erreur de saisie, 8 au lieu de 18."}
            aria-invalid={attempted && commentMissing ? true : undefined}
            aria-describedby={attempted && commentMissing ? "claim-response-error" : "claim-response-help"} />
          {attempted && commentMissing
            ? <p id="claim-response-error" className="text-sm text-destructive">Expliquez en au moins 10 caractères pourquoi la note est maintenue.</p>
            : <p id="claim-response-help" className="text-xs text-muted-foreground">La direction lira votre réponse.</p>}
        </div>
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">En envoyant, les moyennes de {claim.subjectName} en {claim.className} sont revalidées. Toutes les notes doivent être saisies.</p>
      </div> : null}
      <SheetFooter className="flex-row gap-2 border-t bg-background px-5 py-4">
        <Button type="button" variant="outline" className="min-h-12 flex-1" onClick={onClose}>Plus tard</Button>
        <Button type="button" className="min-h-12 flex-1" disabled={mutation.isPending || !claim} onClick={() => {
          setAttempted(true)
          if (claim && !commentMissing) mutation.mutate(claim)
        }}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Envoyer ma réponse</Button>
      </SheetFooter>
    </SheetContent>
  </Sheet>
}

const formatDay = (value: string | null) => value ? new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : null
const formatNumber = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",")
const formatScore = (evaluation: TeacherClaimEvaluation) =>
  evaluation.score === null ? "Pas de note" : `${formatNumber(evaluation.score)}/${formatNumber(evaluation.maxScore ?? 20)}`

/** Fenêtre de détail : tout ce qu'il faut pour vérifier la note sans quitter l'écran. */
function ClaimDetailDialog({ claim, onClose, onRespond, onShowNotes, notesShown }: {
  claim: TeacherReportCardClaim | null
  onClose: () => void
  onRespond: (claim: TeacherReportCardClaim) => void
  onShowNotes: (claim: TeacherReportCardClaim) => void
  notesShown: boolean
}) {
  const studentLabels = useStudentLabels()
  const detailQuery = useQuery({
    queryKey: ["academic", "teacher-claim", claim?.id],
    queryFn: () => getTeacherReportCardClaimDetail(claim!.id),
    enabled: Boolean(claim),
  })
  const evaluations = detailQuery.data?.evaluations ?? []
  const adjustments = detailQuery.data?.adjustments ?? []
  const forStudent = Boolean(claim?.studentId)
  return <Dialog open={Boolean(claim)} onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg flex-col gap-0 overflow-hidden p-0 [&>button]:min-h-12 [&>button]:min-w-12">
      <DialogHeader className="px-5 pb-3 pr-16 pt-5 text-left">
        <DialogTitle>Correction demandée</DialogTitle>
        <DialogDescription>{claim ? `${claim.subjectName} · ${claim.className} · ${claim.periodLabel}` : null}</DialogDescription>
      </DialogHeader>
      {claim ? <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{studentLabels.singular}</dt><dd className="font-medium">{claim.studentName ?? "Toute la classe"}</dd>
          <dt className="text-muted-foreground">Signalée le</dt><dd>{formatDay(claim.createdAt)}{claim.requestedByName ? ` par ${claim.requestedByName}` : ""}</dd>
          {claim.decidedAt ? <><dt className="text-muted-foreground">Envoyée le</dt><dd>{formatDay(claim.decidedAt)}</dd></> : null}
        </dl>
        <section aria-labelledby="claim-dialog-reason" className="space-y-2">
          <h3 id="claim-dialog-reason" className="text-sm font-semibold">Motif de la réclamation</h3>
          <blockquote className="whitespace-pre-wrap break-words rounded-lg bg-muted/50 px-4 py-3 text-sm">{claim.reason}</blockquote>
          {claim.decisionReason && claim.decisionReason !== claim.reason
            ? <p className="whitespace-pre-wrap break-words text-sm"><span className="font-medium">Message de la direction : </span>{claim.decisionReason}</p> : null}
        </section>
        <section aria-labelledby="claim-dialog-evals" className="space-y-2">
          <h3 id="claim-dialog-evals" className="text-sm font-semibold">{forStudent ? `Notes de ${claim.studentName} en ${claim.subjectName}` : `Évaluations de ${claim.subjectName}`}</h3>
          {detailQuery.isPending ? <div className="space-y-2" aria-label="Chargement des notes"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
            : detailQuery.isError ? <p className="text-sm text-destructive">Impossible de charger les notes.{" "}
              <Button type="button" variant="link" className="min-h-12 p-0" onClick={() => void detailQuery.refetch()}>Réessayer</Button></p>
              : evaluations.length === 0 ? <p className="text-sm text-muted-foreground">Aucune évaluation enregistrée sur cette période.</p>
                : <ul className="divide-y rounded-lg border">
                  {evaluations.map((evaluation) => <li key={evaluation.id} className="flex items-start justify-between gap-3 px-3 py-3">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{evaluation.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[formatDay(evaluation.evaluationDate), `coef. ${formatNumber(evaluation.coefficient)}`,
                          evaluation.classAverage === null ? null : `moyenne de la classe ${formatNumber(evaluation.classAverage)}/20`].filter(Boolean).join(" · ")}
                      </span>
                      {evaluation.comment ? <span className="block text-xs text-muted-foreground">« {evaluation.comment} »</span> : null}
                    </span>
                    {forStudent ? <span className={cn("shrink-0 text-right font-semibold tabular-nums", evaluation.score === null && "text-sm font-normal text-amber-700 dark:text-amber-300")}>{formatScore(evaluation)}</span>
                      : <span className="shrink-0 text-right text-xs text-muted-foreground">{evaluation.gradedCount} note{evaluation.gradedCount > 1 ? "s" : ""}</span>}
                  </li>)}
                </ul>}
          {adjustments.length > 0 ? <ul className="space-y-1 text-sm">
            {adjustments.map((adjustment) => <li key={adjustment.id}>
              <span className="font-medium tabular-nums">{adjustment.points > 0 ? "+" : ""}{formatNumber(adjustment.points)} pt{Math.abs(adjustment.points) > 1 ? "s" : ""}</span> (bonus / malus) : {adjustment.reason}
            </li>)}
          </ul> : null}
        </section>
      </div> : null}
      <DialogFooter className="flex-col gap-2 border-t bg-background px-5 py-4 sm:flex-row">
        {claim && !notesShown ? <Button type="button" variant="outline" className="min-h-12 sm:flex-1" onClick={() => onShowNotes(claim)}>Voir les notes de la classe</Button> : null}
        <Button type="button" className="min-h-12 sm:flex-1" onClick={() => claim && onRespond(claim)}>Répondre</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}

/**
 * Réclamations de bulletin confiées au professeur, en tête de Notes : motif, élève concerné,
 * accès direct aux notes de la classe et réponse en deux gestes.
 */
export function TeacherClaimsPanel() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [responding, setResponding] = useState<TeacherReportCardClaim | null>(null)
  const [viewing, setViewing] = useState<TeacherReportCardClaim | null>(null)
  const claimsQuery = useQuery({ queryKey: TEACHER_CLAIMS_QUERY_KEY, queryFn: listTeacherReportCardClaims, refetchOnWindowFocus: "always" })
  const claims = claimsQuery.data ?? []
  if (!claims.length) return null
  const targetedId = searchParams.get("claimId")
  const currentClassId = searchParams.get("classId")
  const currentPeriodId = searchParams.get("gradingPeriodId")

  const showNotes = (claim: TeacherReportCardClaim) => setSearchParams((current) => {
    const next = new URLSearchParams(current)
    next.set("tab", "evaluations")
    next.set("classId", claim.classId)
    next.set("gradingPeriodId", claim.gradingPeriodId)
    next.set("claimId", claim.id)
    return next
  })

  return <section aria-labelledby="teacher-claims-title" className="space-y-2">
    <h2 id="teacher-claims-title" className="flex items-center gap-2 text-base font-semibold">
      <MessageSquareWarning className="h-5 w-5 text-amber-600" aria-hidden="true" />
      {claims.length === 1 ? "Correction demandée par la direction" : `${claims.length} corrections demandées par la direction`}
    </h2>
    <ul className="space-y-2">
      {claims.map((claim) => {
        const focused = claim.id === targetedId
        const notesShown = claim.classId === currentClassId && claim.gradingPeriodId === currentPeriodId
        return <li key={claim.id} className={cn("rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/40",
          focused && "ring-2 ring-amber-400")}>
          <Button type="button" variant="ghost" aria-label={`Voir le détail de la correction ${claim.subjectName}, ${claim.studentName ?? "toute la classe"}`}
            className="-m-1 h-auto w-[calc(100%+0.5rem)] min-h-12 justify-between gap-3 whitespace-normal p-1 text-left font-normal hover:bg-amber-100/60 hover:translate-y-0 active:translate-y-0 dark:hover:bg-amber-900/30"
            onClick={() => setViewing(claim)}>
            <span className="min-w-0">
              <span className="block font-medium text-amber-950 dark:text-amber-50">{claim.subjectName} · {claim.className}</span>
              <span className="block text-sm text-amber-900 dark:text-amber-100">{claim.studentName ?? "Toute la classe"} · {claim.periodLabel}</span>
              <span className="mt-2 block line-clamp-2 break-words text-sm text-amber-950 dark:text-amber-50">{claim.reason}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-amber-900 dark:text-amber-100" aria-hidden="true" />
          </Button>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            {notesShown ? null : <Button type="button" variant="outline" className="min-h-12 bg-background sm:flex-1" onClick={() => showNotes(claim)}>
              Voir les notes de la classe
            </Button>}
            <Button type="button" className="min-h-12 sm:flex-1" onClick={() => setResponding(claim)}>Répondre</Button>
          </div>
        </li>
      })}
    </ul>
    <ClaimDetailDialog claim={viewing} onClose={() => setViewing(null)}
      notesShown={Boolean(viewing && viewing.classId === currentClassId && viewing.gradingPeriodId === currentPeriodId)}
      onShowNotes={(target) => { setViewing(null); showNotes(target) }}
      onRespond={(target) => { setViewing(null); setResponding(target) }} />
    <ClaimResponseSheet key={responding?.id ?? "none"} claim={responding} onClose={() => setResponding(null)} />
  </section>
}
