import { useEffect, useMemo, useState, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  ArrowRight, Check, ChevronDown, CircleAlert, CircleCheck, ClipboardCheck, FileDown, FileText, Info, Loader2, Lock,
  MessageSquare, Search, Send, Sparkles, X,
} from "lucide-react"
import { Link, useSearchParams } from "react-router-dom"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { getDashboardActionItems } from "@/modules/dashboard/dashboard.api"
import { EmptyState } from "@/shared/components/EmptyState"
import { ListPagination } from "@/shared/components/ListPagination"
import { StatusPill, type StatusTone } from "@/shared/components/StatusPill"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { formatStudentRank } from "@/shared/lib/format-student-rank"
import { useAuthStore } from "@/shared/store/auth.store"
import { ApiError } from "@/shared/api/client"
import { getInitials } from "@/shared/utils/avatar"
import {
  getPdfExportJobStatus,
  triggerPdfExportDownload,
} from "@/shared/api/pdfExport.api"
import {
  fetchClassReportCards,
  fetchClassCompletion,
  fetchConductBulletinAudit,
  fetchReadiness,
  listReportCardClaims,
  listSubjectClosureReminders,
  remindSubjectClosure,
  declareSubjectWithoutEvaluation,
  generateReportCards,
  listReportCardClasses,
  listGradingPeriodsForYear,
  listLevels,
  listSchoolYears,
  publishBulkReportCards,
  publishReportCard,
  requestReportCardPdf,
  type CompletionSubject,
  type ReportCardSummary,
} from "./academic.api"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { reportCardsTourSteps } from "@/shared/lib/tour-steps"
import { PageLayout } from "@/shared/components/PageLayout"
import { invalidateAcademicReportScope } from "./academic-report-cache"
import { CLAIM_STAGE_BADGE, claimQueue, claimStage } from "./report-card-claims"
import { isClassUnderCorrection } from "./period-state"
import { StatusBadge } from "@/shared/components/StatusBadge"
import { roundHalfUp } from "@/shared/utils/rounding"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const CARDS_PAGE_SIZE = 10
const CARD = "rounded-lg border bg-card shadow-soft"

const plural = (count: number, singular: string, pluralForm = `${singular}s`) => `${count} ${count > 1 ? pluralForm : singular}`
const formatAverage = (value: number) => roundHalfUp(value, 2).toFixed(2).replace(".", ",")

/** « Trimestre 3 » → « T3 », « Semestre 1 » → « S1 » ; sinon le libellé tel quel. */
export const shortPeriodLabel = (label: string | null | undefined): string => {
  const match = /^(trimestre|semestre)\s*(\d+)/i.exec((label ?? "").trim())
  return match ? `${match[1][0].toUpperCase()}${match[2]}` : label ?? ""
}

const DECISION_LABEL = { promoted: "Admis(e)", repeat: "Redouble", expelled: "Exclu(e)" } as const
const DECISION_TONE: Record<keyof typeof DECISION_LABEL, StatusTone> = { promoted: "success", repeat: "danger", expelled: "danger" }

type StepState = "done" | "todo" | "locked"
type Step = { label: string; state: StepState; detail: string }

function StepIcon({ state }: { state: StepState }) {
  return (
    <span aria-hidden="true" className={cn(
      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
      state === "done" && "bg-success-soft text-success-soft-foreground",
      state === "todo" && "bg-warning-soft text-warning-strong",
      state === "locked" && "bg-muted text-muted-foreground",
    )}>
      {state === "done" ? <Check className="h-4 w-4" strokeWidth={3} /> : state === "todo" ? <span className="text-sm font-bold">!</span> : <Lock className="h-4 w-4" />}
    </span>
  )
}

