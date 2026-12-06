import { useEffect, useRef, useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { Link, useSearchParams } from "react-router-dom"
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, Search, UserRound } from "lucide-react"

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { AcademicContextFilters } from "@/shared/components/AcademicContextFilters"
import { DependentSelect } from "@/shared/components/DependentSelect"
import { EmptyState } from "@/shared/components/EmptyState"
import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { previewItems } from "@/shared/lib/preview-list"
import { PageLayout } from "@/shared/components/PageLayout"
import { ResetFiltersButton } from "@/shared/components/ResetFiltersButton"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useMediaQuery } from "@/shared/hooks/useMediaQuery"
import { currentAcademicPeriodId } from "@/shared/lib/academic-context"
import { useAuthStore } from "@/shared/store/auth.store"
import { withMatricule } from "@/shared/utils/person-name"
import { invalidateAcademicReportScope } from "./academic-report-cache"
import {
  cancelReportCardClaim, closeReportCardClaim, createReportCardClaim, decideReportCardClaim, getReportCardClaimDetail, listClasses,
  listGradingPeriods, listGradingPeriodsForYear, listReportCardClaims, listReportCardClaimStudents, listReportCardClasses,
  listSchoolYears, listSubjects, type ReportCardClaim,
} from "./academic.api"
import {
  CLAIM_QUEUES, CLAIM_STAGE_BADGE, claimQueue, claimStage, claimStageHint, claimSteps, claimTargetLabel,
  closedLabel, describeTimeline, type ClaimQueue,
} from "./report-card-claims"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const CLAIM_RULE = "Choisissez une classe, une période et une matière dont les moyennes sont validées."
const optional = (value: string) => value || undefined
const formatDate = (value: string | null) => value ? new Date(value).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }) : ""
const formatDateTime = (value: string) => new Date(value).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })

function StageBadge({ claim }: { claim: ReportCardClaim }) {
  const stage = claimStage(claim)
  const badge = CLAIM_STAGE_BADGE[stage]
  return <StatusBadge tone={badge.tone}>{stage === "closed" ? closedLabel(claim) : badge.label}</StatusBadge>
}

