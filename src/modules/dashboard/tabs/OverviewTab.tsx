import { useMemo, useState } from "react"
import { CardErrorBoundary } from "@/shared/components/CardErrorBoundary"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts"
import { BookOpenCheck, ChevronRight, CircleAlert, Clock, GraduationCap, Info, UsersRound } from "lucide-react"
import { Link } from "react-router-dom"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/shared/components/EmptyState"
import { getNavItemsByRole } from "@/shared/components/layout/nav-items"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useAuthStore } from "@/shared/store/auth.store"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { ProgressionCard } from "@/modules/dashboard/components/ProgressionCard"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { formatFcfa, formatFcfaBalance, formatRate } from "@/shared/utils/formatting"
import { formatHours, selectTodayCourses } from "@/modules/dashboard/dashboard.helpers"
import { useMinuteClock } from "@/modules/dashboard/useMinuteClock"
import { dashboardStatsQuery, financialSummaryQuery } from "@/modules/dashboard/dashboard.queries"
import { describeStudentAttendance } from "@/modules/dashboard/student-attendance-copy"
import type { fetchFinancialSummary } from "@/modules/finance/finance.api"
import {
  calculateAnnualRemainingBalance,
  overdueToDateAmount,
  toDateRecoveryRate,
  parseFinancialAmount,
  recoveryProgressValue,
  recoveryRatePercent,
  recoveryTone,
} from "@/modules/finance/financial-dashboard.helpers"
import {
  getDashboardPilotage,
  type getDashboardStats,
  type DashboardCourseItem,
  type DashboardHistoryPoint,
} from "@/modules/dashboard/dashboard.api"
import { withMatricule } from "@/shared/utils/person-name"

type DashboardPriorityAction = {
  id: string
  type: string
  title: string
  message: string
  href: string
  priority: "low" | "medium" | "high"
  /** Action de mise en route : numérotée dans son ordre d’exécution. */
  isSetup?: boolean
}

type OverviewTabProps = {
  canViewAttendance: boolean
  canViewAcademic: boolean
  canViewStudentCounts: boolean
  canViewTeacherCounts: boolean
  canViewTeachers: boolean
  canViewFinance: boolean
  historyData: DashboardHistoryPoint[]
  todayCourses: DashboardCourseItem[]
  todayDate: string
  schoolYearId?: string
  gradingPeriodId?: string
  priorityActions: DashboardPriorityAction[]
  /** État de la requête des actions : sans lui, un chargement ou un échec s'affichait comme « rien à signaler ». */
  priorityActionsLoading?: boolean
  priorityActionsError?: boolean
  onRetryPriorityActions?: () => void
}

const QUERY_STALE_TIME = 5 * 60_000

const ATTENDANCE_SERIES = [
  { key: "presentCount", label: "Présents", swatchClass: "bg-[var(--stat-success-fg)]" },
  { key: "lateCount", label: "Retards", swatchClass: "bg-[var(--stat-warning-fg)]" },
  { key: "absentCount", label: "Absents", swatchClass: "bg-[var(--stat-danger-fg)]" },
] as const

const RECOVERY_TONE_TEXT_CLASS = {
  success: "text-green-700",
  warning: "text-warning-strong",
  danger: "text-danger-strong",
} as const

type AttendanceSeriesKey = (typeof ATTENDANCE_SERIES)[number]["key"]

