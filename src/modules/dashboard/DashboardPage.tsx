import { toastError } from "@/shared/lib/error-toast"
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Bell, CheckCircle2, CircleX, ClipboardCheck, Flag, Info, MapPin, RefreshCw } from "lucide-react"
import { Link, useLocation, useNavigate } from "react-router-dom"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { ResumeSetupCard } from "@/modules/onboarding/ResumeSetupCard"
import { schoolInfoQuery } from "@/shared/api/school-info.query"
import { listSchoolYears, type SchoolYear } from "@/modules/academic/academic.api"
import {
  getAttendanceHistory,
  getDashboardCounts,
  getDashboardActionItems,
  resolveDashboardActionItem,
  getTodayAttendance,
  type DashboardCourseItem,
} from "@/modules/dashboard/dashboard.api"
import { EmptyState, emptyStateIcons } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { OfflineGuard } from "@/shared/components/OfflineGuard"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { NotificationsPanel, type NotificationPanelItem } from "@/shared/components/layout/NotificationsPanel"
import { actionItemToNotification } from "./dashboard-action-notifications"
import { useAuthStore } from "@/shared/store/auth.store"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { apiClient } from "@/shared/api/client"
import { HEADER_CONTROL_HEIGHT, HeaderAction, PageHeader } from "@/shared/components/PageHeader"
import { formatDateTimeFr } from "@/shared/utils/formatting"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { dashboardTourSteps } from "@/shared/lib/tour-steps"
import { dashboardStatsQuery, financialSummaryQuery } from "@/modules/dashboard/dashboard.queries"

const loadOverviewTab = () => import("@/modules/dashboard/tabs/OverviewTab")
const OverviewTab = lazy(() => loadOverviewTab().then(m => ({ default: m.OverviewTab })))

const LAST_DASHBOARD_REFRESH_STORAGE_KEY = "edutrack.dashboard.last-refresh"

function lastDashboardRefreshStorageKey(tenantId: string) {
  return `${LAST_DASHBOARD_REFRESH_STORAGE_KEY}:${tenantId}`
}

function readLastDashboardRefresh(storageKey: string): Date | null {
  try {
    const value = window.localStorage.getItem(storageKey)
    if (!value) return null
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  } catch {
    return null
  }
}

import {
  QUERY_STALE_TIME,
  TODAY_REFETCH_INTERVAL,
  buildCourseDateTime,
  courseStatusMeta,
  formatHours,
  formatToday,
  hasCourseStartedFor15Minutes,
  isPresentLikeCourse,
  selectTodayCourses,
} from "./dashboard.helpers"
import { useMinuteClock } from "./useMinuteClock"
import { withMatricule } from "@/shared/utils/person-name"
import { isPeriodSelectable, periodStateLabel } from "@/modules/academic/period-state"

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-60" />
        <Skeleton className="h-4 w-72" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-36 rounded-xl" />
        ))}
      </div>

      <Skeleton className="h-60 rounded-xl" />
      <Skeleton className="h-72 rounded-xl" />
      <Skeleton className="h-72 rounded-xl" />
    </div>
  )
}

