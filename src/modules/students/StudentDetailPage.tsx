import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import { Archive, CircleAlert, GraduationCap } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { getStudentAcademicSummary, listStudentDocuments } from "@/modules/enrollments/enrollments.api"
import { countMissingMandatoryDocuments, enrollmentStatusLabel } from "@/modules/enrollments/enrollments.helpers"
import { getFinancialStatus, requestPaymentReceipt } from "@/modules/finance/finance.api"
import { buildActivityFeed, buildTodoItems, filterDossierEventsForYear } from "@/modules/students/profile/activity-feed"
import { AbsencesTab } from "@/modules/students/profile/components/AbsencesTab"
import { ActivityTab } from "@/modules/students/profile/components/ActivityTab"
import { DossierTab } from "@/modules/students/profile/components/DossierTab"
import { NotificationsTab } from "@/modules/students/profile/components/NotificationsTab"
import { ParentsTab } from "@/modules/students/profile/components/ParentsTab"
import { PaymentsTab, type PaymentsFinance } from "@/modules/students/profile/components/PaymentsTab"
import { CountPill } from "@/modules/students/profile/components/profile-shared"
import { ReportCardsTab } from "@/modules/students/profile/components/ReportCardsTab"
import { ResultsTab } from "@/modules/students/profile/components/ResultsTab"
import { StudentProfileHeader } from "@/modules/students/profile/components/StudentProfileHeader"
import { useStudentDossier, usePublishedReportCards, useYearPayments } from "@/modules/students/profile/profile.queries"
import {
  excuseAbsence, getCurrentStudentProfile, getHistoricalStudentProfile, getStudentAbsenceRecords,
  type CurrentStudentProfile, type HistoricalStudentProfile, type StudentAbsenceRecord,
} from "@/modules/students/students.api"
import { ApiError } from "@/shared/api/client"
import { OfflineDisabledFieldset, PageLayout } from "@/shared/components"
import { EmptyState } from "@/shared/components/EmptyState"
import { BackIcon } from "@/shared/components/icons"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { TourGuide } from "@/shared/components/TourGuide"
import { usePdfExportJob } from "@/shared/hooks/usePdfExportJob"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useStudentLabel, useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { studentDetailTourSteps } from "@/shared/lib/tour-steps"
import { formatFcfa } from "@/shared/utils/formatting"
import { formatPersonName } from "@/shared/utils/person-name"
import { roundHalfUp } from "@/shared/utils/rounding"

const ABSENCE_HISTORY_RANGE = { from: "2000-01-01", to: "2100-12-31" } as const

const TAB_TRIGGER_CLASS = "min-h-12 shrink-0 px-4 data-[state=active]:bg-background"