function AttendanceHistoryTooltip({ active, payload }: TooltipContentProps) {
  const point = payload?.[0]?.payload as DashboardHistoryPoint | undefined
  if (!active || !point) return null
  const date = new Date(point.date).toLocaleDateString("fr-FR", {
    weekday: "long", day: "2-digit", month: "long",
  })
  return (
    <div className="w-52 max-w-[calc(100vw-3rem)] rounded-lg border border-border !bg-card p-3 text-xs text-card-foreground opacity-100 shadow-lg ring-1 ring-border">
      <p className="mb-2 break-words font-semibold leading-snug">{date}</p>
      <p className="mb-3 text-muted-foreground">{Math.round(point.attendanceRate)} % de présence</p>
      <div className="space-y-1.5">
        {ATTENDANCE_SERIES.map((series) => (
          <div key={series.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-sm ${series.swatchClass}`} aria-hidden="true" />{series.label}</span>
            <span className="font-semibold tabular-nums">{point[series.key]}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function OverviewTab({
  canViewAttendance,
  canViewAcademic,
  canViewStudentCounts,
  canViewTeacherCounts,
  canViewTeachers,
  canViewFinance,
  historyData,
  todayCourses,
  todayDate,
  schoolYearId,
  gradingPeriodId,
  priorityActions,
  priorityActionsLoading = false,
  priorityActionsError = false,
  onRetryPriorityActions,
}: OverviewTabProps) {
  const { hasPermission } = usePermissions()
  // Le directeur a tous les droits : comme les autres blocs, sa carte ne dépend pas du chargement de la liste
  // (un échec de /permissions/me la faisait disparaître, seule, du tableau de bord).
  const isDirector = useAuthStore((state) => state.user?.role) === "director"
  const canViewProgression = isDirector || hasPermission("dashboard.progression.consulter")
  const canViewLessonLog = isDirector || hasPermission("cahier_textes.consulter")
  const pilotageQuery = useQuery({
    queryKey: ["dashboard", "pilotage", schoolYearId, gradingPeriodId],
    queryFn: () => getDashboardPilotage({ schoolYearId, gradingPeriodId }),
    staleTime: QUERY_STALE_TIME,
    // Changement de période : on garde les indicateurs précédents (atténués) au lieu de repasser par un squelette.
    placeholderData: keepPreviousData,
  })
  const isPeriodSwitching = pilotageQuery.isPlaceholderData
  const statsQuery = useQuery({ ...dashboardStatsQuery, enabled: canViewAttendance })
  const financialQuery = useQuery({ ...financialSummaryQuery(schoolYearId), enabled: canViewFinance && Boolean(schoolYearId) })

  const pilotage = pilotageQuery.data
  const watchItems = priorityActions

  // Disposition adaptée aux droits : on n'affiche que les blocs autorisés, et les grilles se resserrent
  // pour ne laisser aucun trou (un secrétariat à droits réduits n'a ni graphique vide, ni colonnes fantômes).
  const kpiCount = (canViewAttendance ? 2 : 0) + (canViewStudentCounts ? 1 : 0) + (canViewTeacherCounts ? 1 : 0)
  const showRisk = canViewStudentCounts || canViewTeachers
  const showToday = canViewAttendance
  const showFinance = canViewFinance

  return (
    <div className="space-y-4 sm:space-y-5">
      {kpiCount > 0 ? (
        <section className={`grid grid-cols-2 gap-3 sm:gap-4 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1 ${KPI_COLUMNS[kpiCount]} ${busyZoneClass(isPeriodSwitching)}`} aria-busy={isPeriodSwitching} data-tour="dashboard-stats">
          <CardErrorBoundary label="les indicateurs du jour">
          <PilotageKpis
            canViewAttendance={canViewAttendance}
            canViewStudentCounts={canViewStudentCounts}
            canViewTeacherCounts={canViewTeacherCounts}
            stats={statsQuery.data}
            population={pilotage?.population}
            todayDate={todayDate}
            isLoading={pilotageQuery.isLoading || statsQuery.isLoading}
          />
          </CardErrorBoundary>
        </section>
      ) : null}

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(20rem,0.8fr)] xl:items-start">
        <CardErrorBoundary label="l’historique des présences">
          {canViewAttendance ? <AttendanceHistoryChart history={historyData} /> : <QuickAccess />}
        </CardErrorBoundary>
        <CardErrorBoundary label="la liste à surveiller">
          <WatchList items={watchItems} isLoading={priorityActionsLoading} isError={priorityActionsError} onRetry={onRetryPriorityActions} />
        </CardErrorBoundary>
      </section>



      {showRisk || canViewProgression ? (
        <section className={`grid grid-cols-1 gap-4 xl:items-start ${canViewProgression && showRisk ? "xl:grid-cols-[minmax(0,1.8fr)_minmax(22rem,0.82fr)]" : "xl:grid-cols-1"}`}>
          {canViewProgression ? (
            <CardErrorBoundary label="la progression pédagogique">
              <ProgressionCard schoolYearId={schoolYearId} gradingPeriodId={gradingPeriodId} canViewLessonLog={canViewLessonLog} />
            </CardErrorBoundary>
          ) : null}
          {showRisk ? (
            <div className={busyZoneClass(isPeriodSwitching)} aria-busy={isPeriodSwitching}>
              <CardErrorBoundary label="les points de vigilance">
                <RiskSummary
                  risks={pilotage?.risks}
                  canViewTeachers={canViewTeachers}
                  schoolYearId={schoolYearId}
                  gradingPeriodId={gradingPeriodId}
                />
              </CardErrorBoundary>
            </div>
          ) : null}
        </section>
      ) : null}

      {showToday || showFinance ? (
        <section className={`grid grid-cols-1 gap-4 xl:items-start ${showToday && showFinance ? "xl:grid-cols-[minmax(0,1.12fr)_minmax(21rem,0.88fr)]" : "xl:grid-cols-1"}`}>
          {showToday ? <CardErrorBoundary label="les cours du jour"><TodaySchedule courses={todayCourses} date={todayDate} /></CardErrorBoundary> : null}
          {showFinance ? (
            <CardErrorBoundary label="la synthèse financière">
              <FinancialSnapshot
                summary={financialQuery.data?.school ?? null}
                levels={financialQuery.data?.levels ?? []}
                isLoading={financialQuery.isLoading}
                isError={financialQuery.isError}
              />
            </CardErrorBoundary>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}

const KPI_COLUMNS: Record<number, string> = { 1: "xl:grid-cols-1", 2: "xl:grid-cols-2", 3: "xl:grid-cols-3", 4: "xl:grid-cols-4" }

/** Pour un profil à droits réduits (secrétariat) : les pages qui lui sont confiées, en un clic. */
function QuickAccess() {
  const role = useAuthStore((state) => state.user?.role)
  const permissions = useAuthStore((state) => state.permissions)
  const studentLabels = useStudentLabels()
  if (!role || role === "director") return null
  const items = getNavItemsByRole(role, permissions, studentLabels.plural).filter((item) => item.href !== "/dashboard")
  if (items.length === 0) return null
  return (
    <Card role="region" aria-label="Vos accès" className="rounded-lg shadow-sm">
      <CardHeader className="border-none p-4 pb-2 sm:p-5 sm:pb-3">
        <CardTitle className="text-lg">Vos accès</CardTitle>
        <CardDescription>Les pages que la direction vous a confiées.</CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <li key={item.href}>
                <Link
                  to={item.href}
                  className="flex min-h-10 items-center gap-3 rounded-lg border px-4 text-sm font-medium transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

function PilotageKpis({
  canViewAttendance,
  canViewStudentCounts,
  canViewTeacherCounts,
  stats,
  population,
  todayDate,
  isLoading,
}: {
  canViewAttendance: boolean
  canViewStudentCounts: boolean
  canViewTeacherCounts: boolean
  stats: Awaited<ReturnType<typeof getDashboardStats>> | undefined
  population: { activeStudents: number | null; activeTeachers: number | null; activeClasses: number } | undefined
  todayDate: string
  isLoading: boolean
}) {
  const studentLabels = useStudentLabels()
  const attendance = stats?.teacherAttendance.globalRate ?? 0
  const teacherPresent = (stats?.teacherAttendance.fullTime.present ?? 0) + (stats?.teacherAttendance.partTime.present ?? 0)
  const teacherExpected = (stats?.teacherAttendance.fullTime.expected ?? 0) + (stats?.teacherAttendance.partTime.expected ?? 0)
  const studentAttendance = stats ? describeStudentAttendance(stats.studentAttendance) : { value: "—", detail: "Aujourd’hui" }

  return (
    <>
      {/* Aucun cours attendu (école neuve, jour sans cours) : « — » plutôt qu'un faux 0 % (audit UI du 06/12, 3.5). */}
      {canViewAttendance ? <KpiCard label="Présence professeurs" value={teacherExpected === 0 ? "—" : formatRate(attendance)} detail={teacherExpected === 0 ? "Aucun cours prévu aujourd’hui" : `${teacherPresent}/${teacherExpected} cours pointés`} href={`/teachers?tab=analyse&run=1&from=${todayDate}&to=${todayDate}`} isLoading={isLoading} /> : null}
      {canViewAttendance ? <KpiCard label={`Présence ${studentLabels.pluralLower}`} value={studentAttendance.value} detail={studentAttendance.detail} href={`/students?tab=absences&run=1&from=${todayDate}&to=${todayDate}&min_absences=1`} isLoading={isLoading} /> : null}
      {canViewStudentCounts && population?.activeStudents !== null ? <KpiCard label={`${studentLabels.plural} confirmés`} value={population?.activeStudents ?? 0} detail="Effectif de l’année active" href="/students" icon={GraduationCap} isLoading={isLoading} /> : null}
      {canViewTeacherCounts && population?.activeTeachers !== null ? <KpiCard label="Professeurs" value={population?.activeTeachers ?? 0} detail={`${population?.activeClasses ?? 0} classes actives`} href="/teachers" icon={UsersRound} isLoading={isLoading} /> : null}
    </>
  )
}

function KpiCard({ label, value, detail, href, icon: Icon, isLoading, secondaryHref, secondaryLabel }: { label: string; value: string | number; detail: string; href?: string; icon?: typeof GraduationCap; isLoading: boolean; secondaryHref?: string; secondaryLabel?: string }) {
  const card = <Card className="h-full rounded-lg shadow-sm transition-colors hover:bg-muted/30 sm:min-h-30"><CardContent className="flex h-full flex-col p-3 sm:p-5"><div className="flex items-start justify-between gap-2 sm:gap-3"><p className="text-sm font-medium text-muted-foreground">{label}</p>{Icon ? <Icon className="hidden h-5 w-5 shrink-0 text-muted-foreground sm:block" aria-hidden="true" /> : null}</div>{isLoading ? <Skeleton className="mt-2 h-8 w-20 sm:mt-4 sm:h-10 sm:w-24" /> : <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums sm:mt-3 sm:text-3xl">{value}</p>}<p className="mt-auto pt-1 text-xs text-muted-foreground sm:pt-3 sm:text-sm">{detail}</p>{href && secondaryHref ? <Link to={href} className="mt-2 inline-flex min-h-10 items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">Voir {label.toLowerCase()}</Link> : null}{secondaryHref && secondaryLabel ? <Link to={secondaryHref} className="mt-1 inline-flex min-h-10 items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">{secondaryLabel}</Link> : null}</CardContent></Card>
  return href && !secondaryHref ? <Link to={href} className="block h-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" aria-label={`${label} : ${value}. ${detail}`}>{card}</Link> : card
}

function AttendanceHistoryChart({ history }: { history: DashboardHistoryPoint[] }) {
  const trend = useMemo(
    () => history.map((item) => ({ ...item, label: new Date(item.date).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit" }) })),
    [history],
  )
  const legend = ATTENDANCE_SERIES.filter((series) => trend.some((point) => point[series.key as AttendanceSeriesKey] > 0))
  // Une école neuve reçoit sept jours à zéro : un graphique vide n'apprend rien, le message explique.
  const hasData = legend.length > 0

  return (
    <Card data-tour="dashboard-chart" className="min-w-0 rounded-lg shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-none p-4 pb-2 sm:p-5 sm:pb-3">
        <div>
          <CardTitle className="text-lg">Présence des professeurs, 7 derniers jours</CardTitle>
          <CardDescription>Par cours planifié, aujourd’hui et les 6 jours précédents.</CardDescription>
        </div>
        <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-800">Temps réel</Badge>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
        {hasData ? <>
          <div className="h-44 min-w-0 sm:h-64" role="img" aria-label="Graphique empilé des présences professeurs sur sept jours">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={1}
              minHeight={1}
              initialDimension={{ width: 1, height: 1 }}
            >
              <BarChart data={trend} margin={{ top: 12, right: 8, left: -18, bottom: 0 }} accessibilityLayer>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={false} content={AttendanceHistoryTooltip} />
                <Bar dataKey="absentCount" name="Absents" stackId="attendance" fill="var(--stat-danger-fg)" />
                <Bar dataKey="lateCount" name="Retards" stackId="attendance" fill="var(--stat-warning-fg)" />
                <Bar dataKey="presentCount" name="Présents" stackId="attendance" fill="var(--stat-success-fg)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs" aria-label="Légende du graphique">
            {legend.map((item) => <span key={item.key} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${item.swatchClass}`} aria-hidden="true" />{item.label}</span>)}
          </div>
          <p className="sr-only">Utilisez les flèches du clavier sur le graphique pour consulter les valeurs de chaque jour. L’infobulle donne les présents, retards et absents.</p>
        </> : <EmptyState headingLevel={2} title="Aucune présence enregistrée" message="Le graphique se remplit dès que les professeurs pointent leurs cours. Il couvre les sept derniers jours." classNameRendu="py-8" />}
      </CardContent>
    </Card>
  )
}