/** Frise des étapes : où en est la réclamation, d'un coup d'œil. */
function ClaimStepper({ claim }: { claim: ReportCardClaim }) {
  if (claimStage(claim) === "closed") return null
  const steps = claimSteps(claim)
  return <ol className="flex items-start gap-1" aria-label="Avancement de la réclamation">
    {steps.map((step, index) => <li key={step.label} className="flex min-w-0 flex-1 flex-col gap-2" aria-current={step.state === "current" ? "step" : undefined}>
      <span className={cn("h-1.5 rounded-full", step.state === "done" ? "bg-primary" : step.state === "current" ? "bg-amber-500" : "bg-muted")} aria-hidden="true" />
      <span className={cn("flex items-center gap-1 text-xs", step.state === "todo" ? "text-muted-foreground" : "font-medium text-foreground")}>
        {step.state === "done" ? <Check className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" /> : null}
        <span className="truncate">{step.label}</span>
        <span className="sr-only">{step.state === "done" ? " (fait)" : step.state === "current" ? " (en cours)" : ""}{index < steps.length - 1 ? "," : ""}</span>
      </span>
    </li>)}
  </ol>
}

function ClaimTimeline({ claimId }: { claimId: string }) {
  const detailQuery = useQuery({ queryKey: ["report-card-claim", claimId], queryFn: () => getReportCardClaimDetail(claimId) })
  if (detailQuery.isPending) return <div className="space-y-3" aria-label="Chargement de l’historique"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
  if (detailQuery.isError) return <Alert variant="destructive"><AlertDescription className="flex flex-wrap items-center gap-3">
    Impossible de charger l’historique.
    <Button variant="outline" className="min-h-10" onClick={() => void detailQuery.refetch()}>Réessayer</Button>
  </AlertDescription></Alert>
  const items = describeTimeline(detailQuery.data.timeline)
  if (!items.length) return <EmptyState title="Aucun événement" description="L’historique de cette réclamation est vide." icon="none" classNameRendu="py-4" />
  return <ol className="relative space-y-4 border-l border-border pl-5">
    {items.map((item) => <li key={item.id} className="relative">
      <span className={cn("absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-card",
        item.tone === "success" ? "bg-emerald-500" : item.tone === "danger" ? "bg-red-500" : item.tone === "warning" ? "bg-amber-500" : item.tone === "info" ? "bg-primary" : "bg-slate-400")} aria-hidden="true" />
      <p className="text-sm font-medium">{item.title}</p>
      {item.detail ? <p className="mt-0.5 text-sm text-foreground/80">{item.detail}</p> : null}
      <p className="mt-0.5 text-xs text-muted-foreground">{[item.actor, formatDateTime(item.at)].filter(Boolean).join(" · ")}</p>
    </li>)}
  </ol>
}

type DetailProps = {
  claim: ReportCardClaim
  canDecide: boolean
  canCorrectPublished: boolean
  canCancel: boolean
  decisionPending: boolean
  cancelPending: boolean
  closePending: boolean
  onClose: () => void
  onDecide: (decision: "approved" | "refused", reason: string) => void
  onCancel: () => void
}

/** Ce que la direction peut faire maintenant : une seule action principale par étape. */
function NextAction({ claim, canDecide, canCorrectPublished, canCancel, decisionPending, cancelPending, closePending, onClose, onDecide, onCancel }: DetailProps) {
  const [decisionReason, setDecisionReason] = useState("")
  const [confirmCancel, setConfirmCancel] = useState(false)
  const stage = claimStage(claim)
  const reportCardsHref = `/academic/report-cards?schoolYearId=${encodeURIComponent(claim.school_year_id)}&gradingPeriodId=${encodeURIComponent(claim.grading_period_id)}&classId=${encodeURIComponent(claim.class_id)}`
  const trimmed = decisionReason.trim()

  if (stage === "to_regenerate" || stage === "to_publish") {
    return <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/40">
      <p className="text-sm font-medium text-amber-900 dark:text-amber-100">{stage === "to_regenerate" ? "Prochaine étape : régénérer les bulletins" : "Prochaine étape : publier les bulletins"}</p>
      <Button asChild className="min-h-10 w-full sm:w-auto"><Link to={reportCardsHref}>
        {stage === "to_regenerate" ? `Régénérer les bulletins de ${claim.class_name}` : `Publier les bulletins de ${claim.class_name}`}<ArrowRight className="ml-2 h-4 w-4" />
      </Link></Button>
    </div>
  }
  if (stage === "to_close") {
    return <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/40">
      <p className="text-sm font-medium text-amber-900 dark:text-amber-100">Prochaine étape : clôturer la réclamation</p>
      <p className="text-sm text-amber-900/90 dark:text-amber-100/90">Lisez la réponse du professeur ci-dessous. Clôturer retire l’alerte et classe la réclamation dans « Terminées ».</p>
      {canDecide ? <Button className="min-h-10 w-full sm:w-auto" disabled={closePending} onClick={onClose}>
        {closePending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}Clôturer la réclamation
      </Button> : <p className="text-sm text-muted-foreground">Un membre de la direction autorisé à publier les bulletins doit clôturer cette réclamation.</p>}
    </div>
  }
  if (stage !== "to_decide" && stage !== "to_authorize") return null

  const canApprove = canDecide && (stage !== "to_authorize" || canCorrectPublished)
  return <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
    {stage === "to_authorize" ? <Alert><AlertDescription>
      Envoyer la réclamation retire tous les bulletins publiés de {claim.class_name} ({claim.period_label}) du portail parent. Il faudra les régénérer puis les republier.
    </AlertDescription></Alert> : claim.phase === "generated" ? <p className="text-sm text-muted-foreground">
      Les bulletins de la classe sont déjà générés : ils seront invalidés puis à régénérer après correction.
    </p> : null}
    {canDecide ? <>
      <div className="space-y-2">
        <Label htmlFor={`decision-${claim.id}`}>Message de décision</Label>
        <Textarea id={`decision-${claim.id}`} value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} maxLength={4000} rows={3}
          aria-describedby={`decision-${claim.id}-help`} />
        <p id={`decision-${claim.id}-help`} className="text-xs text-muted-foreground">Facultatif pour l’envoi au professeur. Obligatoire pour refuser (10 caractères minimum).</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-10" disabled={!canApprove || decisionPending || (trimmed.length > 0 && trimmed.length < 10)}
          onClick={() => onDecide("approved", trimmed || claim.reason)}>
          {decisionPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Envoyer au professeur
        </Button>
        <Button variant="outline" className="min-h-10" disabled={trimmed.length < 10 || decisionPending}
          onClick={() => onDecide("refused", trimmed)}>Refuser</Button>
      </div>
      {!canApprove && stage === "to_authorize" ? <p className="text-sm text-muted-foreground">Le droit « Autoriser une correction exceptionnelle après publication » est requis pour envoyer cette réclamation.</p> : null}
    </> : <p className="text-sm text-muted-foreground">Un membre de la direction autorisé à publier les bulletins doit décider de cette réclamation.</p>}
    {canCancel ? <Button variant="ghost" className="min-h-10 px-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
      disabled={cancelPending} onClick={() => setConfirmCancel(true)}>Annuler la réclamation</Button> : null}
    <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Annuler cette réclamation ?</AlertDialogTitle>
          <AlertDialogDescription>Elle restera dans l’historique comme annulée. Le professeur n’a pas encore été sollicité.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-10">Garder</AlertDialogCancel>
          <AlertDialogAction className="min-h-10" onClick={onCancel}>Annuler la réclamation</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}

function ClaimDetail(props: DetailProps) {
  const { claim } = props
  return <article className="space-y-6" aria-labelledby={`claim-title-${claim.id}`}>
    <header className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`claim-title-${claim.id}`} className="text-balance text-xl font-semibold">{claim.subject_name} · {claim.class_name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {claim.student_name ? withMatricule(claim.student_name, claim.student_matricule) : "Toute la classe"} · {claim.period_label}
          </p>
        </div>
        <StageBadge claim={claim} />
      </div>
      <ClaimStepper claim={claim} />
      <p className="text-sm text-foreground/80">{claimStageHint(claim)}</p>
    </header>

    <NextAction key={`${claim.id}-${claim.status}`} {...props} />

    <section aria-labelledby={`claim-reason-${claim.id}`} className="space-y-2">
      <h3 id={`claim-reason-${claim.id}`} className="text-sm font-semibold">Motif signalé</h3>
      <blockquote className="whitespace-pre-wrap break-words rounded-lg bg-muted/50 px-4 py-3 text-sm">{claim.reason}</blockquote>
      <p className="text-xs text-muted-foreground">Par {claim.requested_by_name ?? "la direction"}, le {formatDateTime(claim.created_at)}</p>
    </section>

    {claim.teacher_outcome ? <section aria-labelledby={`claim-answer-${claim.id}`} className="space-y-2">
      <h3 id={`claim-answer-${claim.id}`} className="text-sm font-semibold">Réponse du professeur</h3>
      <div className="rounded-lg border px-4 py-3">
        <StatusBadge tone={claim.teacher_outcome === "corrected" ? "success" : "neutral"}>
          {claim.teacher_outcome === "corrected" ? "Note corrigée" : "Note maintenue"}
        </StatusBadge>
        {claim.teacher_response ? <p className="mt-2 whitespace-pre-wrap break-words text-sm">{claim.teacher_response}</p> : null}
        {claim.teacher_responded_at ? <p className="mt-2 text-xs text-muted-foreground">Le {formatDateTime(claim.teacher_responded_at)}</p> : null}
      </div>
    </section> : null}

    <section aria-labelledby={`claim-people-${claim.id}`} className="space-y-2">
      <h3 id={`claim-people-${claim.id}`} className="text-sm font-semibold">Professeur de la matière</h3>
      <p className="flex items-center gap-2 text-sm"><UserRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        {claim.teacher_names.length ? claim.teacher_names.join(", ") : "Aucun professeur actif affecté"}</p>
    </section>

    {claim.decision_reason && claim.decision_reason !== claim.reason ? <section className="space-y-2">
      <h3 className="text-sm font-semibold">Message de la direction</h3>
      <p className="whitespace-pre-wrap break-words text-sm">{claim.decision_reason}</p>
    </section> : null}

    <section aria-labelledby={`claim-history-${claim.id}`} className="space-y-3 border-t pt-5">
      <h3 id={`claim-history-${claim.id}`} className="text-sm font-semibold">Historique</h3>
      <ClaimTimeline claimId={claim.id} />
    </section>
  </article>
}

/** Réclamations affichées d'emblée dans une file (les plus récentes) ; le reste passe derrière « Afficher tout ». */
const CLAIMS_PREVIEW_COUNT = 15

export default function ReportCardClaimsPage() {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { hasPermission } = usePermissions()
  const currentUserId = useAuthStore((state) => state.user?.id)
  const isDesktop = useMediaQuery("(min-width: 1024px)", true)
  const [params, setParams] = useSearchParams()
  const [yearChoice, setYearChoice] = useState(params.get("schoolYearId") ?? "")
  const [periodChoice, setPeriodChoice] = useState(params.get("gradingPeriodId") ?? "")
  const [classId, setClassId] = useState(params.get("classId") ?? "")
  const [studentSearch, setStudentSearch] = useState("")
  const [queueChoice, setQueueChoice] = useState<ClaimQueue | null>(null)
  const [showAllClaims, setShowAllClaims] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(params.get("claimId"))
  const [createOpen, setCreateOpen] = useState(false)
  const [formClassId, setFormClassId] = useState("")
  const [formPeriodId, setFormPeriodId] = useState("")
  const [formSubjectId, setFormSubjectId] = useState("")
  const [formStudentId, setFormStudentId] = useState("")
  const [target, setTarget] = useState<"student" | "class">("student")
  const [reason, setReason] = useState("")
  const [createAttempted, setCreateAttempted] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const prefillHandled = useRef(false)

  const canPublish = hasPermission("report_cards.publish")
  const canCorrectPublished = hasPermission("report_cards.published_correction")
  const yearsQuery = useQuery({ queryKey: ["academic", "school-years"], queryFn: listSchoolYears })
  const activeYear = yearsQuery.data?.find((year) => year.status === "active")
  const schoolYearId = yearChoice === "all" ? "" : yearChoice || activeYear?.id || ""
  const periodsQuery = useQuery({ queryKey: ["academic", "grading-periods", schoolYearId],
    queryFn: () => schoolYearId ? listGradingPeriodsForYear(schoolYearId) : listGradingPeriods(), enabled: yearsQuery.isSuccess })
  const classesQuery = useQuery({ queryKey: ["report-cards", "claim-classes", schoolYearId],
    queryFn: async () => schoolYearId
      ? (await listReportCardClasses(schoolYearId)).map((item) => ({ ...item, schoolYearId }))
      : (await listClasses()).classes.map((item) => ({ ...item, schoolYearId: item.schoolYear.id })),
    enabled: yearsQuery.isSuccess })
  const visiblePeriods = periodsQuery.data?.filter((item) => !schoolYearId || item.schoolYearId === schoolYearId) ?? []
  const gradingPeriodId = !schoolYearId || periodChoice === "all" ? "" :
    visiblePeriods.some((item) => item.id === periodChoice) ? periodChoice : currentAcademicPeriodId(visiblePeriods)
  const subjectsQuery = useQuery({ queryKey: ["academic", "claim-subjects"], queryFn: () => listSubjects() })
  const formClass = classesQuery.data?.find((item) => item.id === formClassId)
  const formPeriods = visiblePeriods.filter((item) => item.schoolYearId === formClass?.schoolYearId)
  const formSubjects = subjectsQuery.data?.filter((item) => item.levelId === formClass?.level.id) ?? []
  const studentsQuery = useQuery({ queryKey: ["report-card-claim-students", formClassId, formPeriodId],
    queryFn: () => listReportCardClaimStudents(formClassId, formPeriodId || undefined), enabled: createOpen && Boolean(formClassId) })
  const filters = { schoolYearId: optional(schoolYearId), gradingPeriodId: optional(gradingPeriodId), classId: optional(classId) }
  const claimsQuery = useQuery({ queryKey: ["report-card-claims", filters], queryFn: () => listReportCardClaims(filters),
    enabled: yearsQuery.isSuccess && periodsQuery.isSuccess,
    // Changement d'année, de période ou de classe : on garde la liste précédente (atténuée).
    placeholderData: keepPreviousData })

  const searchTerm = studentSearch.trim().toLocaleLowerCase("fr")
  const searchedClaims = (claimsQuery.data ?? []).filter((claim) => !searchTerm
    || `${claim.student_name ?? ""} ${claim.student_matricule ?? ""} ${claim.subject_name}`.toLocaleLowerCase("fr").includes(searchTerm))
  const queueCounts = Object.fromEntries(CLAIM_QUEUES.map(({ key }) => [key, searchedClaims.filter((claim) => claimQueue(claim) === key).length])) as Record<ClaimQueue, number>
  const linkedClaim = searchedClaims.find((claim) => claim.id === params.get("claimId"))
  // File par défaut : celle de la réclamation ouverte par lien, sinon la première qui contient du travail.
  const queue: ClaimQueue = queueChoice ?? (linkedClaim ? claimQueue(linkedClaim)
    : queueCounts.action > 0 ? "action" : queueCounts.teacher > 0 ? "teacher" : queueCounts.done > 0 ? "done" : "action")
  const queueClaims = searchedClaims.filter((claim) => claimQueue(claim) === queue)
  const selectedClaim = searchedClaims.find((claim) => claim.id === selectedId)
    ?? (isDesktop ? queueClaims[0] : undefined)
  // La réclamation ouverte (ex. par lien) ne doit jamais rester cachée derrière l'aperçu.
  const selectedHidden = queueClaims.findIndex((claim) => claim.id === selectedClaim?.id) >= CLAIMS_PREVIEW_COUNT
  const { visible: visibleClaims, hiddenCount: hiddenClaims } = previewItems(queueClaims, showAllClaims || selectedHidden, CLAIMS_PREVIEW_COUNT)

  // Lien « Ouvrir une réclamation » depuis la page Bulletins : formulaire prérempli, ouvert d'emblée.
  useEffect(() => {
    if (prefillHandled.current || !params.get("subjectId") || !classesQuery.isSuccess || !periodsQuery.isSuccess) return
    prefillHandled.current = true
    setFormClassId(params.get("classId") ?? "")
    setFormPeriodId(gradingPeriodId)
    setFormSubjectId(params.get("subjectId") ?? "")
    setCreateOpen(true)
    const next = new URLSearchParams(params)
    next.delete("subjectId")
    setParams(next, { replace: true })
  }, [params, setParams, classesQuery.isSuccess, periodsQuery.isSuccess, gradingPeriodId])

  const createErrors = {
    classId: !formClassId || !formClass,
    periodId: !formPeriodId || !formPeriods.some((item) => item.id === formPeriodId),
    subjectId: !formSubjectId || !formSubjects.some((item) => item.id === formSubjectId),
    studentId: target === "student" && !formStudentId,
    reason: reason.trim().length < 10,
    year: formClass ? yearsQuery.data?.find((item) => item.id === formClass.schoolYearId)?.status !== "active" : false,
  }
  useEffect(() => {
    if (createAttempted) errorSummaryRef.current?.focus()
  }, [createAttempted])

  const openCreate = () => {
    setFormClassId(classId)
    setFormPeriodId(gradingPeriodId)
    setFormSubjectId("")
    setFormStudentId("")
    setTarget("student")
    setReason("")
    setCreateAttempted(false)
    setCreateOpen(true)
  }
  const refresh = async (claim: { class_id: string; grading_period_id: string; id?: string }) => {
    await invalidateAcademicReportScope(queryClient, claim.class_id, claim.grading_period_id)
    await queryClient.invalidateQueries({ queryKey: ["report-card-claims"] })
    if (claim.id) await queryClient.invalidateQueries({ queryKey: ["report-card-claim", claim.id] })
    await queryClient.invalidateQueries({ queryKey: ["dashboard", "action-items"] })
  }
  const createMutation = useMutation({
    mutationFn: () => createReportCardClaim({ classId: formClassId, studentId: target === "student" ? formStudentId : undefined,
      subjectId: formSubjectId, gradingPeriodId: formPeriodId, reason: reason.trim() }),
    onSuccess: async (created) => {
      setCreateOpen(false)
      await refresh({ class_id: formClassId, grading_period_id: formPeriodId })
      setQueueChoice(created.status === "approved" ? "teacher" : "action")
      setSelectedId(created.id)
      toast(created.status === "approved"
        ? { title: "Réclamation envoyée au professeur", description: "Il est prévenu dans son espace et par notification." }
        : { title: "Réclamation enregistrée", description: "Elle attend la décision de la direction." })
    },
    onError: (error) => toast({ title: "Réclamation impossible", description: userMessageOf(error), variant: "destructive" }),
  })
  const decisionMutation = useMutation({
    mutationFn: (input: { claim: ReportCardClaim; decision: "approved" | "refused"; reason: string }) =>
      decideReportCardClaim(input.claim.id, { decision: input.decision, reason: input.reason }),
    onSuccess: async (_result, input) => {
      await refresh(input.claim)
      setQueueChoice(input.decision === "approved" ? "teacher" : "done")
      toast({ title: input.decision === "approved" ? "Réclamation envoyée au professeur" : "Réclamation refusée" })
    },
    onError: (error) => toast({ title: "Décision impossible", description: userMessageOf(error), variant: "destructive" }),
  })
  const closeMutation = useMutation({
    mutationFn: (claim: ReportCardClaim) => closeReportCardClaim(claim.id),
    onSuccess: async (_result, claim) => {
      await refresh(claim)
      setQueueChoice("done")
      toast({ title: "Réclamation clôturée" })
    },
    onError: (error) => toast({ title: "Clôture impossible", description: userMessageOf(error), variant: "destructive" }),
  })
  const cancelMutation = useMutation({
    mutationFn: (claim: ReportCardClaim) => cancelReportCardClaim(claim.id),
    onSuccess: async (_result, claim) => {
      await refresh(claim)
      setQueueChoice("done")
      toast({ title: "Réclamation annulée" })
    },
    onError: (error) => toast({ title: "Annulation impossible", description: userMessageOf(error), variant: "destructive" }),
  })

  const detailProps = (claim: ReportCardClaim): DetailProps => ({
    claim,
    canDecide: canPublish && yearsQuery.data?.some((year) => year.id === claim.school_year_id && year.status !== "closed") === true,
    canCorrectPublished,
    canCancel: canPublish || claim.requested_by_user_id === currentUserId,
    decisionPending: decisionMutation.isPending,
    cancelPending: cancelMutation.isPending,
    closePending: closeMutation.isPending,
    onClose: () => closeMutation.mutate(claim),
    onDecide: (decision, decisionReason) => decisionMutation.mutate({ claim, decision, reason: decisionReason }),
    onCancel: () => cancelMutation.mutate(claim),
  })

  const filtersActive = Boolean(yearChoice || periodChoice || classId || studentSearch)
  const listBody = claimsQuery.isPending ? <div className="space-y-2 p-3" aria-label="Chargement des réclamations">
    <Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" />
  </div> : claimsQuery.isError ? <Alert variant="destructive" className="m-3 w-auto"><AlertDescription className="flex flex-wrap items-center gap-3">
    Impossible de charger les réclamations.
    <Button variant="outline" className="min-h-10" onClick={() => void claimsQuery.refetch()}>Réessayer</Button>
  </AlertDescription></Alert> : queueClaims.length ? <><ul className={cn("divide-y", busyZoneClass(claimsQuery.isPlaceholderData))} aria-busy={claimsQuery.isPlaceholderData}>
    {visibleClaims.map((claim) => {
      const active = selectedClaim?.id === claim.id
      return <li key={claim.id}>
        <Button type="button" variant="ghost" aria-current={active ? "true" : undefined}
          aria-label={`Voir la réclamation ${claim.subject_name}, ${claimTargetLabel(claim)}`}
          className={cn("h-auto min-h-16 w-full flex-col items-stretch gap-1 rounded-none px-4 py-3 text-left font-normal hover:translate-y-0 active:translate-y-0",
            active && "bg-blue-50 hover:bg-blue-50 dark:bg-blue-950/40")}
          onClick={() => setSelectedId(claim.id)}>
          <span className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium">{claim.subject_name} · {claim.class_name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{formatDate(claim.created_at)}</span>
          </span>
          <span className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm text-muted-foreground">{claimTargetLabel(claim)}</span>
            <StageBadge claim={claim} />
          </span>
        </Button>
      </li>
    })}
  </ul>
  <ShowAllButton showAll={showAllClaims || selectedHidden} hiddenCount={hiddenClaims} onToggle={() => { if (showAllClaims || selectedHidden) { setShowAllClaims(false); if (selectedHidden) setSelectedId(null) } else setShowAllClaims(true) }} className="border-t" /></> : <EmptyState headingLevel={2} title={(claimsQuery.data ?? []).length ? "Rien dans cette file" : "Aucune réclamation"}
    description={CLAIM_QUEUES.find((item) => item.key === queue)!.empty}
    action={(claimsQuery.data ?? []).length ? undefined : { label: "Nouvelle réclamation", onClick: openCreate }}
    classNameRendu="py-10 [&>button]:min-h-10" />

  return <PageLayout title="Réclamation de moyennes" subtitle="Signalez une moyenne à vérifier : le professeur est prévenu et la correction est suivie jusqu’à la mise à jour du bulletin."
    actions={<><Button asChild variant="outline" className="min-h-10"><Link to="/academic/report-cards"><ArrowLeft className="mr-2 h-4 w-4" />Retour aux bulletins</Link></Button>
      <Button className="min-h-10" onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Nouvelle réclamation</Button></>}>

    <section aria-label="Filtres des réclamations" className="grid gap-4 rounded-lg border bg-card p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
      <AcademicContextFilters compact yearIdPrefix="claims" years={yearsQuery.data ?? []} yearId={schoolYearId}
        activeYear={activeYear} showPeriod allowAllYears allowAllPeriods periods={visiblePeriods} periodId={gradingPeriodId}
        yearDisabled={yearsQuery.isLoading} periodDisabled={periodsQuery.isFetching || !visiblePeriods.length || !schoolYearId}
        onYearChange={(value) => { setYearChoice(value || "all"); setPeriodChoice(""); setClassId("") }}
        onPeriodChange={(value) => { setPeriodChoice(value || "all"); setClassId("") }} />
      <DependentSelect id="claim-class" label="Classe" value={classId} options={(classesQuery.data ?? []).map((item) => ({ id: item.id, label: item.name }))}
        dependsOn={{ field: "year", value: schoolYearId || "all" }} allLabel="Toutes les classes" onValueChange={setClassId} />
      <div className="space-y-2"><Label htmlFor="claim-student-search">Rechercher</Label>
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-4 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input id="claim-student-search" className="min-h-10 pl-10" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder={`${studentLabels.singular} ou matière`} /></div>
      </div>
      <ResetFiltersButton active={filtersActive}
        onReset={() => { setYearChoice(""); setPeriodChoice(""); setClassId(""); setStudentSearch("") }} />
    </section>

    <div className="grid gap-4 lg:grid-cols-[minmax(320px,590px)_minmax(0,1fr)] lg:items-start">
      <section aria-label="Files de réclamations" className="overflow-hidden rounded-lg border bg-card">
        <Tabs value={queue} onValueChange={(value) => { setQueueChoice(value as ClaimQueue); setSelectedId(null); setShowAllClaims(false) }}>
          <TabsList className="grid h-auto w-full grid-cols-3 rounded-none border-b bg-muted/40 p-1">
            {CLAIM_QUEUES.map((item) => <TabsTrigger key={item.key} value={item.key} className="min-h-10 whitespace-normal px-2 text-xs sm:text-sm">
              {item.label}<span className="ml-1 tabular-nums text-muted-foreground">{queueCounts[item.key]}</span>
            </TabsTrigger>)}
          </TabsList>
        </Tabs>
        {listBody}
      </section>

      {isDesktop ? <section aria-label="Détail de la réclamation" className="rounded-lg border bg-card p-6 lg:sticky lg:top-4">
        {selectedClaim ? <ClaimDetail key={selectedClaim.id} {...detailProps(selectedClaim)} />
          : <EmptyState title="Sélectionnez une réclamation" description="Son avancement, le motif et l’historique des corrections s’affichent ici." icon="none" classNameRendu="py-16" />}
      </section> : null}
    </div>

    {!isDesktop ? <Sheet open={Boolean(selectedClaim)} onOpenChange={(open) => { if (!open) setSelectedId(null) }}>
      <SheetContent className="w-full overflow-y-auto [&>button]:min-h-10 [&>button]:min-w-12 sm:max-w-xl">
        <SheetHeader className="sr-only"><SheetTitle>Détail de la réclamation</SheetTitle><SheetDescription>Avancement, motif et historique.</SheetDescription></SheetHeader>
        {selectedClaim ? <div className="pt-8"><ClaimDetail key={selectedClaim.id} {...detailProps(selectedClaim)} /></div> : null}
      </SheetContent>
    </Sheet> : null}

    <Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl flex-col gap-0 overflow-hidden p-0 [&>button]:min-h-10 [&>button]:min-w-12">
      <DialogHeader className="px-6 pb-3 pr-16 pt-6"><DialogTitle>Nouvelle réclamation</DialogTitle>
        <DialogDescription>{canPublish ? "Le professeur de la matière sera prévenu immédiatement." : "La direction décidera de l’envoyer au professeur."}</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-3">
        {createAttempted && Object.values(createErrors).some(Boolean) ?
          <Alert ref={errorSummaryRef} tabIndex={-1} variant="destructive"><AlertDescription>
            {createErrors.classId || createErrors.periodId || createErrors.subjectId || createErrors.year ? CLAIM_RULE : "Corrigez les champs indiqués ci-dessous."}
            {createErrors.year ? " L’année scolaire doit être active." : ""}
          </AlertDescription></Alert> : null}
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="claim-form-class">Classe</Label>
            <Select value={formClassId} onValueChange={(value) => { setFormClassId(value); setFormPeriodId(""); setFormSubjectId(""); setFormStudentId("") }}>
              <SelectTrigger id="claim-form-class" className={cn("min-h-10", createAttempted && createErrors.classId && "border-destructive")} aria-invalid={createAttempted && createErrors.classId || undefined}
                aria-describedby={createAttempted && createErrors.classId ? "claim-form-class-error" : undefined}><SelectValue placeholder="Sélectionner une classe" /></SelectTrigger>
              <SelectContent>{(classesQuery.data ?? []).map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
            </Select>{createAttempted && createErrors.classId ? <p id="claim-form-class-error" className="text-sm text-destructive">Sélectionnez une classe.</p> : null}</div>
          <div className="space-y-2"><Label htmlFor="claim-form-period">Période</Label>
            <Select value={formPeriodId} onValueChange={(value) => { setFormPeriodId(value); setFormStudentId("") }} disabled={!formClassId}>
              <SelectTrigger id="claim-form-period" className={cn("min-h-10", createAttempted && createErrors.periodId && "border-destructive")} aria-invalid={createAttempted && createErrors.periodId || undefined}
                aria-describedby={createAttempted && createErrors.periodId ? "claim-form-period-error" : undefined}><SelectValue placeholder="Sélectionner une période" /></SelectTrigger>
              <SelectContent>{formPeriods.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}</SelectContent>
            </Select>{createAttempted && createErrors.periodId ? <p id="claim-form-period-error" className="text-sm text-destructive">Sélectionnez une période.</p> : null}</div>
        </div>
        <div className="space-y-2"><Label htmlFor="claim-form-subject">Matière</Label>
          <Select value={formSubjectId} onValueChange={setFormSubjectId} disabled={!formClassId}>
            <SelectTrigger id="claim-form-subject" className={cn("min-h-10", createAttempted && createErrors.subjectId && "border-destructive")} aria-invalid={createAttempted && createErrors.subjectId || undefined}
              aria-describedby={createAttempted && createErrors.subjectId ? "claim-form-subject-error" : undefined}><SelectValue placeholder="Sélectionner une matière" /></SelectTrigger>
            <SelectContent>{formSubjects.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>{!formClassId ? <p className="text-xs text-muted-foreground">Choisissez d’abord une classe.</p> : null}
          {createAttempted && createErrors.subjectId ? <p id="claim-form-subject-error" className="text-sm text-destructive">Sélectionnez une matière.</p> : null}</div>
        <div className="space-y-3"><p className="text-sm font-medium">Concerne</p><div className="flex flex-wrap gap-2" role="group" aria-label="Cible de la réclamation">
          <Button type="button" variant={target === "student" ? "default" : "outline"} className="min-h-10" aria-pressed={target === "student"} onClick={() => setTarget("student")}>Un {studentLabels.singularLower}</Button>
          <Button type="button" variant={target === "class" ? "default" : "outline"} className="min-h-10" aria-pressed={target === "class"} onClick={() => { setTarget("class"); setFormStudentId("") }}>Toute la classe</Button>
        </div>{target === "student" ? <div className="space-y-2"><Label htmlFor="claim-form-student">{studentLabels.singular} concerné</Label>
          <Select value={formStudentId} onValueChange={setFormStudentId} disabled={!formClassId || studentsQuery.isPending}>
            <SelectTrigger id="claim-form-student" className={cn("min-h-10", createAttempted && createErrors.studentId && "border-destructive")} aria-invalid={createAttempted && createErrors.studentId || undefined}
              aria-describedby={createAttempted && createErrors.studentId ? "claim-form-student-error" : undefined}><SelectValue placeholder={`Sélectionner un ${studentLabels.singularLower}`} /></SelectTrigger>
            <SelectContent>{(studentsQuery.data ?? []).map((item) => <SelectItem key={item.id} value={item.id}>{item.fullName}</SelectItem>)}</SelectContent>
          </Select>{studentsQuery.isPending && formClassId ? <p className="text-xs text-muted-foreground">Chargement des {studentLabels.pluralLower}…</p> : null}
          {studentsQuery.isError ? <p className="text-sm text-destructive">Impossible de charger les {studentLabels.pluralLower}. <Button variant="link" className="min-h-10 p-0" onClick={() => void studentsQuery.refetch()}>Réessayer</Button></p> : null}
          {createAttempted && createErrors.studentId ? <p id="claim-form-student-error" className="text-sm text-destructive">Sélectionnez un {studentLabels.singularLower}.</p> : null}
        </div> : null}</div>
        <div className="space-y-2"><Label htmlFor="claim-reason">Motif détaillé</Label>
          <Textarea id="claim-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={4000} rows={5}
            className={cn("min-h-28", createAttempted && createErrors.reason && "border-destructive")}
            placeholder="Ex. : le devoir 2 est noté 8/20 alors que la copie porte 18/20." aria-invalid={createAttempted && createErrors.reason || undefined}
            aria-describedby={createAttempted && createErrors.reason ? "claim-reason-error" : "claim-reason-help"} />
          <div className="flex items-start justify-between gap-3 text-xs text-muted-foreground"><p id="claim-reason-help">Le professeur lira ce motif : précisez l’évaluation et la note en cause.</p><span className="shrink-0">{reason.length} / 4 000</span></div>
          {createAttempted && createErrors.reason ? <p id="claim-reason-error" className="text-sm text-destructive">Décrivez le motif en au moins 10 caractères.</p> : null}</div>
      </div>
      <DialogFooter className="border-t bg-background px-6 py-4">
        <Button variant="outline" className="min-h-10" onClick={() => setCreateOpen(false)}>Annuler</Button>
        <Button className="min-h-10" disabled={createMutation.isPending} onClick={() => {
          setCreateAttempted(true)
          if (!Object.values(createErrors).some(Boolean)) createMutation.mutate()
        }}>{createMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{canPublish ? "Envoyer au professeur" : "Enregistrer la réclamation"}</Button>
      </DialogFooter>
    </DialogContent></Dialog>
  </PageLayout>
}
