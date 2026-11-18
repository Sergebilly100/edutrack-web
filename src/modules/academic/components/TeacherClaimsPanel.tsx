import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, Loader2, MessageSquareWarning, ShieldCheck } from "lucide-react"
import { useSearchParams } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import {
  listTeacherReportCardClaims, respondToTeacherReportCardClaim, TEACHER_CLAIMS_QUERY_KEY, type TeacherReportCardClaim,
} from "../academic.api"
import { invalidateAcademicReportScope } from "../academic-report-cache"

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
    onError: (error) => toast({ title: "Réponse impossible", description: error instanceof Error ? error.message : undefined, variant: "destructive" }),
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

/**
 * Réclamations de bulletin confiées au professeur, en tête de Notes : motif, élève concerné,
 * accès direct aux notes de la classe et réponse en deux gestes.
 */
export function TeacherClaimsPanel() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [responding, setResponding] = useState<TeacherReportCardClaim | null>(null)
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
          <p className="font-medium text-amber-950 dark:text-amber-50">{claim.subjectName} · {claim.className}</p>
          <p className="text-sm text-amber-900 dark:text-amber-100">{claim.studentName ?? "Toute la classe"} · {claim.periodLabel}</p>
          <blockquote className="mt-2 whitespace-pre-wrap break-words border-t border-amber-200 pt-2 text-sm text-amber-950 dark:border-amber-900/50 dark:text-amber-50">
            {claim.reason}
          </blockquote>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            {notesShown ? null : <Button type="button" variant="outline" className="min-h-12 bg-background sm:flex-1" onClick={() => showNotes(claim)}>
              Voir les notes de la classe
            </Button>}
            <Button type="button" className="min-h-12 sm:flex-1" onClick={() => setResponding(claim)}>Répondre</Button>
          </div>
        </li>
      })}
    </ul>
    <ClaimResponseSheet key={responding?.id ?? "none"} claim={responding} onClose={() => setResponding(null)} />
  </section>
}