const priorityWeight: Record<DashboardPriorityAction["priority"], number> = { high: 0, medium: 1, low: 2 }

/** Urgences courantes, puis la mise en route dans l’ordre reçu du serveur, puis les autres sujets. */
const watchRank = (item: DashboardPriorityAction): number => item.isSetup ? 1 : item.priority === "high" ? 0 : 2
const compareWatchItems = (a: DashboardPriorityAction, b: DashboardPriorityAction): number =>
  watchRank(a) - watchRank(b) || (a.isSetup ? 0 : priorityWeight[a.priority] - priorityWeight[b.priority])
/**
 * Repère à gauche d'un sujet : un numéro n'y désigne QUE l'ordre d'une étape de mise en route (rond) ;
 * les autres sujets portent une icône de priorité (carré), leur nombre de cas restant dans le texte.
 */
const PRIORITY_MARKER: Record<DashboardPriorityAction["priority"], { icon: typeof CircleAlert; label: string; className: string }> = {
  high: { icon: CircleAlert, label: "Priorité haute", className: "bg-red-50 text-red-700" },
  medium: { icon: Clock, label: "Priorité moyenne", className: "bg-amber-50 text-amber-800" },
  low: { icon: Info, label: "Priorité basse", className: "bg-slate-100 text-slate-700" },
}