function ProgressSteps({ steps }: { steps: Step[] }) {
  return (
    <ol className="grid gap-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0" aria-label="Étapes de préparation des bulletins">
      {steps.map((step, index) => (
        <li key={step.label} className={cn("flex items-center gap-3 lg:px-4", index > 0 && "lg:border-l", index === 0 && "lg:pl-0")}>
          <StepIcon state={step.state} />
          <div className="min-w-0">
            <p className={cn("text-sm font-semibold", step.state === "locked" && "text-muted-foreground")}>{step.label}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              <span className="sr-only">{step.state === "done" ? "Terminé : " : step.state === "todo" ? "À faire : " : "Verrouillé : "}</span>
              {step.detail}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

export default function ReportCardsPage() {
  const studentLabels = useStudentLabels()
  const tour = useTourGuide("report-cards", true)
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const role = useAuthStore((state) => state.user?.role)
  const queryClient = useQueryClient()
  // Lien depuis une réclamation (« Régénérer les bulletins de 6ème A ») : classe et période présélectionnées.
  const [searchParams] = useSearchParams()
  const [selectedYearId, setSelectedYearId] = useState(searchParams.get("schoolYearId") ?? "")
  const [levelId, setLevelId] = useState("")
  const [selectedClassId, setSelectedClassId] = useState(searchParams.get("classId") ?? "")
  const [gradingPeriodId, setGradingPeriodId] = useState(searchParams.get("gradingPeriodId") ?? "")
  const [cardSearch, setCardSearch] = useState("")
  const [cardStatus, setCardStatus] = useState<"all" | "generated" | "published">("all")
  const [cardPage, setCardPage] = useState(1)
  const [preparationOpen, setPreparationOpen] = useState(false)
  const [hiddenAlerts, setHiddenAlerts] = useState<string[]>([])

  const yearsQuery = useQuery({ queryKey: ["academic", "school-years"], queryFn: listSchoolYears })
  const activeYear = yearsQuery.data?.find((year) => year.status === "active")
  const schoolYearId = selectedYearId || activeYear?.id || ""
  const selectedYear = yearsQuery.data?.find((year) => year.id === schoolYearId)
  const historicalYear = selectedYear?.status === "closed"
  const levelsQuery = useQuery({
    queryKey: ["academic", "levels"],
    queryFn: listLevels,
  })
  const classesQuery = useQuery({
    queryKey: ["report-cards", "classes", schoolYearId],
    queryFn: () => listReportCardClasses(schoolYearId),
    enabled: Boolean(schoolYearId),
  })
  const classes = classesQuery.data ?? []
  const levels = [...(levelsQuery.data ?? [])].filter((level) => classes.some((klass) => klass.level.id === level.id)).sort(
    (left, right) => left.orderIndex - right.orderIndex || left.name.localeCompare(right.name, "fr")
  )
  const filteredClasses = levelId ? classes.filter((klass) => klass.level.id === levelId) : classes
  const classId = filteredClasses.some((klass) => klass.id === selectedClassId) ? selectedClassId : ""
  const selectedClass = classes.find((klass) => klass.id === classId)
  const readOnlyClass = historicalYear || selectedClass?.isActive === false

  useEffect(() => {
    if (selectedClassId && classesQuery.data && !classId) setSelectedClassId("")
  }, [selectedClassId, classesQuery.data, classId])

  const periodsQuery = useQuery({
    queryKey: ["academic", "grading-periods", schoolYearId],
    queryFn: () => listGradingPeriodsForYear(schoolYearId),
    enabled: Boolean(schoolYearId),
  })
  const periods = (periodsQuery.data ?? []).filter((period) => period.schoolYearId === schoolYearId)
  const defaultPeriod = historicalYear
    ? periods.find((period) => period.hasGeneratedCards) ?? periods.find((period) => period.isClosed) ?? periods[0]
    : periods.find((period) => period.bulletinGenerationAvailable)
      ?? periods.find((period) => period.isClosed)
      ?? periods.find((period) => period.hasGeneratedCards)
  const periodId = periods.some((period) => period.id === gradingPeriodId) ? gradingPeriodId : defaultPeriod?.id ?? ""
  const readinessEnabled = Boolean(periodId) && !readOnlyClass
  const readinessQuery = useQuery({
    queryKey: ["report-cards-readiness", periodId],
    queryFn: () => fetchReadiness(periodId),
    enabled: readinessEnabled,
  })
  const conductAuditQuery = useQuery({ queryKey: ["report-cards", "conduct-audit"], queryFn: fetchConductBulletinAudit })
  const enabled = Boolean(classId) && Boolean(periodId)
  const cardsQuery = useQuery({
    queryKey: ["report-cards-class", classId, periodId],
    queryFn: () => fetchClassReportCards(classId, periodId),
    enabled,
  })
  const completionQuery = useQuery({
    queryKey: ["class-completion", classId, periodId],
    queryFn: () => fetchClassCompletion(classId, periodId),
    enabled: enabled && !readOnlyClass,
  })
  const claimsQuery = useQuery({
    queryKey: ["report-card-claims", classId, periodId],
    queryFn: () => listReportCardClaims({ classId, gradingPeriodId: periodId }),
    enabled: enabled && !readOnlyClass,
  })
  const remindersQuery = useQuery({
    queryKey: ["report-cards", "closure-reminders", classId, periodId],
    queryFn: () => listSubjectClosureReminders(classId, periodId),
    enabled: enabled && !readOnlyClass,
  })
  // Même liste d'actions que la pastille « Bulletins » du menu : les classes dont la génération est bloquée.
  const actionItemsQuery = useQuery({
    queryKey: ["dashboard", "action-items"],
    queryFn: () => getDashboardActionItems(),
    staleTime: 60_000,
    retry: false,
    enabled: role === "director",
  })
  const blockedAlerts = (actionItemsQuery.data ?? []).filter((item) =>
    item.type === "report_cards_blocked" && item.referenceId && item.referenceId !== classId && !hiddenAlerts.includes(item.id)
    && classes.some((klass) => klass.id === item.referenceId))

  useEffect(() => { setCardPage(1) }, [classId, periodId, cardSearch, cardStatus])

  const invalidate = async (): Promise<void> => {
    await invalidateAcademicReportScope(queryClient, classId, periodId)
  }

  const [recentReminderSubject, setRecentReminderSubject] = useState<{ id: string; name: string; lastReminderAt: string | null } | null>(null)
  const reminderMutation = useMutation({
    mutationFn: ({ subjectId, force }: { subjectId: string; name: string; force: boolean }) => remindSubjectClosure({ classId, subjectId, gradingPeriodId: periodId, force }),
    onSuccess: async (result) => {
      setRecentReminderSubject(null)
      await queryClient.invalidateQueries({ queryKey: ["report-cards", "closure-reminders", classId, periodId] })
      toast({ title: "Professeur relancé", description: result.recipients > 1 ? `${result.recipients} professeurs ont reçu la demande de validation des moyennes.` : "Il a reçu la demande de validation de ses moyennes dans l'application." })
    },
    onError: (error, variables) => {
      // Relance de moins de 24 h : le serveur refuse, la direction peut confirmer (pas dans la minute qui suit).
      if (error instanceof ApiError && error.code === "REMINDER_TOO_SOON" && !variables.force) {
        const last = remindersQuery.data?.find((reminder) => reminder.subjectId === variables.subjectId)?.lastReminderAt ?? null
        setRecentReminderSubject({ id: variables.subjectId, name: variables.name, lastReminderAt: last })
        return
      }
      setRecentReminderSubject(null)
      toast({ title: "Relance impossible", description: userMessageOf(error), variant: "destructive" })
    },
  })

  const [emptySubject, setEmptySubject] = useState<{ id: string; name: string } | null>(null)
  const noEvaluationMutation = useMutation({
    mutationFn: (subjectId: string) => declareSubjectWithoutEvaluation({ classId, subjectId, gradingPeriodId: periodId }),
    onSuccess: async () => {
      await invalidate()
      setEmptySubject(null)
      toast({ title: "Matière déclarée sans évaluation", description: "Elle n'a pas de moyenne et n'apparaîtra pas sur les bulletins de la classe." })
    },
    onError: (error) => toast({ title: "Déclaration impossible", description: userMessageOf(error), variant: "destructive" }),
  })

  const generateMutation = useMutation({
    mutationFn: () => generateReportCards({ class_id: classId, grading_period_id: periodId }),
    onSuccess: async (result) => {
      await invalidate()
      await queryClient.invalidateQueries({ queryKey: ["academic", "grading-periods", schoolYearId] })
      toast({ title: `${result.generatedCount} bulletin(s) généré(s)`, description: result.classClosed ? "La revue de cette classe est clôturée pour cette période." : undefined })
    },
    onError: (error) =>
      toast({
        title: "Génération impossible",
        description: userMessageOf(error),
        variant: "destructive",
        duration: 6000,
      }),
  })

  const bulkPublishMutation = useMutation({
    mutationFn: () => publishBulkReportCards({ class_id: classId, grading_period_id: periodId }),
    onSuccess: async (result) => {
      await invalidate()
      toast({ title: `${result.publishedCount} bulletin(s) publié(s)` })
    },
    onError: (error) =>
      toast({ title: "Publication impossible", description: userMessageOf(error), variant: "destructive" }),
  })

  const pdfFor = async (cardId: string): Promise<void> => {
    try {
      const jobId = await requestReportCardPdf(cardId)
      // Le rendu passe par la queue partagée : on attend la complétion.
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const status = await getPdfExportJobStatus(jobId)
        if (status.downloadUrl) {
          triggerPdfExportDownload(status.downloadUrl, `bulletin_${cardId}.pdf`)
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 2000))
      }
      toast({ title: "PDF non prêt", description: "Réessayez dans un instant.", variant: "destructive" })
    } catch (error) {
      toast({
        title: "Génération PDF impossible",
        description: userMessageOf(error),
        variant: "destructive",
      })
    }
  }

  const readinessForClass = readinessQuery.data?.find(
    (entry) => entry.classId === classId
  )
  const selectedPeriod = periods.find((period) => period.id === periodId)
  const historicalAmbiguity = conductAuditQuery.data?.find(period => period.gradingPeriodId === periodId)
  const completionSubjects = completionQuery.data?.subjects ?? []
  const completedSubjectsCount = completionSubjects.filter((subject) => subject.status === "completed").length
  const pendingSubjectsCount = completionSubjects.length - completedSubjectsCount
  const noEvaluationCount = completionSubjects.filter((subject) => subject.status === "completed" && subject.noEvaluation).length
  const allSubjectsCompleted = completionSubjects.length > 0 && completedSubjectsCount === completionSubjects.length
  const allStudentsAveraged = readinessForClass !== undefined && readinessForClass.studentsWithGeneralAverage >= readinessForClass.headcount && readinessForClass.headcount > 0
  const allStudentsHaveConduct = readinessForClass !== undefined && readinessForClass.studentsWithFinalConduct >= readinessForClass.headcount && readinessForClass.headcount > 0
  // Dernière période (T3/S2) : le serveur exige les décisions de fin d'année de tous les élèves avant la génération.
  const undecidedCount = readinessForClass?.studentsWithoutYearEndDecision ?? 0
  const cards = cardsQuery.data ?? []
  const publishedCount = cards.filter((card) => card.status === "published").length
  const hasGeneratedCards = cards.some(card => card.status === "generated")
  const hasAnnualAverage = cards.some(card => typeof card.annualAverage === "number")
  const classClosed = selectedPeriod?.closedClassIds?.includes(classId) === true
  // Une classe dont une réclamation a rouvert les bulletins peut les régénérer même si la période reste finalisée.
  const generationAvailable = Boolean(selectedPeriod?.bulletinGenerationAvailable) || isClassUnderCorrection(selectedPeriod, classId)
  const canWrite = !readOnlyClass && Boolean(selectedYear && selectedYear.status !== "closed")
  const canGenerate = hasPermission("report_cards.publish") && canWrite && generationAvailable && (!classClosed || hasGeneratedCards) && allSubjectsCompleted && allStudentsAveraged && allStudentsHaveConduct && undecidedCount === 0
  const preparationLoading = completionQuery.isLoading || readinessQuery.isLoading
  const preparationError = completionQuery.isError || readinessQuery.isError

  // Déclarer une matière « sans évaluation » n'a de sens qu'avant la génération des bulletins de la classe.
  // Relancer n'a de sens qu'avant la génération, sur une année ouverte.
  const canRemind = (hasPermission("report_cards.view") || hasPermission("report_cards.publish")) && canWrite && !classClosed && cards.length === 0
  const canDeclareEmpty = hasPermission("report_cards.publish") && !readOnlyClass && !classClosed && !hasGeneratedCards
    && Boolean(selectedYear && selectedYear.status === "active") && cards.length === 0

  const generationBlocker = (): string | null => {
    if (historicalYear) return "Cette année scolaire est clôturée."
    if (!generationAvailable) return "Sélectionnez une période dont la revue est ouverte pour générer les bulletins."
    if (classClosed && !hasGeneratedCards) return "Tous les bulletins sont publiés ou la revue est clôturée."
    if (!allSubjectsCompleted) {
      return pendingSubjectsCount > 0
        ? `Les moyennes de ${plural(pendingSubjectsCount, "matière")} ne sont pas validées. Les professeurs doivent ${pendingSubjectsCount > 1 ? "les" : "la"} clôturer avant de générer les bulletins.`
        : "Clôturez et validez les moyennes de chaque matière avant de générer."
    }
    if (!allStudentsAveraged) return `Calculez une moyenne générale pour tous les ${studentLabels.pluralLower} de la classe.`
    if (!allStudentsHaveConduct) return `Arrêtez la note finale de conduite de chaque ${studentLabels.singularLower} inscrit.`
    if (undecidedCount > 0) return `Dernière période : prenez d’abord la décision de fin d’année de ${plural(undecidedCount, studentLabels.singularLower)} dans « Fin d’année ».`
    return null
  }

  const statusCard = (() => {
    if (classClosed && !hasGeneratedCards) {
      return {
        tone: "success" as const,
        badge: "Revue clôturée",
        text: cards.length > 0 && publishedCount === cards.length ? "Tous les bulletins sont publiés et visibles par les parents." : "La revue de cette classe est clôturée pour cette période.",
      }
    }
    if (canGenerate) {
      return classClosed
        ? { tone: "info" as const, badge: "Bulletins générés", text: "Les bulletins générés peuvent être recalculés avant publication." }
        : { tone: "info" as const, badge: "Prête à générer", text: "Cette classe est prête à générer ses bulletins." }
    }
    if (hasGeneratedCards) return { tone: "info" as const, badge: "Bulletins générés", text: generationBlocker() ?? "Publiez les bulletins générés pour les rendre visibles aux parents." }
    return { tone: "warning" as const, badge: "Génération bloquée", text: generationBlocker() ?? "" }
  })()

  const steps: Step[] = (() => {
    const subjectsDone = allSubjectsCompleted
    const headcount = readinessForClass?.headcount ?? 0
    const averagesStep: Step = !subjectsDone
      ? { label: "Moyennes générales", state: "locked", detail: "En attente" }
      : { label: "Moyennes générales", state: allStudentsAveraged ? "done" : "todo", detail: `${readinessForClass?.studentsWithGeneralAverage ?? 0} / ${headcount}` }
    const conductStep: Step = !subjectsDone
      ? { label: "Conduites finales", state: "locked", detail: "En attente" }
      : { label: "Conduites finales", state: allStudentsHaveConduct ? "done" : "todo", detail: `${readinessForClass?.studentsWithFinalConduct ?? 0} / ${headcount}` }
    const publishedStep: Step = cards.length === 0
      ? { label: "Bulletins publiés", state: "locked", detail: "En attente" }
      : { label: "Bulletins publiés", state: publishedCount === cards.length ? "done" : "todo", detail: `${publishedCount} / ${cards.length}` }
    return [
      { label: "Matières validées", state: subjectsDone ? "done" : "todo", detail: `${completedSubjectsCount} / ${completionSubjects.length}` },
      averagesStep,
      conductStep,
      publishedStep,
    ]
  })()

  const normalizedSearch = cardSearch.trim().toLocaleLowerCase("fr")
  const visibleCards = useMemo(() => cards.filter((card) =>
    (cardStatus === "all" || card.status === cardStatus)
    && (!normalizedSearch || card.studentName.toLocaleLowerCase("fr").includes(normalizedSearch) || (card.studentMatricule ?? "").toLocaleLowerCase("fr").includes(normalizedSearch))
  ), [cards, cardStatus, normalizedSearch])
  const pageCards = visibleCards.slice((cardPage - 1) * CARDS_PAGE_SIZE, cardPage * CARDS_PAGE_SIZE)
  const classAverage = cards.length > 0 ? cards.reduce((sum, card) => sum + card.generalAverage, 0) / cards.length : null
  const periodShort = selectedPeriod ? shortPeriodLabel(selectedPeriod.label) : ""
  const canPublish = canWrite && hasPermission("report_cards.publish")

  const reclamationCell = (subject: CompletionSubject): ReactNode => {
    // Seule une réclamation en cours occupe la matière ; terminée, refusée ou annulée, on peut en ouvrir une autre.
    const claim = claimsQuery.data?.find((item) => item.subject_id === subject.subjectId && claimQueue(item) !== "done")
    if (claim) {
      return <Link to={`/academic/report-card-claims?claimId=${encodeURIComponent(claim.id)}`} className="inline-flex min-h-8 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Réclamation ${subject.subjectName} : ${CLAIM_STAGE_BADGE[claimStage(claim)].label}`}>
        <StatusBadge tone={CLAIM_STAGE_BADGE[claimStage(claim)].tone}>{CLAIM_STAGE_BADGE[claimStage(claim)].label}</StatusBadge>
      </Link>
    }
    if (subject.status === "completed" && (hasPermission("report_cards.view") || hasPermission("report_cards.publish"))) {
      return <Button asChild variant="outline" size="icon" className="h-10 w-10" title="Ouvrir une réclamation">
        <Link aria-label={`Ouvrir une réclamation en ${subject.subjectName}`} to={`/academic/report-card-claims?schoolYearId=${encodeURIComponent(schoolYearId)}&gradingPeriodId=${encodeURIComponent(periodId)}&classId=${encodeURIComponent(classId)}&subjectId=${encodeURIComponent(subject.subjectId)}`}>
          <MessageSquare className="h-4 w-4" />
        </Link>
      </Button>
    }
    return <span className="text-sm text-muted-foreground">Après validation</span>
  }

  const preparationTable = (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-6">Matière</TableHead>
            <TableHead>Professeur</TableHead>
            <TableHead>État</TableHead>
            <TableHead className="pr-6 text-right">Réclamation</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {completionSubjects.map((subject) => {
            const pending = subject.status !== "completed"
            return (
              <TableRow key={subject.subjectId} className={cn(pending && "bg-warning-tint hover:bg-warning-tint")}>
                <TableCell className="pl-6 font-semibold">{subject.subjectName}</TableCell>
                <TableCell>{subject.teacher ? <div><p>{subject.teacher.name}</p>{subject.teacher.matricule ? <p className="text-xs text-muted-foreground">{subject.teacher.matricule}</p> : null}</div> : <span className="text-muted-foreground">Non identifié</span>}</TableCell>
                <TableCell>
                  {pending ? (
                    <div className="space-y-1">
                      <StatusPill tone="warning">Moyennes non validées</StatusPill>
                      <p className="text-xs text-muted-foreground">{subject.calculationStarted ? "Moyennes calculées, révisables" : "Saisie en cours"}</p>
                      {(() => {
                        const last = remindersQuery.data?.find((reminder) => reminder.subjectId === subject.subjectId)?.lastReminderAt
                        return last ? <p className="text-xs text-muted-foreground">Relancé le {new Date(last).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan", dateStyle: "short", timeStyle: "short" })}</p> : null
                      })()}
                    </div>
                  ) : <StatusPill tone={subject.noEvaluation ? "neutral" : "success"}>{subject.noEvaluation ? "Sans évaluation" : "Moyennes validées"}</StatusPill>}
                </TableCell>
                <TableCell className="pr-6">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {pending && subject.teacher && canRemind ? (
                      <Button type="button" size="sm" className="min-h-10"
                        disabled={reminderMutation.isPending && reminderMutation.variables?.subjectId === subject.subjectId}
                        onClick={() => reminderMutation.mutate({ subjectId: subject.subjectId, name: subject.subjectName, force: false })}>
                        {reminderMutation.isPending && reminderMutation.variables?.subjectId === subject.subjectId
                          ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                        Relancer le professeur
                      </Button>
                    ) : null}
                    {pending && subject.evaluationCount === 0 && canDeclareEmpty
                      ? <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => setEmptySubject({ id: subject.subjectId, name: subject.subjectName })}>Déclarer sans évaluation</Button> : null}
                    {reclamationCell(subject)}
                  </div>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )

  return (
    <>
    <TourGuide steps={reportCardsTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
    <PageLayout
      title="Bulletins"
      subtitle="Génération figée par période, publication manuelle classe par classe."
      menuActionBanner={false}
    >
      {blockedAlerts.map((item) => {
        const klass = classes.find((entry) => entry.id === item.referenceId)
        return (
          <div key={item.id} role="status" className="flex flex-col gap-3 rounded-lg border border-warning-border bg-warning-tint px-4 py-3 text-warning-strong sm:flex-row sm:items-center">
            <CircleAlert className="hidden h-5 w-5 shrink-0 sm:block" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-semibold">{klass?.name} : génération bloquée.</span>{item.message ? <span className="sr-only sm:not-sr-only"> {item.message}</span> : null}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" className="min-h-10 border-warning-border bg-card text-warning-strong hover:bg-warning-soft hover:text-warning-strong"
                onClick={() => { setLevelId(""); setSelectedClassId(item.referenceId ?? "") }}>
                Voir la classe<ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-warning-strong hover:bg-warning-soft hover:text-warning-strong"
                aria-label={`Masquer le rappel de ${klass?.name ?? "cette classe"}`} onClick={() => setHiddenAlerts((current) => [...current, item.id])}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )
      })}

      <div className={cn(CARD, "grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4")} data-tour="report-cards-filters">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Label htmlFor="report-cards-year">Année scolaire</Label>
            {selectedYear ? <StatusPill tone={selectedYear.status === "active" ? "success" : "neutral"}>{selectedYear.status === "active" ? "Active" : selectedYear.status === "closed" ? "Clôturée" : "Brouillon"}</StatusPill> : null}
          </div>
          <Select value={schoolYearId} onValueChange={(value) => {
            setSelectedYearId(value)
            setLevelId("")
            setSelectedClassId("")
            setGradingPeriodId("")
          }}>
            <SelectTrigger id="report-cards-year" className="min-h-10"><SelectValue placeholder="Choisir une année" /></SelectTrigger>
            <SelectContent>
              {yearsQuery.isPending ? <SelectItem value="loading-years" disabled>Chargement des années…</SelectItem> : null}
              {yearsQuery.isError ? <SelectItem value="years-error" disabled>Années indisponibles</SelectItem> : null}
              {(yearsQuery.data ?? []).map((year) => (
                <SelectItem key={year.id} value={year.id}>{year.label}{year.status === "closed" ? " · clôturée" : ""}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="report-cards-level" className="flex min-h-6 items-center">Niveau</Label>
          <Select
            value={levelId || "all"}
            onValueChange={(value) => {
              const nextLevelId = value === "all" ? "" : value
              if (selectedClassId && nextLevelId && !classes.some((klass) => klass.id === selectedClassId && klass.level.id === nextLevelId)) {
                setSelectedClassId("")
              }
              setLevelId(nextLevelId)
            }}
          >
            <SelectTrigger id="report-cards-level" className="min-h-10"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les niveaux</SelectItem>
              {levelsQuery.isPending ? <SelectItem value="loading-levels" disabled>Chargement des niveaux…</SelectItem> : null}
              {levelsQuery.isError ? <SelectItem value="levels-error" disabled>Niveaux indisponibles</SelectItem> : null}
              {levels.map((level) => (
                <SelectItem key={level.id} value={level.id}>{level.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="report-cards-class" className="flex min-h-6 items-center gap-1">Classe <span aria-hidden="true" className="text-destructive">*</span><span className="sr-only"> (obligatoire)</span></Label>
          <Select value={classId} onValueChange={setSelectedClassId} disabled={!schoolYearId || classesQuery.isPending} required>
            <SelectTrigger id="report-cards-class" className="min-h-10" aria-required="true" aria-describedby={!classId ? "report-cards-class-help" : undefined}><SelectValue placeholder="Choisir une classe" /></SelectTrigger>
            <SelectContent>
              {classesQuery.isPending ? <SelectItem value="loading-classes" disabled>Chargement des classes…</SelectItem> : null}
              {classesQuery.isError ? <SelectItem value="classes-error" disabled>Classes indisponibles</SelectItem> : null}
              {filteredClasses.map((klass) => (
                <SelectItem key={klass.id} value={klass.id}>{klass.name}{!klass.isActive ? " · archivée" : ""}</SelectItem>
              ))}
              {classesQuery.isSuccess && filteredClasses.length === 0 ? (
                <SelectItem value="no-class" disabled>Aucune classe pour ce niveau</SelectItem>
              ) : null}
            </SelectContent>
          </Select>
          {!classId && !classesQuery.isPending ? <p id="report-cards-class-help" className="text-xs text-muted-foreground">Choisissez une classe pour continuer</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="report-cards-period" className="flex min-h-6 items-center">Période</Label>
          <Select
            value={periodId || "none"}
            onValueChange={(value) => setGradingPeriodId(value === "none" ? "" : value)}
            disabled={!schoolYearId || periodsQuery.isPending}
          >
            <SelectTrigger id="report-cards-period" className="min-h-10"><SelectValue placeholder="Choisir une période" /></SelectTrigger>
            <SelectContent>
              {periods.map((period) => (
                <SelectItem key={period.id} value={period.id} disabled={!historicalYear && !period.bulletinGenerationAvailable && !period.isClosed && !period.hasGeneratedCards}>{period.label}{isClassUnderCorrection(period, classId) ? " · en correction" : period.bulletinGenerationAvailable ? " · en revue" : period.isClosed ? " · finalisée" : historicalYear || period.hasGeneratedCards ? " · historique" : " · à venir"}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {historicalYear && selectedYear ? <p className="text-sm text-muted-foreground">Année {selectedYear.label} clôturée : consultation uniquement.</p> : null}

      {classesQuery.isPending || periodsQuery.isPending ? <div className="space-y-3"><Skeleton className="h-5 w-48" /><Skeleton className="h-24 w-full" /></div> : null}
      {classesQuery.isError || periodsQuery.isError || yearsQuery.isError ? <Alert variant="destructive"><AlertDescription>Impossible de charger les années, classes ou périodes. Réessayez dans un instant.</AlertDescription></Alert> : null}

      {!enabled && !classesQuery.isPending && !periodsQuery.isPending ? (
        classesQuery.isSuccess && classes.length === 0
          ? <EmptyState title={`Aucune classe pour ${selectedYear?.label ?? "cette année"}`} description="Cette année ne contient ni classe exploitable pour les bulletins ni bulletin historique." />
          : !classId
            ? <div className={cn(CARD, "p-5")}>
                <EmptyState headingLevel={2} icon={FileText} title="Choisissez une classe pour continuer" description="La classe est obligatoire : la préparation, la génération et les bulletins s’affichent après ce choix." classNameRendu="py-6" />
                {hasPermission("report_cards.publish") ? <div className="flex flex-wrap items-center justify-center gap-3 border-t pt-4">
                  <p id="report-cards-generate-reason" className="text-sm text-muted-foreground">Choisissez une classe pour générer les bulletins.</p>
                  <Button type="button" disabled aria-describedby="report-cards-generate-reason"><Sparkles className="mr-2 h-4 w-4" />Générer les bulletins</Button>
                </div> : null}
              </div>
            : <EmptyState title="Choisissez une période" description="Les bulletins s'afficheront ici." />
      ) : enabled ? (
        <>
          {historicalAmbiguity ? <Alert variant="destructive"><AlertDescription>
            Période historique à vérifier : {historicalAmbiguity.generatedCount} bulletin(s) non publié(s) et {historicalAmbiguity.publishedCount} publié(s) présentent une conduite absente ou une moyenne incohérente. Les bulletins publiés restent figés.
          </AlertDescription></Alert> : null}
          {preparationError ? (
            <Alert variant="destructive">
              <AlertDescription>Impossible de charger l’état de préparation de cette classe. Réessayez dans un instant.</AlertDescription>
            </Alert>
          ) : null}

          {!readOnlyClass && preparationLoading ? <div className={cn(CARD, "space-y-3 p-5")}><Skeleton className="h-6 w-64" /><Skeleton className="h-10 w-full" /></div> : null}

          {!readOnlyClass && !preparationLoading && readinessForClass?.headcount === 0 ? (
            <div className={cn(CARD, "p-5")}>
              <EmptyState title={`Aucun ${studentLabels.singularLower} confirmé`} description="La préparation des bulletins commencera après la confirmation d’une inscription dans cette classe et cette année." classNameRendu="py-4" />
              {hasPermission("report_cards.publish") ? <div className="flex justify-center"><Button type="button" disabled><Sparkles className="mr-2 h-4 w-4" />Générer les bulletins</Button></div> : null}
            </div>
          ) : null}

          {!readOnlyClass && !preparationLoading && readinessForClass && readinessForClass.headcount > 0 && completionSubjects.length > 0 ? (
            <section aria-labelledby="report-cards-status-title" data-tour="report-cards-generate"
              className={cn(CARD, "space-y-4 p-5", statusCard.tone === "warning" && "border-warning-border", statusCard.tone === "success" && "border-success-border")}>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                <span aria-hidden="true" className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-full",
                  statusCard.tone === "warning" && "bg-warning-soft text-warning-strong",
                  statusCard.tone === "success" && "bg-success-soft text-success-soft-foreground",
                  statusCard.tone === "info" && "bg-brand-soft text-brand-strong")}>
                  {statusCard.tone === "warning" ? <CircleAlert className="h-7 w-7" /> : statusCard.tone === "success" ? <CircleCheck className="h-7 w-7" /> : <Sparkles className="h-7 w-7" />}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id="report-cards-status-title" className="text-xl font-bold tracking-tight">{selectedClass?.name} · {selectedPeriod?.label}</h2>
                    <StatusPill tone={statusCard.tone}>{statusCard.badge}</StatusPill>
                  </div>
                  <p className="max-w-2xl text-sm text-muted-foreground">{statusCard.text}</p>
                </div>
                {hasPermission("report_cards.publish") ? (
                  <Button type="button" variant={canGenerate ? "default" : "secondary"} className="min-h-10 shrink-0"
                    onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending || !canGenerate}>
                    {generateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                    {classClosed ? "Recalculer les bulletins non publiés" : "Générer les bulletins"}
                  </Button>
                ) : null}
              </div>
              <ProgressSteps steps={steps} />
            </section>
          ) : null}

          {!readOnlyClass && !preparationLoading && !(readinessForClass?.headcount === 0) ? (
            completionSubjects.length === 0 ? (
              <div className={cn(CARD, "p-5")} data-tour="report-cards-readiness">
                <EmptyState title="Aucune matière pour ce niveau" description="Ajoutez les matières enseignées avant de préparer les bulletins." classNameRendu="py-6" />
              </div>
            ) : allSubjectsCompleted ? (
              <Collapsible open={preparationOpen} onOpenChange={setPreparationOpen} className={CARD} data-tour="report-cards-readiness">
                <div className="flex flex-wrap items-center gap-3 p-5">
                  <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-tint text-brand-strong"><ClipboardCheck className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-bold">Préparation de la classe</h2>
                    <p className="text-sm text-muted-foreground">{plural(completedSubjectsCount - noEvaluationCount, "matière validée", "matières validées")}{noEvaluationCount > 0 ? ` · ${noEvaluationCount} sans évaluation` : ""}</p>
                  </div>
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" className="min-h-10 text-brand-strong hover:text-brand-strong">
                      {preparationOpen ? "Masquer le détail" : "Voir le détail"}
                      <ChevronDown className={cn("ml-1.5 h-4 w-4 transition-transform", preparationOpen && "rotate-180")} aria-hidden="true" />
                    </Button>
                  </CollapsibleTrigger>
                </div>
                <CollapsibleContent className="border-t pb-2">{preparationTable}</CollapsibleContent>
              </Collapsible>
            ) : (
              <section className={CARD} data-tour="report-cards-readiness" aria-labelledby="report-cards-preparation-title">
                <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
                  <div>
                    <h2 id="report-cards-preparation-title" className="text-lg font-bold">Préparation de la classe</h2>
                    <p className="text-sm text-muted-foreground">Vérifiez les matières et les moyennes avant de générer les bulletins.</p>
                  </div>
                  <StatusPill tone="warning">{`${plural(pendingSubjectsCount, "matière")} à clôturer`}</StatusPill>
                </div>
                <div className="pb-2">{preparationTable}</div>
              </section>
            )
          ) : null}

          <section className={CARD} data-tour="report-cards-list" aria-labelledby="report-cards-list-title">
            <div className="flex flex-col gap-3 p-5 pb-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <h2 id="report-cards-list-title" className="text-lg font-bold">Bulletins de la classe</h2>
                {cards.length > 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {publishedCount > 0 ? plural(publishedCount, "bulletin publié", "bulletins publiés") : plural(cards.length, "bulletin généré", "bulletins générés")}
                    {publishedCount > 0 && publishedCount < cards.length ? ` sur ${cards.length}` : ""}
                    {classAverage !== null ? <> · moyenne de la classe <span className="font-semibold text-foreground">{formatAverage(classAverage)}/20</span></> : null}
                  </p>
                ) : null}
              </div>
              {cards.length > 0 ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input value={cardSearch} onChange={(event) => setCardSearch(event.target.value)} placeholder={`${studentLabels.singular} ou matricule`} aria-label={`Rechercher un ${studentLabels.singularLower} ou un matricule`} className="min-h-10 pl-9" />
                  </div>
                  <Select value={cardStatus} onValueChange={(value: "all" | "generated" | "published") => setCardStatus(value)}>
                    <SelectTrigger className="min-h-10 sm:w-48" aria-label="Statut des bulletins"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous les statuts</SelectItem>
                      <SelectItem value="generated">Générés</SelectItem>
                      <SelectItem value="published">Publiés</SelectItem>
                    </SelectContent>
                  </Select>
                  {canPublish && hasGeneratedCards ? <Button type="button" variant="outline" className="min-h-10"
                    onClick={() => bulkPublishMutation.mutate()} disabled={bulkPublishMutation.isPending}>
                    {bulkPublishMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    Publier tous les générés
                  </Button> : null}
                </div>
              ) : null}
            </div>
            {cards.length > 0 ? (
              <p className="flex items-start gap-2 px-5 pb-3 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Les bulletins publiés sont visibles par les parents. Une correction approuvée les retire et impose une nouvelle publication.
              </p>
            ) : null}
            {cardsQuery.isPending ? <div className="space-y-3 p-5 pt-0"><Skeleton className="h-5 w-48" /><Skeleton className="h-24 w-full" /></div>
              : cardsQuery.isError ? <div className="p-5 pt-0"><Alert variant="destructive"><AlertDescription>Impossible de charger les bulletins de cette classe.</AlertDescription></Alert></div>
              : cards.length === 0 ? (
                <div className="border-t">
                  <EmptyState
                    icon={FileText}
                    title="Aucun bulletin généré"
                    description={!readOnlyClass && completionSubjects.length > 0 && !allSubjectsCompleted
                      ? `Les bulletins seront disponibles dès que les ${completionSubjects.length} matières de la classe seront validées.`
                      : "Lancez d'abord la génération pour cette classe et cette période."}
                  />
                </div>
              ) : visibleCards.length === 0 ? (
                <div className="border-t"><EmptyState title="Aucun bulletin trouvé" description="Aucun bulletin ne correspond à la recherche ou au statut choisi." /></div>
              ) : (
                <>
                  <div className="overflow-x-auto border-t">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-5">Rang</TableHead>
                          <TableHead>{studentLabels.singular}</TableHead>
                          <TableHead>Moyenne {periodShort}</TableHead>
                          {hasAnnualAverage ? <TableHead>Moyenne annuelle</TableHead> : null}
                          {hasAnnualAverage ? <TableHead>Décision</TableHead> : null}
                          <TableHead>Statut</TableHead>
                          <TableHead className="pr-5 text-right"><span className="sr-only">Actions</span></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pageCards.map((card) => <ReportCardRow key={card.id} card={card} hasAnnualAverage={hasAnnualAverage} canPublish={canPublish} onDone={invalidate} onPdf={() => void pdfFor(card.id)} />)}
                      </TableBody>
                    </Table>
                  </div>
                  <ListPagination className="p-5" page={cardPage} pageSize={CARDS_PAGE_SIZE} total={visibleCards.length} noun="bulletins" onPageChange={setCardPage} />
                </>
              )}
          </section>
        </>
      ) : null}
      <AlertDialog open={Boolean(recentReminderSubject)} onOpenChange={(open) => { if (!open) setRecentReminderSubject(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Relancer encore le professeur de {recentReminderSubject?.name} ?</AlertDialogTitle>
            <AlertDialogDescription>
              {recentReminderSubject?.lastReminderAt
                ? `Une relance a déjà été envoyée le ${new Date(recentReminderSubject.lastReminderAt).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan", dateStyle: "short", timeStyle: "short" })}.`
                : "Une relance a déjà été envoyée il y a moins de 24 h."} Le professeur recevra une nouvelle notification.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-10">Annuler</AlertDialogCancel>
            <AlertDialogAction className="min-h-10" disabled={reminderMutation.isPending}
              onClick={(event) => { event.preventDefault(); if (recentReminderSubject) reminderMutation.mutate({ subjectId: recentReminderSubject.id, name: recentReminderSubject.name, force: true }) }}>
              {reminderMutation.isPending ? "Envoi…" : "Relancer quand même"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(emptySubject)} onOpenChange={(open) => { if (!open) setEmptySubject(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Déclarer {emptySubject?.name} sans évaluation ?</AlertDialogTitle>
            <AlertDialogDescription>
              La matière est validée à vide pour cette classe et cette période : sans moyenne, hors de la moyenne générale
              et absente des bulletins. Cette déclaration n'est possible que s'il n'existe aucune évaluation.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-10">Annuler</AlertDialogCancel>
            <AlertDialogAction className="min-h-10" disabled={noEvaluationMutation.isPending}
              onClick={(event) => { event.preventDefault(); if (emptySubject) noEvaluationMutation.mutate(emptySubject.id) }}>
              {noEvaluationMutation.isPending ? "Déclaration…" : "Déclarer sans évaluation"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
    </>
  )
}

function ReportCardRow({ card, hasAnnualAverage, canPublish, onDone, onPdf }: {
  card: ReportCardSummary
  hasAnnualAverage: boolean
  canPublish: boolean
  onDone: () => Promise<void>
  onPdf: () => void
}) {
  const rank = formatStudentRank(card.rank, card.rankTied)
  return (
    <TableRow>
      <TableCell className="pl-5" aria-label={`Rang : ${rank ?? "non renseigné"}`}>{rank ?? "-"}</TableCell>
      <TableCell>
        <div className="flex min-w-0 items-center gap-3">
          <Avatar className="h-9 w-9 shrink-0"><AvatarFallback className="bg-brand-tint text-xs font-semibold text-brand-strong">{getInitials(card.studentName)}</AvatarFallback></Avatar>
          <div className="min-w-0">
            <p className="truncate font-semibold">{card.studentName}</p>
            {card.studentMatricule ? <p className="text-xs text-muted-foreground">{card.studentMatricule}</p> : null}
          </div>
        </div>
      </TableCell>
      <TableCell className="whitespace-nowrap tabular-nums"><span className="text-base font-bold">{formatAverage(card.generalAverage)}</span><span className="text-xs text-muted-foreground">/20</span></TableCell>
      {hasAnnualAverage ? <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">{typeof card.annualAverage === "number" ? `${formatAverage(card.annualAverage)}/20` : "-"}</TableCell> : null}
      {hasAnnualAverage ? <TableCell>{card.yearEndDecision ? <StatusPill tone={DECISION_TONE[card.yearEndDecision]}>{DECISION_LABEL[card.yearEndDecision]}</StatusPill> : "-"}</TableCell> : null}
      <TableCell>{card.status === "published" ? <StatusPill tone="info">Publié</StatusPill> : <StatusPill tone="neutral">Généré</StatusPill>}</TableCell>
      <TableCell className="pr-5">
        <div className="flex items-center justify-end gap-2">
          {card.status === "generated" && canPublish ? <PublishOneButton cardId={card.id} onDone={onDone} /> : null}
          <Button type="button" size="icon" variant="outline" className="h-10 w-10" onClick={onPdf} aria-label={`PDF du bulletin de ${card.studentName}`} title="Télécharger le PDF">
            <FileDown className="h-4 w-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}

function PublishOneButton({ cardId, onDone }: { cardId: string; onDone: () => Promise<void> }) {
  const { toast } = useToast()
  const mutation = useMutation({
    mutationFn: () => publishReportCard(cardId),
    onSuccess: async () => {
      await onDone()
      toast({ title: "Bulletin publié" })
    },
    onError: (error) => toast({ title: "Publication impossible", description: userMessageOf(error), variant: "destructive", duration: 6000 }),
  })

  return (
    <Button
      type="button"
      size="sm"
      className="min-h-10"
      disabled={mutation.isPending}
      onClick={() => mutation.mutate()}
    >
      {mutation.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
      Publier
    </Button>
  )
}