export default function StudentDetailPage({ mode = "current" }: { mode?: "current" | "historical" }) {
  const historical = mode === "historical"
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { studentId = "" } = useParams<{ studentId: string }>()
  const studentLabel = useStudentLabel()
  const studentLabels = useStudentLabels()
  const { hasPermission } = usePermissions()
  const canViewSharedDocuments = hasPermission("students.documents")
  const canViewEnrollmentDocuments = hasPermission("enrollments.view")
  const canViewDocuments = canViewSharedDocuments || canViewEnrollmentDocuments
  const canEditStudent = !historical && hasPermission("students.edit")
  const canViewAttendance = hasPermission("attendance.view")
  const canViewFinance = hasPermission("tuition.view") || hasPermission("payments.view") || hasPermission("payments.record")
  const canViewPaymentMovements = hasPermission("payments.view")
  const canViewReportCards = hasPermission("report_cards.view")
  const canViewEvaluations = hasPermission("evaluations.view")
  const canExcuse = !historical && hasPermission("students.excuse")
  const tour = useTourGuide("student-detail", true)

  const [activeTab, setActiveTab] = useState("activity")
  const [selectedSchoolYearId, setSelectedSchoolYearId] = useState<string | null>(() => new URLSearchParams(location.search).get("year"))
  const [excuseDialogId, setExcuseDialogId] = useState<string | null>(null)
  const [excuseReason, setExcuseReason] = useState("")

  const studentQuery = useQuery<CurrentStudentProfile | HistoricalStudentProfile>({
    queryKey: ["students", "detail", studentId, historical ? "historical-profile" : "school-profile"],
    queryFn: async () => (historical ? getHistoricalStudentProfile(studentId) : getCurrentStudentProfile(studentId)),
    enabled: studentId.trim().length > 0,
    refetchOnMount: "always",
  })
  const hasStudent = Boolean(studentQuery.data)

  const academicSummaryQuery = useQuery({
    queryKey: ["students", studentId, "academic-history"],
    queryFn: () => getStudentAcademicSummary(studentId),
    // Aussi dans le profil courant : le bouton « Historique scolaire » n'y apparaît que s'il existe un historique.
    enabled: hasStudent,
  })
  // L'année en cours se consulte dans le profil courant : l'historique ne liste que les années passées.
  const academicYears = (academicSummaryQuery.data?.years ?? []).filter((year) => year.schoolYearStatus !== "active")
  const profile = studentQuery.data
  const preferredYearId = profile && "confirmedInActiveYear" in profile && profile.confirmedInActiveYear
    ? profile.activeSchoolYear?.id
    : profile && "latestConfirmedSchoolYear" in profile ? profile.latestConfirmedSchoolYear?.id : null
  const defaultYear = academicYears.find((year) => year.schoolYearId === preferredYearId)
    ?? academicYears.find((year) => year.enrollmentStatus === "confirmed")
    ?? academicYears[0]
  // Une année demandée par lien mais absente de l'historique (année en cours, ou inconnue) : on retombe sur l'année par défaut.
  const requestedYear = academicYears.find((year) => year.schoolYearId === selectedSchoolYearId) ?? null
  const selectedYearId = requestedYear?.schoolYearId ?? defaultYear?.schoolYearId ?? ""
  const selectedYear = academicYears.find((year) => year.schoolYearId === selectedYearId) ?? null
  const hasNoHistory = historical && academicSummaryQuery.isSuccess && academicYears.length === 0
  const noYearTitle = hasNoHistory ? "Aucun historique" : "Choisissez une année"
  const noYearDescription = (what: string) => hasNoHistory
    ? `Cet ${studentLabels.singularLower} n’a aucune année scolaire antérieure dans IvoirEdu. L’année en cours se consulte dans son profil.`
    : what

  const selectHistoricalYear = (value: string) => {
    setSelectedSchoolYearId(value)
    const params = new URLSearchParams(location.search)
    params.set("year", value)
    navigate(`${location.pathname}?${params.toString()}`, { replace: true })
  }

  const yearId = historical ? selectedYear?.schoolYearId : profile?.activeSchoolYear?.id
  const yearLabel = historical ? selectedYear?.schoolYearLabel : profile?.activeSchoolYear?.label
  const absenceRange = historical && selectedYear?.startDate && selectedYear?.endDate
    ? { from: selectedYear.startDate, to: selectedYear.endDate }
    : !historical && profile?.activeSchoolYear?.startDate && profile.activeSchoolYear.endDate
      ? { from: profile.activeSchoolYear.startDate, to: profile.activeSchoolYear.endDate }
      : ABSENCE_HISTORY_RANGE

  const financialQuery = useQuery({
    queryKey: ["finance", "financial-status", studentId, profile?.activeSchoolYear?.id],
    queryFn: () => getFinancialStatus(studentId, profile?.activeSchoolYear?.id ?? ""),
    enabled: !historical && canViewFinance && Boolean(profile?.activeSchoolYear?.id),
  })
  const enrollmentDocumentsQuery = useQuery({
    queryKey: ["enrollments", "documents", studentId],
    queryFn: () => listStudentDocuments(studentId),
    enabled: canViewEnrollmentDocuments && hasStudent,
  })
  const absenceRecordsQuery = useQuery({
    queryKey: ["students", "detail", studentId, "absence-records", absenceRange.from, absenceRange.to],
    queryFn: () => getStudentAbsenceRecords(studentId, absenceRange),
    enabled: canViewAttendance && hasStudent && (!historical || Boolean(selectedYear)),
  })
  const paymentsQuery = useYearPayments(studentId, yearId, canViewPaymentMovements && hasStudent && (!historical || selectedYear?.enrollmentStatus === "confirmed"))
  const reportCardsQuery = usePublishedReportCards(studentId, canViewReportCards && hasStudent)
  const dossierQuery = useStudentDossier(studentId, hasStudent)
  const receipt = usePdfExportJob({ fallbackFileName: "recu-paiement.pdf", startedMessage: "Le reçu est en cours de préparation.", successMessage: "Reçu téléchargé", errorMessage: "Impossible de générer le reçu." })

  const excuseAbsenceMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => excuseAbsence(id, reason),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["students", "detail", studentId] })
      setExcuseDialogId(null)
      setExcuseReason("")
      toast({ title: "Absence justifiée" })
    },
    onError: () => toast({ title: "Erreur", description: "Impossible de justifier l’absence", variant: "destructive" }),
  })

  const absenceRows: StudentAbsenceRecord[] = absenceRecordsQuery.data ?? []
  const roomByAbsenceId = new Map((profile?.recentAbsences ?? []).map((row) => [row.id, row.roomName]))
  const yearCards = (reportCardsQuery.data ?? []).filter((card) => !yearId || card.schoolYearId === yearId)
  const yearDossierEvents = filterDossierEventsForYear(dossierQuery.data?.events ?? [], yearId, historical ? absenceRange : null)

  const unexcused = absenceRows.filter((row) => row.status === "absent")
  const missingDocumentNames = (enrollmentDocumentsQuery.data ?? []).filter((document) => document.isMandatory && document.isActive !== false && document.status !== "provided").map((document) => document.documentTypeName)
  const finance = financialQuery.data
  const overdueAmount = !historical && finance?.standing === "late" ? Math.max(0, finance.cumulativeExpectedAtDate - finance.confirmedPaid) : null

  const availableTabs = new Set<string>([
    "activity", "informations",
    ...(canViewAttendance ? ["absences", "sms"] : []),
    ...(canViewEvaluations ? ["results"] : []),
    ...(canViewReportCards ? ["report-cards"] : []),
    ...(canViewPaymentMovements ? ["payments"] : []),
    ...(canViewDocuments ? ["documents"] : []),
  ])

  const feed = buildActivityFeed({
    dossierEvents: yearDossierEvents,
    absences: absenceRows,
    roomByAbsenceId,
    payments: canViewPaymentMovements ? paymentsQuery.data : undefined,
    reportCards: canViewReportCards ? yearCards : undefined,
    canDownloadReceipt: canViewPaymentMovements,
  })
  const todos = buildTodoItems({ overdueAmount, unexcusedAbsences: unexcused, missingDocuments: missingDocumentNames })

  const headcountByPeriodLabel = new Map(yearCards.map((card) => [card.periodLabel, card.classHeadcount]))
  const lastPaymentDate = (paymentsQuery.data ?? []).filter((payment) => payment.status === "confirmed").map((payment) => payment.paymentDate.slice(0, 10)).sort().pop() ?? null

  if (!studentId) {
    return (
      <div className="p-4 md:p-6">
        <Alert variant="destructive"><AlertDescription>{`Identifiant ${studentLabels.singularLower} manquant.`}</AlertDescription></Alert>
      </div>
    )
  }
  if (studentQuery.isLoading) {
    return (
      <div className="space-y-4 p-4 md:p-6" role="status" aria-label="Chargement de la fiche">
        <Skeleton className="h-10 w-52" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  if (studentQuery.isPaused && !studentQuery.data) {
    return <div className="p-4 md:p-6"><QueryErrorState className="[&_button]:min-h-12" title="Connexion indisponible" message={`Reconnectez-vous pour charger la fiche de l’${studentLabels.singularLower}.`} onRetry={() => void studentQuery.refetch()} /></div>
  }
  if (studentQuery.isError && !(studentQuery.error instanceof ApiError && studentQuery.error.status === 404)) {
    return <div className="p-4 md:p-6"><QueryErrorState className="[&_button]:min-h-12" title="Fiche indisponible" message={`Impossible de charger la fiche de l’${studentLabels.singularLower}. Réessayez dans un instant.`} onRetry={() => void studentQuery.refetch()} isRetrying={studentQuery.isFetching} /></div>
  }
  if (studentQuery.error instanceof ApiError && studentQuery.error.code === "STUDENT_NOT_CURRENTLY_ENROLLED") {
    return (
      <PageLayout title="Fiche scolaire indisponible">
        <Alert><AlertDescription>Ce profil ne fait pas partie des {studentLabels.pluralLower} scolarisés confirmés dans l’année scolaire active. Son historique scolaire reste consultable dans son dossier.</AlertDescription></Alert>
        <Button className="mt-4 min-h-12" onClick={() => navigate(`/students/${studentId}/history`)}>Historique scolaire</Button>
      </PageLayout>
    )
  }
  if (studentQuery.isError || !studentQuery.data) {
    return (
      <div className="p-4 md:p-6">
        <Alert variant="destructive"><AlertDescription>{`${studentLabels.singular} introuvable.`}</AlertDescription></Alert>
      </div>
    )
  }

  // Historique : on attend la liste des années avant d'afficher quoi que ce soit (pas de page complète puis masquée).
  if (historical && academicSummaryQuery.isLoading) {
    return (
      <div className="space-y-4 p-4 md:p-6" role="status" aria-label="Chargement du dossier historique">
        <Skeleton className="h-10 w-52" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const student = studentQuery.data
  const latestConfirmedSchoolYear = "latestConfirmedSchoolYear" in student ? student.latestConfirmedSchoolYear : null
  // Le redoublant dépend de l’inscription : en archive, seulement pour la dernière année confirmée.
  const showRepeating = !historical || (selectedYear?.schoolYearId ?? latestConfirmedSchoolYear?.id) === latestConfirmedSchoolYear?.id
  const parentSmsRows = student.parentSms.filter((row) => !historical || (selectedYear && row.date.slice(0, 10) >= selectedYear.startDate && row.date.slice(0, 10) <= selectedYear.endDate))
  const returnTo = new URLSearchParams(location.search).get("returnTo") || "/students"
  const className = historical ? selectedYear?.className ?? latestConfirmedSchoolYear?.className ?? null : student.className
  const resultsYearLabel = yearLabel ?? ""

  const historicalFinance: PaymentsFinance | undefined = selectedYear && selectedYear.totalDue !== null && selectedYear.confirmedPaid !== null && selectedYear.remainingDue !== null
    // La remise de l'année consultée vient du résumé annuel (avant le 06/12 elle était forcée à null : jamais affichée).
    ? { totalDue: selectedYear.totalDue, confirmedPaid: selectedYear.confirmedPaid, remainingDue: selectedYear.remainingDue, discountAmount: selectedYear.discountAmount ?? null }
    : undefined
  const paymentsFinance: PaymentsFinance | undefined = historical ? historicalFinance : finance

  const unexcusedCount = canViewAttendance && absenceRecordsQuery.isSuccess ? unexcused.length : 0
  const missingCount = enrollmentDocumentsQuery.isSuccess ? countMissingMandatoryDocuments(enrollmentDocumentsQuery.data) : 0
  const publishedCount = reportCardsQuery.isSuccess ? yearCards.length : 0

  // Aucune année antérieure : seule la zone d'information est affichée (pas d'onglets ni de pastilles sans objet).
  if (hasNoHistory) {
    return (
      <PageLayout
        title={`Dossier historique ${studentLabel.toLowerCase()}`}
        subtitle=""
        actions={<Button variant="outline" onClick={() => navigate(returnTo)}><BackIcon className="mr-2 h-4 w-4" />Retour</Button>}
      >
        <section aria-label="Historique scolaire indisponible" className="mx-auto max-w-2xl">
          <EmptyState
            icon={Archive}
            title="Aucun historique scolaire"
            description={`${formatPersonName({ lastName: student.lastName, firstName: student.firstName })} n’a aucune année scolaire antérieure enregistrée dans IvoirEdu. L’année en cours se consulte dans son profil.`}
          />
          <div className="mt-4 flex justify-center">
            <Button className="min-h-12" onClick={() => navigate(`/students/${studentId}`)}>Voir le profil de l’année en cours</Button>
          </div>
        </section>
      </PageLayout>
    )
  }

  return (
    <>
      <TourGuide steps={studentDetailTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
      <PageLayout
        title={historical ? `Dossier historique ${studentLabel.toLowerCase()}` : `Profil détaillé ${studentLabel.toLowerCase()}`}
        subtitle=""
        actions={
          <div className="flex flex-wrap justify-end gap-2">
            {historical ? (
              "confirmedInActiveYear" in student && student.confirmedInActiveYear
                ? <Button className="min-h-10" onClick={() => navigate(`/students/${studentId}`)}>Voir l’année active</Button>
                : null
            ) : academicYears.length > 0
              ? <Button className="min-h-10" onClick={() => navigate(`/students/${studentId}/history`)}>Historique scolaire</Button>
              : null}
            <Button variant="outline" onClick={() => navigate(returnTo)}>
              <BackIcon className="mr-2 h-4 w-4" />
              Retour
            </Button>
          </div>
        }
      >
        <OfflineDisabledFieldset showNotice={false}>
          <nav aria-label="Fil d’Ariane" className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>Dossiers {studentLabels.pluralLower}</span>
            <span aria-hidden="true">/</span>
            <span>{formatPersonName({ lastName: student.lastName, firstName: student.firstName })}</span>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-foreground">{historical ? `Historique scolaire${selectedYear?.schoolYearLabel ? ` · ${selectedYear.schoolYearLabel}` : ""}` : "Année en cours"}</span>
          </nav>

          {historical ? (
            <section className="mb-5 overflow-hidden rounded-lg border border-blue-200 bg-blue-50/70 dark:border-blue-900 dark:bg-blue-950/40" aria-label="Contexte du dossier historique">
              <div className="grid gap-4 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(15rem,22rem)] sm:items-center sm:px-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700">
                    <Archive className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Historique scolaire · lecture seule</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {student.activeSchoolYear && !("confirmedInActiveYear" in student && student.confirmedInActiveYear)
                        ? `Cet ${studentLabels.singularLower} n’est pas inscrit dans l’année scolaire en cours : ${student.activeSchoolYear.label}. `
                        : ""}
                      {latestConfirmedSchoolYear ? `Dernière année scolaire confirmée : ${latestConfirmedSchoolYear.label} · ${latestConfirmedSchoolYear.className}. Vous consultez les données ${selectedYear?.schoolYearLabel ?? latestConfirmedSchoolYear.label}.` : "Vous consultez un dossier scolaire archivé."}
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-end"><Badge variant="outline" className="gap-1.5 rounded-md px-2.5 py-1"><Archive className="h-3.5 w-3.5" aria-hidden="true" />Lecture seule</Badge></div>
                  <Label htmlFor="student-school-year">Année scolaire consultée</Label>
                  <Select value={selectedYearId} onValueChange={selectHistoricalYear} disabled={hasNoHistory}>
                    <SelectTrigger id="student-school-year" data-tour="student-detail-year" className="min-h-12 w-full bg-background">
                      <SelectValue placeholder={hasNoHistory ? "Aucune année antérieure" : "Choisir une année scolaire"} />
                    </SelectTrigger>
                    <SelectContent>
                      {academicYears.map((year) => <SelectItem key={year.schoolYearId} value={year.schoolYearId}>{year.schoolYearLabel} · {year.className}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </section>
          ) : null}

          <StudentProfileHeader
            student={student}
            className={className}
            yearLabel={yearLabel}
            isRepeating={showRepeating ? student.isRepeating : undefined}
            finance={historical ? undefined : finance}
            financeLoading={!historical && canViewFinance && financialQuery.isLoading}
            lastPaymentDate={lastPaymentDate}
          />
          {!historical && canViewFinance && financialQuery.isError ? (
            <div className="mt-4">
              <QueryErrorState title="Situation financière indisponible" message={financialQuery.error instanceof ApiError && financialQuery.error.code === "TUITION_PLAN_REQUIRED" ? "Les frais scolaires ne sont pas encore configurés pour cette année." : "Impossible de charger la situation financière."} onRetry={() => void financialQuery.refetch()} isRetrying={financialQuery.isFetching} />
            </div>
          ) : null}

          {historical && selectedSchoolYearId && !requestedYear && academicSummaryQuery.isSuccess ? (
            <Alert className="mt-4"><AlertDescription>L’année demandée n’est pas un historique (année en cours ou absente du dossier). Voici la dernière année disponible : {selectedYear?.schoolYearLabel}.</AlertDescription></Alert>
          ) : null}

          {student.historicalSources?.length ? (
            <section className="mt-4 grid gap-4 rounded-lg border border-dashed bg-muted/20 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(15rem,24rem)] sm:p-5" aria-label="Références historiques importées">
              <div>
                <h2 className="text-sm font-semibold">Références importées</h2>
                <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">{student.historicalSources.map((source) => <li key={source.schoolYearLabel}><span className="font-medium text-foreground">{source.schoolYearLabel}</span> · Ancienne classe : {source.oldClassName ?? "non renseignée"}</li>)}</ul>
              </div>
              <div className="flex gap-3 border-t pt-3 text-sm text-muted-foreground sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                <Archive className="mt-0.5 h-4 w-4 shrink-0 text-brand-strong" aria-hidden="true" />
                <p>Ces références complètent le dossier, mais ne constituent pas des inscriptions.</p>
              </div>
            </section>
          ) : null}

          {historical ? (
            <section className="mt-4 overflow-hidden rounded-lg border bg-card" aria-label={canViewFinance ? "Parcours scolaire et situation financière" : "Parcours scolaire"}>
              <header className="border-b bg-muted/20 px-4 py-4 sm:px-5">
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 text-brand-strong" aria-hidden="true" />
                  <CardTitle className="text-base">{canViewFinance ? "Parcours scolaire et situation financière" : "Parcours scolaire"}</CardTitle>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Les données affichées correspondent à l’année sélectionnée dans le dossier historique.</p>
              </header>
              <div className="space-y-3 p-4 sm:p-5">
                {academicSummaryQuery.isLoading ? <Skeleton className="h-24 w-full" /> : null}
                {academicSummaryQuery.isError ? <QueryErrorState title="Historique indisponible" message="Impossible de charger les années scolaires." onRetry={() => void academicSummaryQuery.refetch()} /> : null}
                {academicSummaryQuery.data && academicYears.length === 0 ? <EmptyState title="Aucune année antérieure" description={`Ce dossier n’a pas encore d’historique : l’année en cours se consulte dans le profil de l’${studentLabels.singularLower}.`} /> : null}
                {academicYears.filter((year) => year.schoolYearId === selectedYear?.schoolYearId).map((year) => {
                  const hasFinancialData = [year.totalDue, year.confirmedPaid, year.remainingDue].some((value) => value !== null)
                  return (
                    <article key={year.schoolYearId} className="border-t pt-4 first:border-t-0 first:pt-0">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2"><strong className="text-base">{year.schoolYearLabel}</strong><span className="text-muted-foreground">· {year.className}</span><Badge variant="outline">{year.enrollmentStatus ? enrollmentStatusLabel[year.enrollmentStatus] : "Classe historique"}</Badge></div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                            <span>Moyenne annuelle : <strong className="text-foreground">{typeof year.annualAverage === "number" ? `${roundHalfUp(year.annualAverage, 2).toFixed(2)}/20` : "non disponible"}</strong></span>
                            <span>Décision de fin d’année : <Badge variant="outline" className="ml-1 text-sm font-semibold text-foreground">{year.decision}</Badge></span>
                          </p>
                        </div>
                        <p className="text-sm text-muted-foreground">Année consultée</p>
                      </div>
                      {canViewFinance && hasFinancialData ? (
                        <dl className="mt-4 grid divide-y rounded-md border bg-muted/20 text-sm sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
                          <div className="p-3"><dt className="text-muted-foreground">Total dû</dt><dd className="mt-1 font-semibold tabular-nums">{year.totalDue === null ? "Non disponible" : formatFcfa(year.totalDue)}</dd></div>
                          <div className="p-3"><dt className="text-muted-foreground">Paiements confirmés</dt><dd className="mt-1 font-semibold tabular-nums">{year.confirmedPaid === null ? "Non disponible" : formatFcfa(year.confirmedPaid)}</dd></div>
                          <div className="p-3"><dt className="text-muted-foreground">Reste à régler</dt><dd className="mt-1 font-semibold tabular-nums">{year.remainingDue === null ? "Non disponible" : formatFcfa(year.remainingDue)}</dd></div>
                        </dl>
                      ) : canViewFinance ? (
                        <div className="mt-4 flex gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                          <p><span className="font-medium">Situation financière indisponible pour {year.schoolYearLabel}.</span> {year.enrollmentStatus && year.enrollmentStatus !== "confirmed" ? "Cette inscription n’est pas encore confirmée." : year.financialStatus === "not_configured" ? "Les frais de cette année ne sont pas configurés." : "Aucun total annuel fiable ne peut être affiché."}</p>
                        </div>
                      ) : null}
                    </article>
                  )
                })}
              </div>
            </section>
          ) : null}

          <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-6 space-y-4">
            <TabsList data-tour="student-detail-tabs" className="grid grid-cols-8 h-auto w-full justify-center gap-1 overflow-x-auto rounded-lg border bg-muted/60 p-1">
              <TabsTrigger value="activity" className={TAB_TRIGGER_CLASS}>Fil d'activité</TabsTrigger>
              {canViewAttendance ? (
                <TabsTrigger value="absences" className={TAB_TRIGGER_CLASS}>
                  Absences{unexcusedCount > 0 ? <CountPill count={unexcusedCount} tone="warning" label={`${unexcusedCount} absence${unexcusedCount > 1 ? "s" : ""} non justifiée${unexcusedCount > 1 ? "s" : ""}`} /> : null}
                </TabsTrigger>
              ) : null}
              {canViewEvaluations ? <TabsTrigger value="results" className={TAB_TRIGGER_CLASS}>Résultats</TabsTrigger> : null}
              {canViewReportCards ? (
                <TabsTrigger value="report-cards" className={TAB_TRIGGER_CLASS}>
                  Bulletins{publishedCount > 0 ? <CountPill count={publishedCount} tone="neutral" label={`${publishedCount} bulletin${publishedCount > 1 ? "s" : ""} publié${publishedCount > 1 ? "s" : ""}`} /> : null}
                </TabsTrigger>
              ) : null}
              {canViewPaymentMovements ? <TabsTrigger value="payments" className={TAB_TRIGGER_CLASS}>Paiements</TabsTrigger> : null}
              {canViewDocuments ? (
                <TabsTrigger value="documents" className={TAB_TRIGGER_CLASS}>
                  Dossier{missingCount > 0 ? <CountPill count={missingCount} tone="warning" label={`${missingCount} pièce${missingCount > 1 ? "s" : ""} obligatoire${missingCount > 1 ? "s" : ""} manquante${missingCount > 1 ? "s" : ""}`} /> : null}
                </TabsTrigger>
              ) : null}
              <TabsTrigger value="informations" className={TAB_TRIGGER_CLASS}>Infos parents</TabsTrigger>
              {canViewAttendance ? <TabsTrigger value="sms" className={TAB_TRIGGER_CLASS}>Notifications</TabsTrigger> : null}
            </TabsList>

            <TabsContent value="activity" className="space-y-4">
              {historical && !selectedYear ? <EmptyState title={noYearTitle} description={noYearDescription("La chronologie annuelle s’affichera pour l’année sélectionnée.")} /> : (
                <ActivityTab
                  items={feed}
                  todos={todos}
                  isLoading={dossierQuery.isLoading}
                  isError={dossierQuery.isError}
                  onRetry={() => void dossierQuery.refetch()}
                  availableTabs={availableTabs}
                  onOpenTab={setActiveTab}
                  onReceipt={(paymentId) => void receipt.launch(() => requestPaymentReceipt(paymentId))}
                  isReceiptRunning={receipt.isRunning}
                />
              )}
            </TabsContent>

            {canViewAttendance ? (
              <TabsContent value="absences" className="space-y-4">
                <AbsencesTab
                  rows={absenceRows}
                  isLoading={absenceRecordsQuery.isLoading}
                  isError={absenceRecordsQuery.isError}
                  onRetry={() => void absenceRecordsQuery.refetch()}
                  canExcuse={canExcuse}
                  onExcuse={setExcuseDialogId}
                  range={absenceRange}
                  yearLabel={yearLabel}
                />
              </TabsContent>
            ) : null}

            {canViewEvaluations ? (
              <TabsContent value="results" className="space-y-4">
                {yearId && resultsYearLabel
                  ? <ResultsTab studentId={student.id} schoolYearId={yearId} schoolYearLabel={resultsYearLabel} headcountByPeriodLabel={headcountByPeriodLabel} />
                  : <EmptyState title={noYearTitle} description={noYearDescription("Les notes de l’année sélectionnée s’afficheront ici.")} />}
              </TabsContent>
            ) : null}

            {canViewReportCards ? (
              <TabsContent value="report-cards" className="space-y-4">
                {historical && !selectedYear
                  ? <EmptyState title={noYearTitle} description={noYearDescription("Les bulletins publiés apparaîtront pour l’année sélectionnée.")} />
                  : <ReportCardsTab studentId={student.id} schoolYearId={yearId ?? null} className={className} canViewResults={canViewEvaluations} />}
              </TabsContent>
            ) : null}

            {canViewPaymentMovements ? (
              <TabsContent value="payments" className="space-y-4">
                {yearId && resultsYearLabel && (!historical || selectedYear?.enrollmentStatus === "confirmed")
                  ? (paymentsFinance || !historical
                    ? <PaymentsTab
                        studentId={student.id}
                        classId={student.classId}
                        schoolYearId={yearId}
                        schoolYearLabel={resultsYearLabel}
                        finance={paymentsFinance}
                        financeLoading={!historical && financialQuery.isLoading}
                        financeError={!historical && financialQuery.isError}
                        onRetryFinance={() => void financialQuery.refetch()}
                        canViewTuition={!historical && hasPermission("tuition.view")}
                      />
                    : <EmptyState title="Compte de scolarité indisponible" description="Aucun total annuel fiable ne peut être affiché pour cette année." />)
                  : <EmptyState title="Aucun paiement annuel à consulter" description="Choisissez une inscription confirmée pour consulter ses paiements et remises." />}
              </TabsContent>
            ) : null}

            {canViewDocuments ? (
              <TabsContent value="documents" className="space-y-4">
                <DossierTab
                  studentId={student.id}
                  canViewShared={canViewSharedDocuments}
                  canViewEnrollment={canViewEnrollmentDocuments}
                  canManageShared={!historical && canViewSharedDocuments}
                  canManageEnrollment={!historical && hasPermission("enrollments.edit")}
                  historical={historical}
                />
              </TabsContent>
            ) : null}

            <TabsContent value="informations" className="space-y-4">
              <ParentsTab studentId={student.id} student={student} canEdit={canEditStudent} canManageAccess={canEditStudent} />
            </TabsContent>

            {canViewAttendance ? (
              <TabsContent value="sms" className="space-y-4">
                <NotificationsTab studentId={student.id} rows={parentSmsRows} canRetry={!historical} />
              </TabsContent>
            ) : null}
          </Tabs>

          <Dialog open={excuseDialogId !== null} onOpenChange={(open) => { if (!open) { setExcuseDialogId(null); setExcuseReason("") } }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Justifier l’absence</DialogTitle>
                <DialogDescription>{`Saisissez le motif de la justification. Il sera enregistré sur le dossier de l’${studentLabels.singularLower}.`}</DialogDescription>
              </DialogHeader>
              <Label htmlFor="student-excuse-reason" className="sr-only">Motif</Label>
              <Textarea id="student-excuse-reason" placeholder="Motif de la justification…" value={excuseReason} onChange={(event) => setExcuseReason(event.target.value)} rows={4} />
              <DialogFooter>
                <Button variant="outline" className="min-h-11" onClick={() => { setExcuseDialogId(null); setExcuseReason("") }} disabled={excuseAbsenceMutation.isPending}>Annuler</Button>
                <Button
                  className="min-h-11"
                  disabled={!excuseReason.trim() || excuseAbsenceMutation.isPending}
                  onClick={() => { if (excuseDialogId) excuseAbsenceMutation.mutate({ id: excuseDialogId, reason: excuseReason.trim() }) }}
                >
                  {excuseAbsenceMutation.isPending ? "Enregistrement…" : "Confirmer"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </OfflineDisabledFieldset>
      </PageLayout>
    </>
  )
}