const WATCH_LIST_VISIBLE = 4

function WatchList({ items, isLoading, isError, onRetry }: { items: DashboardPriorityAction[]; isLoading: boolean; isError: boolean; onRetry?: () => void }) {
  const [showAll, setShowAll] = useState(false)
  const orderedItems = [...items].sort(compareWatchItems)
  const setupItems = orderedItems.filter((item) => item.isSetup)
  const visibleItems = showAll ? orderedItems : orderedItems.slice(0, WATCH_LIST_VISIBLE)
  const hiddenCount = orderedItems.length - visibleItems.length
  return (
    <Card data-tour="dashboard-priorities" className="order-first rounded-lg shadow-sm xl:order-none">
      <CardHeader className="flex flex-row items-center justify-between gap-1 border-none p-4 pb-2 sm:p-5 sm:pb-3">
        <div><CardTitle className="text-lg">Actions prioritaires</CardTitle><CardDescription>{setupItems.length > 0 ? "Mise en route : suivez les numéros, chaque action prépare les suivantes" : "Situations qui nécessitent votre décision"}</CardDescription></div>
        <Badge variant="default">{orderedItems.length} sujet{orderedItems.length > 1 ? "s" : ""}</Badge>
      </CardHeader>
      <CardContent className="space-y-2 px-4 pb-4 sm:px-5 sm:pb-5">
        {visibleItems.length === 0 && isLoading ? <Skeleton className="h-16 w-full" /> : null}
        {visibleItems.length === 0 && !isLoading && isError ? <QueryErrorState title="Actions prioritaires indisponibles" message="Impossible de vérifier les sujets à traiter. Réessayez." onRetry={onRetry} /> : null}
        {visibleItems.length > 0 ? <ul className="divide-y">{visibleItems.map((item) => {
          const step = item.isSetup ? setupItems.indexOf(item) + 1 : null
          const marker = PRIORITY_MARKER[item.priority]
          const MarkerIcon = marker.icon
          return (
            <li key={item.id}>
              <Link to={item.href} className="-mx-2 flex min-h-14 items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                {step
                  ? <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-brand-strong text-sm font-bold tabular-nums text-brand-strong" aria-hidden="true">{step}</span>
                  : <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${marker.className}`} aria-hidden="true"><MarkerIcon className="h-4 w-4" /></span>}
                <span className="min-w-0 flex-1"><span className="sr-only">{step ? `Étape ${step} : ` : `${marker.label} : `}</span><span className="block text-sm font-semibold">{item.title}</span><span className="block text-xs text-muted-foreground">{item.message}</span></span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          )
        })}</ul> : !isLoading && !isError ? <div className="rounded-lg bg-green-50 p-4 text-sm text-green-800">Aucun sujet prioritaire pour le moment.</div> : null}
        {orderedItems.length > WATCH_LIST_VISIBLE ? (
          <Button type="button" variant="ghost" className="min-h-10 w-full text-brand-strong" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
            {showAll ? "Voir moins" : `Voir tout (${hiddenCount} de plus)`}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  )
}

export function studentRisksHref(schoolYearId?: string, gradingPeriodId?: string, category?: "absences" | "grades" | "payments"): string {
  const params = new URLSearchParams({ tab: "students" })
  if (category) params.set("category", category)
  if (schoolYearId) params.set("schoolYearId", schoolYearId)
  if (gradingPeriodId) params.set("gradingPeriodId", gradingPeriodId)
  return `/dashboard/risks?${params.toString()}`
}

function RiskSummary({ risks, canViewTeachers, schoolYearId, gradingPeriodId }: {
  risks: Awaited<ReturnType<typeof getDashboardPilotage>>["risks"] | undefined
  canViewTeachers: boolean
  schoolYearId?: string
  gradingPeriodId?: string
}) {
  const studentLabels = useStudentLabels()
  const studentRows = [
    { label: "Absentéisme à surveiller", value: risks?.studentAbsences, href: studentRisksHref(schoolYearId, gradingPeriodId, "absences") },
    { label: "Baisse de moyenne", value: risks?.studentGrades, href: studentRisksHref(schoolYearId, gradingPeriodId, "grades") },
    { label: "Paiements en retard", value: risks?.studentPayments, href: studentRisksHref(schoolYearId, gradingPeriodId, "payments") },
  ].filter((row): row is { label: string; value: number; href: string } => typeof row.value === "number")
  const studentTotal = studentRows.reduce((sum, row) => sum + row.value, 0)
  const showTeachers = canViewTeachers && typeof risks?.teachersAtRisk === "number"
  if (risks && studentRows.length === 0 && !showTeachers) return null
  const studentHref = studentRisksHref(schoolYearId, gradingPeriodId)
  return (
    <Card data-tour="dashboard-risks" className="rounded-lg shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-none p-4 pb-2 sm:p-5 sm:pb-3">
        <div>
          <CardTitle className="text-lg">
            Risques {studentLabels.pluralLower} et professeurs
          </CardTitle>
          <CardDescription>
            Signaux calculés selon les règles de l’établissement
          </CardDescription>
        </div>
        <Button
          asChild
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-10 text-brand-strong"
        >
          <Link to={studentHref}>Voir plus</Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 px-4 pb-4 sm:px-5 sm:pb-5">
        {studentRows.length > 0 ? <RiskGroup kind="students" title={studentLabels.plural} total={studentTotal} rows={studentRows} /> : null}
        {showTeachers ? (
          <RiskGroup
            kind="teachers"
            title="Professeurs"
            total={risks?.teachersAtRisk ?? risks?.teacherAbsences ?? 0}
            rows={[
              {
                label: "Absences répétées",
                value: risks?.teacherAbsences ?? 0,
                href: "/dashboard/risks?tab=teachers&signal=absences",
              },
              {
                label: "Retards répétés",
                value: risks?.teacherLateness ?? 0,
                href: "/dashboard/risks?tab=teachers&signal=lateness",
              },
            ]}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function RiskGroup({ kind, title, total, rows }: { kind: "students" | "teachers"; title: string; total: number; rows: Array<{ label: string; value: number; href: string }> }) {
  const studentLabels = useStudentLabels()
  return <div><div className="flex items-center justify-between gap-3 pb-2"><div><p className="font-medium">{title}</p>{kind === "students" ? <p className="mt-1 text-xs text-muted-foreground">Un {studentLabels.singularLower} peut cumuler plusieurs signaux.</p> : null}</div><Badge variant="outline">{kind === "students" ? `${total} signaux de risque` : `${total} à risque`}</Badge></div>{rows.map((row) => <Link key={row.label} to={row.href} className="flex min-h-10 items-center gap-2 border-b px-1 text-sm last:border-b-0 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><Badge variant="outline" className={row.value > 0 ? "border-amber-200 bg-amber-50 text-amber-800" : "border-border bg-muted text-foreground"}>{row.value}</Badge><span className="flex-1">{row.label}</span><ChevronRight className="h-4 w-4 text-muted-foreground" /></Link>)}</div>
}

function TodaySchedule({ courses, date }: { courses: DashboardCourseItem[]; date: string }) {
  const [showAll, setShowAll] = useState(false)
  // Extrait glissant autour de l'heure actuelle (± 2 h) ; « Afficher tout » = journée complète.
  const now = useMinuteClock()
  const { visible: visibleCourses, hiddenCount } = useMemo(
    () => selectTodayCourses(courses, date, now, showAll),
    [courses, date, now, showAll]
  )
  const status = (course: DashboardCourseItem) => {
    if (course.status === "present" || course.status === "late" || course.status === "excused") return { label: course.status === "late" ? "Retard" : "Présent", className: "border-green-200 bg-green-50 text-green-700" }
    if (course.status === "absent") return { label: "Absent", className: "border-red-200 bg-red-50 text-red-700" }
    return { label: "À pointer", className: "border-amber-200 bg-amber-50 text-amber-800" }
  }
  return (
    <Card data-tour="dashboard-today" className="rounded-lg shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-none p-4 pb-2 sm:p-5 sm:pb-3">
        <div>
          <CardTitle className="text-lg">Présences professeurs aujourd’hui</CardTitle>
          <CardDescription>
            {new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", {
              weekday: "long",
              day: "2-digit",
              month: "long",
            })}
          </CardDescription>
        </div>
        <div>
          {showAll || hiddenCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-10 text-brand-strong"
              aria-expanded={showAll}
              onClick={() => setShowAll((current) => !current)}
            >
              {showAll ? "Afficher moins" : `Afficher tout (${hiddenCount} autres)`}
            </Button>
          ) : null}
          <Button asChild type="button" variant="ghost" size="sm" className="min-h-10 text-brand-strong">
            <Link to={`/teachers?tab=analyse&run=1&from=${date}&to=${date}`}>Analyser</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
        {visibleCourses.length > 0 ? (
          <>
          <ul className="divide-y sm:hidden" aria-label="Présences professeurs aujourd’hui">
            {visibleCourses.map((course) => {
              const courseStatus = status(course)
              return (
                <li key={course.id} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold"><span className="tabular-nums">{formatHours(course.startTime)} – {formatHours(course.endTime)}</span> · {withMatricule(course.teacherName, course.teacherMatricule)}</p>
                    <p className="text-xs text-muted-foreground">{course.subject} · {course.className}</p>
                  </div>
                  <Badge variant="outline" className={`shrink-0 ${courseStatus.className}`}>{courseStatus.label}</Badge>
                </li>
              )
            })}
          </ul>
          <div className="hidden overflow-x-auto sm:block" tabIndex={0} role="region" aria-label="Présences professeurs aujourd’hui">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Heure</TableHead>
                  <TableHead>Professeur</TableHead>
                  <TableHead>Matière</TableHead>
                  <TableHead>Classe</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleCourses.map((course) => {
                  const courseStatus = status(course)
                  return (
                    <TableRow key={course.id}>
                      <TableCell className="whitespace-nowrap font-medium">
                        {formatHours(course.startTime)} – {formatHours(course.endTime)}
                      </TableCell>
                      <TableCell>{withMatricule(course.teacherName, course.teacherMatricule)}</TableCell>
                      <TableCell>{course.subject}</TableCell>
                      <TableCell>{course.className}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={courseStatus.className}>
                          {courseStatus.label}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          </>
        ) : (
          <EmptyState
            classNameRendu="py-6 sm:py-12"
            headingLevel={2}
            icon={UsersRound}
            title={courses.length > 0 ? "Aucun cours en ce moment" : "Aucun créneau aujourd’hui"}
            message={courses.length > 0
              ? "« Afficher tout » montre la journée complète."
              : "Les présences apparaîtront dès qu’un cours est planifié."}
          />
        )}
      </CardContent>
    </Card>
  )
}

function FinancialSnapshot({ summary, levels, isLoading, isError }: { summary: Awaited<ReturnType<typeof fetchFinancialSummary>>["school"]; levels: Awaited<ReturnType<typeof fetchFinancialSummary>>["levels"]; isLoading: boolean; isError: boolean }) {
  const studentLabels = useStudentLabels()
  const expectedToDate = parseFinancialAmount(summary?.total_expected_to_date)
  const collected = parseFinancialAmount(summary?.total_paid)
  const annualTotalDue = parseFinancialAmount(summary?.annual_total_due)
  // Même base que la vue financière : impayé par élève fourni par l'API, jamais négatif.
  const overdueToDate = expectedToDate !== null && collected !== null
    ? overdueToDateAmount(expectedToDate, collected, parseFinancialAmount(summary?.remaining_to_collect))
    : null
  const annualRemaining = annualTotalDue !== null && collected !== null
    ? calculateAnnualRemainingBalance(annualTotalDue, collected)
    : null
  const dateRate = expectedToDate !== null && overdueToDate !== null
    ? toDateRecoveryRate(expectedToDate, overdueToDate)
    : null

  return (
    <Card data-tour="dashboard-finance" className="rounded-lg shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-none p-4 pb-2 sm:p-5 sm:pb-3">
        <div>
          <CardTitle className="text-lg">Suivi financier</CardTitle>
          <CardDescription>Les mêmes indicateurs que la vue financière.</CardDescription>
        </div>
        <Button asChild type="button" variant="ghost" size="sm" className="min-h-10 text-primary">
          <Link to="/finance/dashboard">Voir tout</Link>
        </Button>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
        {isLoading ? <Skeleton className="h-56 w-full" /> : null}
        {isError ? <QueryErrorState message="Impossible de charger le suivi financier." /> : null}
        {!isLoading && !isError ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <Metric label="Recouvrement à date" value={dateRate === null ? "Indisponible" : formatRate(dateRate)} />
              <Metric label="Impayé à date" value={overdueToDate === null ? "Indisponible" : formatFcfa(overdueToDate)} />
              <Metric label="Solde annuel restant" value={annualRemaining === null ? "Indisponible" : formatFcfaBalance(annualRemaining)} />
            </div>
            {annualRemaining === null ? (
              <p role="status" className="text-xs text-muted-foreground">
                Le solde annuel ne peut pas être calculé : total annuel ou montant encaissé indisponible.
              </p>
            ) : null}
            {levels.length > 0 ? (
              <div className="hidden overflow-x-auto sm:block" tabIndex={0} role="region" aria-label="Suivi financier par niveau">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Niveau</TableHead>
                      <TableHead>Taux à date</TableHead>
                      <TableHead className="text-right">Impayés à date</TableHead>
                      <TableHead className="text-right">{studentLabels.plural} en retard</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {levels.slice(0, 4).map((level) => {
                      const levelExpected = parseFinancialAmount(level.total_expected_to_date)
                      const levelCollected = parseFinancialAmount(level.total_paid)
                      const levelOverdue = levelExpected !== null && levelCollected !== null
                        ? overdueToDateAmount(levelExpected, levelCollected, parseFinancialAmount(level.remaining_to_collect))
                        : null
                      const rate = levelExpected !== null && levelOverdue !== null
                        ? toDateRecoveryRate(levelExpected, levelOverdue)
                        : null
                      const overdueClassName = rate === null
                        ? "text-muted-foreground"
                        : RECOVERY_TONE_TEXT_CLASS[recoveryTone(rate)]
                      return (
                        <TableRow key={level.level_id}>
                          <TableCell className="font-medium">{level.level_name}</TableCell>
                          <TableCell className="min-w-40">
                            <div className="flex items-center gap-2">
                              <Progress
                                value={rate === null ? 0 : recoveryProgressValue(rate)}
                                aria-label={rate === null
                                  ? `Recouvrement à date ${level.level_name}, données indisponibles`
                                  : `Recouvrement à date ${level.level_name}, ${rate} %`}
                                className="h-2 [&>div]:bg-primary"
                              />
                              <span className="whitespace-nowrap text-xs font-medium tabular-nums">
                                {rate === null ? "Indisponible" : `${rate} % à date`}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className={`text-right font-medium tabular-nums ${overdueClassName}`}>
                            {levelOverdue === null ? "Indisponible" : formatFcfa(levelOverdue)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Badge
                              variant="outline"
                              className={level.students_late_count > 0
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-green-200 bg-green-50 text-green-700"}
                            >
                              {level.students_late_count}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Aucun niveau avec des données financières calculées.</p>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="flex min-w-0 items-baseline justify-between gap-3 py-2 sm:block sm:p-3 sm:first:pl-0"><p className="text-xs text-muted-foreground">{label}</p><p className="break-words text-right text-base font-semibold tabular-nums sm:mt-1 sm:text-left">{value}</p></div>
}