export function TodayPresenceList({
  courses,
  expanded,
  date,
}: {
  courses: DashboardCourseItem[]
  expanded: boolean
  date: string
}) {
  const now = useMinuteClock()
  const { visible: visibleCourses, total } = useMemo(
    () => selectTodayCourses(courses, date, now, expanded),
    [courses, date, now, expanded]
  )

  if (total === 0) {
    return (
      <EmptyState
        icon={emptyStateIcons.noCourses}
        title="Aucun créneau aujourd'hui"
        message="Aucun cours n'est planifié aujourd'hui. Vérifiez l'emploi du temps si une classe devait avoir cours."
      />
    )
  }
  if (visibleCourses.length === 0) {
    return (
      <EmptyState
        icon={emptyStateIcons.noCourses}
        title="Aucun cours en ce moment"
        message="Aucun cours entre 2 h avant et 2 h après l'heure actuelle. « Afficher tout » montre la journée complète."
      />
    )
  }

  return (
    <div className="space-y-2" data-testid="dashboard-today-presence-list">
      {visibleCourses.map((course) => {
        const status = courseStatusMeta[course.status ?? "default"] ?? courseStatusMeta.default
        const presentLike = isPresentLikeCourse(course)
        const showPointageBadge = presentLike && hasCourseStartedFor15Minutes(date, course.startTime, now)
        const roomStatusClassName = course.roomMismatch
          ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
          : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
        const pointageStatusClassName = course.studentRollcallDone
          ? "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-200"
          : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
        const endTimeStatusClassName = course.roomScanEndAt
          ? "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/50 dark:bg-violet-950/40 dark:text-violet-200"
          : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        return (
          <div
            key={course.id}
            className="animate-fade-in rounded-lg border border-border p-3 transition hover:bg-muted/40"
            data-testid="dashboard-presence-row"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{withMatricule(course.teacherName, course.teacherMatricule)}</p>
                <p className="truncate text-sm text-muted-foreground">{course.subject} • {course.className}</p>
              </div>
              <Badge variant="outline" className={status.className}>
                {status.label}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {formatHours(course.startTime)} - {formatHours(course.endTime)} • {course.roomName}
            </p>
            {presentLike ? (
              <div className="mt-3 flex flex-wrap gap-1.5 sm:gap-2" data-testid="dashboard-presence-badges">
                <Badge variant="outline" className={`max-w-full gap-1 px-2 py-1 text-xs leading-none ${roomStatusClassName}`}>
                  {course.roomMismatch ? <CircleX className="h-3 w-3 shrink-0" /> : <MapPin className="h-3 w-3 shrink-0" />}
                  <span className="truncate">{course.roomMismatch ? "Salle incorrecte" : "Salle correcte"}</span>
                </Badge>
                {showPointageBadge ? (
                  <Badge variant="outline" className={`max-w-full gap-1 px-2 py-1 text-xs leading-none ${pointageStatusClassName}`}>
                    {course.studentRollcallDone ? <ClipboardCheck className="h-3 w-3 shrink-0" /> : <CircleX className="h-3 w-3 shrink-0" />}
                    <span className="truncate">{course.studentRollcallDone ? "Pointage effectué" : "Pointage non effectué"}</span>
                  </Badge>
                ) : null}
                <Badge variant="outline" className={`max-w-full gap-1 px-2 py-1 text-xs leading-none ${endTimeStatusClassName}`}>
                  {course.roomScanEndAt ? <Flag className="h-3 w-3 shrink-0" /> : <CircleX className="h-3 w-3 shrink-0" />}
                  <span className="truncate">{course.roomScanEndAt ? "Heure de fin spécifiée" : "Heure de fin non spécifiée"}</span>
                </Badge>
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export type TodayStudentAbsenceItem = {
  studentId: string
  studentName: string
  studentMatricule: string | null
  className: string
  createdAt: string
  smsStatus: "queued" | "sent" | "failed" | "delivered" | null
}

export function TodayStudentAbsenceList({
  items,
  onOpenStudent,
  expanded,
}: {
  items: TodayStudentAbsenceItem[]
  onOpenStudent: (studentId: string) => void
  expanded: boolean
}) {
  const studentLabels = useStudentLabels()
  const visibleItems = expanded ? items : items.slice(0, 5)

  if (items.length === 0) {
    return (
      <EmptyState
        icon={emptyStateIcons.allGood}
        title="Aucune absence aujourd'hui"
        message={`Aucun ${studentLabels.singularLower} n'a été marqué absent pour le moment. Les nouvelles absences apparaîtront ici en temps réel.`}
      />
    )
  }

  const statusClass = (status: TodayStudentAbsenceItem["smsStatus"]) => {
    if (status === "sent" || status === "delivered") {
      return "border-green-200 bg-green-50 text-green-700"
    }
    if (status === "failed") {
      return "border-amber-200 bg-amber-50 text-amber-900"
    }
    return "border-red-200 bg-red-50 text-red-700"
  }

  const statusLabel = (status: TodayStudentAbsenceItem["smsStatus"]) => {
    if (status === "sent" || status === "delivered") {
      return "Notifié"
    }
    if (status === "failed") {
      return "Échec"
    }
    return "Non notifié"
  }

  return (
    <div className="space-y-2">
      {visibleItems.map((item) => (
        <Button
          key={`${item.studentId}-${item.createdAt}`}
          type="button"
          variant="ghost"
          className="h-auto w-full justify-start rounded-lg border border-border p-3"
          onClick={() => onOpenStudent(item.studentId)}
        >
          <div className="flex w-full items-center justify-between gap-2 text-left">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{withMatricule(item.studentName, item.studentMatricule)}</p>
              <p className="truncate text-xs text-muted-foreground">
                {item.className} • {new Date(item.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
              </p>
            </div>
            <Badge variant="outline" className={statusClass(item.smsStatus)}>
              {statusLabel(item.smsStatus)}
            </Badge>
          </div>
        </Button>
      ))}
    </div>
  )
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const user = useAuthStore((state) => state.user)
  const permissions = useAuthStore((state) => state.permissions)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [refreshSuccess, setRefreshSuccess] = useState(false)
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [gradingPeriodId, setGradingPeriodId] = useState("")
  const studentLabels = useStudentLabels()
  const isDirector = user?.role === "director"
  const tour = useTourGuide("dashboard", isDirector)

  const canViewFinance = isDirector || permissions.includes("payments.view")
  const canViewTeachers = isDirector || permissions.includes("teachers.view")
  const canViewAcademic = isDirector || permissions.includes("evaluations.view")
  // Mêmes règles que l'API (`/dashboard/pilotage`) : élèves = students.view ou attendance.view, professeurs = teachers.view ou attendance.view.
  const canViewStudentCounts = isDirector || permissions.includes("students.view") || permissions.includes("attendance.view")
  const canViewTeacherCounts = isDirector || permissions.includes("teachers.view") || permissions.includes("attendance.view")
  const canViewAttendance = isDirector || permissions.includes("attendance.view")
  const canViewValidations = isDirector || permissions.includes("validations.view")
  const canViewSchedule = isDirector || permissions.includes("schedule.view")
  const canViewSubscriptions =
    isDirector ||
    permissions.includes("subscriptions.view") ||
    permissions.includes("subscriptions.revenue")

  const todayQuery = useQuery({
    queryKey: ["dashboard", "today-v3"],
    queryFn: getTodayAttendance,
    staleTime: QUERY_STALE_TIME,
    refetchInterval: TODAY_REFETCH_INTERVAL,
    retry: false,
    enabled: canViewAttendance,
  })

  const countsQuery = useQuery({
    queryKey: ["dashboard", "counts-v3"],
    queryFn: getDashboardCounts,
    staleTime: QUERY_STALE_TIME,
    retry: false,
    // Compte professeurs ET élèves : sans ces deux permissions, l'API répond 403 (et le chiffre ne doit pas s'afficher).
    enabled: isDirector || (permissions.includes("teachers.view") && permissions.includes("students.view")),
  })

  const historyQuery = useQuery({
    queryKey: ["dashboard", "history-v3", 7],
    queryFn: () => getAttendanceHistory(7),
    staleTime: QUERY_STALE_TIME,
    retry: false,
    enabled: canViewAttendance,
  })


  // Même entrée de cache que le libellé élève et le droit d'export : un seul GET /school/info.
  const schoolQuery = useQuery({ ...schoolInfoQuery, retry: false })

  const schoolYearsQuery = useQuery({
    queryKey: ["academic", "school-years"],
    queryFn: listSchoolYears,
    staleTime: QUERY_STALE_TIME,
    retry: false,
  })

  // Le tableau de bord travaille toujours sur l'année active (pas de sélecteur d'année).
  const activeYear = schoolYearsQuery.data?.find((year) => year.status === "active")
  const schoolYearId = activeYear?.id ?? ""
  const noActiveYear = schoolYearsQuery.isSuccess && !activeYear

  const gradingPeriodsQuery = useQuery({
    queryKey: ["academic", "grading-periods", schoolYearId],
    queryFn: async () => {
      const response = await apiClient.get<{ gradingPeriods?: Array<{ id: string; schoolYearId?: string; school_year_id?: string; label: string; orderIndex?: number; order_index?: number; startDate?: string; start_date?: string; endDate?: string; end_date?: string; notesEntryOpen?: boolean; conductReviewOpen?: boolean; isClosed?: boolean; isCurrent?: boolean; isCompleted?: boolean }> }>("/grading-periods")
      return (response.data.gradingPeriods ?? [])
        .filter((period) => (period.schoolYearId ?? period.school_year_id) === schoolYearId)
        .map((period) => ({
          ...period,
          isCompleted: period.isCompleted ?? false,
          isCurrent: period.isCurrent ?? false,
          notesEntryOpen: period.notesEntryOpen ?? false,
          conductReviewOpen: period.conductReviewOpen ?? false,
          isClosed: period.isClosed ?? false,
        }))
    },
    enabled: Boolean(schoolYearId) && (isDirector || permissions.includes("school_years.view")),
    staleTime: QUERY_STALE_TIME,
    retry: false,
  })

  // Audit F-T11-04 : le code de l'onglet et ses données partaient en dernier (après l'année
  // scolaire puis le téléchargement du module). On les lance dès que possible, en parallèle.
  useEffect(() => {
    void loadOverviewTab()
  }, [])
  useEffect(() => {
    if (canViewAttendance) void queryClient.prefetchQuery(dashboardStatsQuery)
  }, [canViewAttendance, queryClient])
  useEffect(() => {
    if (canViewFinance && schoolYearId) void queryClient.prefetchQuery(financialSummaryQuery(schoolYearId))
  }, [canViewFinance, schoolYearId, queryClient])

  // Seules les données structurantes (en-tête + compteurs globaux) gatent le
  // skeleton plein écran. Chaque autre bloc gère son propre chargement / erreur
  // via QueryErrorState : une requête lente ou en échec ne doit pas bloquer
  // l'affichage des sections déjà prêtes.
  const isInitialLoading = countsQuery.isLoading || schoolQuery.isLoading

  const schoolName = schoolQuery.data?.name?.trim() || "École"
  const refreshStorageKey = user?.tenantId ? lastDashboardRefreshStorageKey(user.tenantId) : null

  useEffect(() => {
    if (!refreshStorageKey) return
    setLastRefreshedAt(readLastDashboardRefresh(refreshStorageKey))
  }, [refreshStorageKey])

  useEffect(() => {
    const state = location.state as { openNotifications?: boolean } | null
    if (!state?.openNotifications) {
      return
    }

    setNotificationsOpen(true)
    navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    if (!refreshSuccess) return
    const timer = window.setTimeout(() => setRefreshSuccess(false), 1200)
    return () => window.clearTimeout(timer)
  }, [refreshSuccess])

  useEffect(() => {
    if (gradingPeriodId || !gradingPeriodsQuery.data?.length) return
    const today = new Date().toISOString().slice(0, 10)
    const startedPeriods = gradingPeriodsQuery.data.filter((period) => {
      const startDate = period.startDate ?? period.start_date
      return Boolean(startDate && startDate <= today)
    })
    const selectedPeriod = gradingPeriodsQuery.data.find((period) => period.isCurrent)
      ?? startedPeriods.sort((left, right) => (right.orderIndex ?? right.order_index ?? 0) - (left.orderIndex ?? left.order_index ?? 0))[0]
    if (selectedPeriod) setGradingPeriodId(selectedPeriod.id)
  }, [gradingPeriodId, gradingPeriodsQuery.data])

  const handleDashboardRefresh = useCallback(async () => {
    try {
      setIsRefreshing(true)
      setRefreshSuccess(false)
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["dashboard"], type: "active" }),
        queryClient.refetchQueries({ queryKey: schoolInfoQuery.queryKey, type: "active" }),
        queryClient.refetchQueries({ queryKey: ["dashboard-stats"], type: "active" }),
        queryClient.refetchQueries({ queryKey: ["finance", "financial-summary"], type: "active" }),
        queryClient.refetchQueries({ queryKey: ["academic", "school-years"], type: "active" }),
        queryClient.refetchQueries({ queryKey: ["academic", "grading-periods"], type: "active" }),
      ])
      const refreshedAt = new Date()
      setLastRefreshedAt(refreshedAt)
      if (refreshStorageKey) {
        try {
          window.localStorage.setItem(refreshStorageKey, refreshedAt.toISOString())
        } catch {
          // L'horodatage reste visible pour la session si le stockage est indisponible.
        }
      }
      setRefreshSuccess(true)
    } finally {
      setIsRefreshing(false)
    }
  }, [
    queryClient,
    refreshStorageKey,
  ])

  const lastRefreshLabel = lastRefreshedAt ? `Mis à jour : ${formatDateTimeFr(lastRefreshedAt)}` : "Actualise les données"

  const firstActionItemsLoadRef = useRef(true)
  const actionItemsQuery = useQuery({
    queryKey: ["dashboard", "action-items"],
    // Première lecture à l'ouverture de la page : calcul frais (sinon une décision apparue depuis moins de
    // 1 à 3 minutes n'est pas listée). Les relectures automatiques gardent le délai de grâce du serveur.
    queryFn: () => {
      const fresh = firstActionItemsLoadRef.current
      firstActionItemsLoadRef.current = false
      return getDashboardActionItems({ fresh })
    },
    enabled: isDirector || canViewValidations,
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    refetchOnWindowFocus: true,
  })
  const resolveItemMutation = useMutation({
    mutationFn: resolveDashboardActionItem,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard", "action-items"] })
    },
    // Audit F-T11-08 : un échec de clôture était silencieux (l'alerte restait sans explication).
    onError: (error, id) => toastError({ title: "Alerte non clôturée", error, retry: () => resolveItemMutation.mutate(id) }),
  })

  // La cloche et « Priorités du jour » dérivent strictement de la même liste
  // d'items ouverts. Une résolution serveur les retire des deux surfaces.
  const notificationItems = useMemo<NotificationPanelItem[]>(
    () => (actionItemsQuery.data ?? []).map((item) => actionItemToNotification(item, studentLabels)),
    [actionItemsQuery.data, studentLabels]
  )
  const activeAlertsCount = notificationItems.length
  const dismissNotification = useCallback((id: string) => {
    resolveItemMutation.mutate(id)
  }, [resolveItemMutation])
  const dismissAllNotifications = useCallback(() => {
    void Promise.allSettled(notificationItems.filter((item) => item.dismissible !== false).map((item) => resolveItemMutation.mutateAsync(item.id)))
  }, [notificationItems, resolveItemMutation])

  const dispatchMobileHeaderState = useCallback(() => {
    const detail = {
      activeAlertsCount,
      isRefreshing,
    }
    window.__edutrackDashboardMobileHeaderState = detail
    window.dispatchEvent(new CustomEvent("dashboard:mobile-header-state", { detail }))
  }, [activeAlertsCount, isRefreshing])

  useEffect(() => {
    dispatchMobileHeaderState()
  }, [dispatchMobileHeaderState])

  useEffect(() => {
    const onMobileRefresh = () => {
      void handleDashboardRefresh()
    }
    const onMobileToggleNotifications = () => {
      setNotificationsOpen((current) => !current)
    }
    const onMobileHeaderRequest = () => {
      dispatchMobileHeaderState()
    }

    window.addEventListener("dashboard:mobile-refresh", onMobileRefresh)
    window.addEventListener("dashboard:mobile-toggle-notifications", onMobileToggleNotifications)
    window.addEventListener("dashboard:mobile-header-request", onMobileHeaderRequest)

    return () => {
      window.removeEventListener("dashboard:mobile-refresh", onMobileRefresh)
      window.removeEventListener("dashboard:mobile-toggle-notifications", onMobileToggleNotifications)
      window.removeEventListener("dashboard:mobile-header-request", onMobileHeaderRequest)
      const detail = {
        activeAlertsCount: 0,
        isRefreshing: false,
      }
      window.__edutrackDashboardMobileHeaderState = detail
      window.dispatchEvent(new CustomEvent("dashboard:mobile-header-state", { detail }))
    }
  }, [dispatchMobileHeaderState, handleDashboardRefresh])

  // Actions prioritaires = les alertes qui appellent une action (le serveur les marque non écartables) ;
  // les alertes de consultation (absences, élèves à suivre…) restent dans la cloche. Un staff ne voit que les validations.
  const priorityActions = (actionItemsQuery.data ?? [])
    // Le rappel de mise en route écartable (personnel) garde sa place dans la liste.
    .filter((item) => (item.dismissible === false || item.setupOrder != null) && (isDirector || (item.type === "validations_pending" && canViewValidations)))
    .map((item) => {
      const notification = actionItemToNotification(item, studentLabels)
      return {
        id: item.id,
        type: item.type,
        title: notification.title,
        message: notification.message,
        href: notification.targetHref ?? "/dashboard",
        priority: item.priority,
        isSetup: item.setupOrder != null,
      }
    })

  if (isInitialLoading) {
    return (
      <>
        <OfflineIndicator />
        <DashboardSkeleton />
      </>
    )
  }

  // Les deux requêtes structurantes ont échoué sans donnée en cache : on évite
  // une page squelette/vide et on propose une relance globale.
  if (
    countsQuery.isError &&
    schoolQuery.isError &&
    !countsQuery.data &&
    !schoolQuery.data
  ) {
    return (
      <>
        <OfflineIndicator />
        <div className="py-12">
          <QueryErrorState
            title="Tableau de bord indisponible"
            message="Impossible de charger les données du tableau de bord. Vérifiez votre connexion puis réessayez."
            isRetrying={countsQuery.isFetching || schoolQuery.isFetching}
            onRetry={() => {
              void countsQuery.refetch()
              void schoolQuery.refetch()
            }}
          />
        </div>
      </>
    )
  }

  return (
    <>
      <OfflineIndicator />
      <TourGuide
        steps={dashboardTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />

      <div
        className={`space-y-6 animate-fade-in rounded-lg ${refreshSuccess ? "fresh-data-pulse" : ""}`}
      >
        <PageHeader
          sticky
          title={`Bonjour, ${user?.name ?? ""}`}
          subtitle={activeYear ? `${formatToday(new Date())} · Année scolaire ${activeYear.label}` : formatToday(new Date())}
          context={<Badge variant="default">{schoolName}</Badge>}
          actions={
            <>
              {gradingPeriodsQuery.data?.length ? (
                <Select value={gradingPeriodId} onValueChange={setGradingPeriodId}>
                  <SelectTrigger className={`${HEADER_CONTROL_HEIGHT} w-[12.5rem]`} aria-label="Période" data-tour="dashboard-context">
                    <SelectValue placeholder="Période" />
                  </SelectTrigger>
                  <SelectContent>
                    {gradingPeriodsQuery.data.map((period) => (
                      <SelectItem key={period.id} value={period.id} disabled={!isPeriodSelectable(period)}>
                        {period.label}{periodStateLabel(period)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              <Button
                type="button"
                variant="outline"
                aria-label="Voir les notifications"
                onClick={() => setNotificationsOpen((current) => !current)}
                className={`relative hidden md:inline-flex ${HEADER_CONTROL_HEIGHT} w-10 px-0`}
                data-tour="dashboard-alerts"
              >
                <Bell className="h-4 w-4" />
                {activeAlertsCount > 0 ? (
                  <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-red-700 px-1 text-xs font-semibold text-white">
                    {activeAlertsCount}
                  </span>
                ) : null}
              </Button>
              <HeaderAction note={<span className="hidden md:inline">{lastRefreshLabel}</span>}>
                <TooltipProvider delayDuration={150}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="hidden md:inline-flex">
                        <OfflineGuard message="Actualisation indisponible hors ligne">
                          <Button
                            type="button"
                            variant="default"
                            className={HEADER_CONTROL_HEIGHT}
                            aria-label="Mettre à jour les données"
                            disabled={isRefreshing}
                            onClick={() => {
                              void handleDashboardRefresh();
                            }}
                            data-tour="dashboard-refresh"
                          >
                            {isRefreshing ? (
                              <>
                                <RefreshCw className="mr-1 h-4 w-4 animate-spin" />
                                Mise à jour...
                              </>
                            ) : refreshSuccess ? (
                              <>
                                <CheckCircle2 className="mr-1 h-4 w-4 text-white" />À jour
                              </>
                            ) : (
                              <>
                                <RefreshCw className="mr-1 h-4 w-4" />
                                Actualiser
                              </>
                            )}
                          </Button>
                        </OfflineGuard>
                      </span>
                    </TooltipTrigger>
                    {/* <TooltipContent>Actualise toutes les données</TooltipContent> */}
                  </Tooltip>
                </TooltipProvider>
              </HeaderAction>
              {/* Annonce l'état de l'actualisation aux lecteurs d'écran sans voler le focus. */}
              <span className="sr-only" role="status" aria-live="polite">
                {isRefreshing ? "Mise à jour des données en cours" : refreshSuccess ? "Données à jour" : ""}
              </span>
            </>
          }
        />

        <ResumeSetupCard />

        {noActiveYear ? (
          <Alert>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>Aucune année scolaire active : les chiffres liés à l'année (effectifs, académique, finances) sont vides.</span>
              {isDirector ? (
                <Button asChild variant="outline" className="min-h-10">
                  <Link to="/academic/school-years">Configurer l'année scolaire</Link>
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        {notificationsOpen ? (
          <NotificationsPanel
            notifications={notificationItems}
            isLoading={actionItemsQuery.isLoading}
            isError={actionItemsQuery.isError}
            onDismiss={dismissNotification}
            onDismissAll={dismissAllNotifications}
            onClose={() => setNotificationsOpen(false)}
            onNavigate={(href) => {
              setNotificationsOpen(false);
              navigate(href);
            }}
          />
        ) : null}

        {/* On attend l'année active avant de charger les blocs qui en dépendent (évite un double chargement). */}
        {schoolYearsQuery.isLoading ? <DashboardSkeleton /> : (
        <Suspense fallback={<DashboardSkeleton />}>
          <OverviewTab
            canViewAttendance={canViewAttendance}
            canViewAcademic={canViewAcademic}
            canViewStudentCounts={canViewStudentCounts}
            canViewTeacherCounts={canViewTeacherCounts}
            canViewTeachers={canViewTeachers}
            canViewFinance={canViewFinance}
            historyData={historyQuery.data ?? []}
            todayCourses={todayQuery.data?.courses ?? []}
            todayDate={
              todayQuery.data?.date ?? new Date().toISOString().slice(0, 10)
            }
            schoolYearId={schoolYearId || undefined}
            gradingPeriodId={gradingPeriodId || undefined}
            priorityActions={priorityActions}
            priorityActionsLoading={actionItemsQuery.isLoading}
            priorityActionsError={actionItemsQuery.isError}
            onRetryPriorityActions={() => { void actionItemsQuery.refetch() }}
          />
        </Suspense>
        )}
      </div>
    </>
  );
}
