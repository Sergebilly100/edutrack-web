import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts"
import { BookOpenCheck, ChevronRight, GraduationCap, UsersRound } from "lucide-react"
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
  warning: "text-amber-800",
  danger: "text-red-700",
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
  const pilotageQuery = useQuery({
    queryKey: ["dashboard", "pilotage", schoolYearId, gradingPeriodId],
    queryFn: () => getDashboardPilotage({ schoolYearId, gradingPeriodId }),
    staleTime: QUERY_STALE_TIME,
  })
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
        <section className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${KPI_COLUMNS[kpiCount]}`} data-tour="dashboard-stats">
          <PilotageKpis
            canViewAttendance={canViewAttendance}
            canViewStudentCounts={canViewStudentCounts}
            canViewTeacherCounts={canViewTeacherCounts}
            stats={statsQuery.data}
            population={pilotage?.population}
            todayDate={todayDate}
            isLoading={pilotageQuery.isLoading || statsQuery.isLoading}
          />
        </section>
      ) : null}

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(20rem,0.8fr)] xl:items-start">
        {canViewAttendance ? <AttendanceHistoryChart history={historyData} /> : <QuickAccess />}
        <WatchList items={watchItems} isLoading={priorityActionsLoading} isError={priorityActionsError} onRetry={onRetryPriorityActions} />
      </section>

      {canViewAcademic || showRisk ? (
        <section className={`grid grid-cols-1 gap-4 xl:items-start ${canViewAcademic && showRisk ? "xl:grid-cols-[minmax(0,1.38fr)_minmax(22rem,0.82fr)]" : "xl:grid-cols-1"}`}>
          {canViewAcademic ? <AcademicProgress
            levels={pilotage?.academic ?? []}
            confirmedStudents={pilotage?.population.activeStudents ?? undefined}
            isLoading={pilotageQuery.isLoading}
            isError={pilotageQuery.isError}
          /> : null}
          {showRisk ? <RiskSummary
            risks={pilotage?.risks}
            canViewTeachers={canViewTeachers}
            schoolYearId={schoolYearId}
            gradingPeriodId={gradingPeriodId}
          /> : null}
        </section>
      ) : null}

      {showToday || showFinance ? (
        <section className={`grid grid-cols-1 gap-4 xl:items-start ${showToday && showFinance ? "xl:grid-cols-[minmax(0,1.12fr)_minmax(21rem,0.88fr)]" : "xl:grid-cols-1"}`}>
          {showToday ? <TodaySchedule courses={todayCourses} date={todayDate} /> : null}
          {showFinance ? (
            <FinancialSnapshot
              summary={financialQuery.data?.school ?? null}
              levels={financialQuery.data?.levels ?? []}
              isLoading={financialQuery.isLoading}
              isError={financialQuery.isError}
            />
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
      <CardHeader className="border-none p-5 pb-3">
        <CardTitle className="text-lg">Vos accès</CardTitle>
        <CardDescription>Les pages que la direction vous a confiées.</CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <li key={item.href}>
                <Link
                  to={item.href}
                  className="flex min-h-12 items-center gap-3 rounded-lg border px-4 text-sm font-medium transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
  const attendance = stats?.teacherAttendance.globalRate ?? 0
  const teacherPresent = (stats?.teacherAttendance.fullTime.present ?? 0) + (stats?.teacherAttendance.partTime.present ?? 0)
  const teacherExpected = (stats?.teacherAttendance.fullTime.expected ?? 0) + (stats?.teacherAttendance.partTime.expected ?? 0)
  const studentAttendance = stats ? describeStudentAttendance(stats.studentAttendance) : { value: "—", detail: "Aujourd’hui" }

  return (
    <>
      {canViewAttendance ? <KpiCard label="Présence professeurs" value={formatRate(attendance)} detail={`${teacherPresent}/${teacherExpected} cours pointés`} href={`/teachers?tab=analyse&run=1&from=${todayDate}&to=${todayDate}`} isLoading={isLoading} /> : null}
      {canViewAttendance ? <KpiCard label="Présence élèves" value={studentAttendance.value} detail={studentAttendance.detail} href={`/students?tab=absences&run=1&from=${todayDate}&to=${todayDate}&min_absences=1`} isLoading={isLoading} /> : null}
      {canViewStudentCounts && population?.activeStudents !== null ? <KpiCard label="Élèves confirmés" value={population?.activeStudents ?? 0} detail="Effectif de l’année active" href="/students" icon={GraduationCap} isLoading={isLoading} /> : null}
      {canViewTeacherCounts && population?.activeTeachers !== null ? <KpiCard label="Professeurs" value={population?.activeTeachers ?? 0} detail={`${population?.activeClasses ?? 0} classes actives`} href="/teachers" icon={UsersRound} isLoading={isLoading} /> : null}
    </>
  )
}

function KpiCard({ label, value, detail, href, icon: Icon, isLoading, secondaryHref, secondaryLabel }: { label: string; value: string | number; detail: string; href?: string; icon?: typeof GraduationCap; isLoading: boolean; secondaryHref?: string; secondaryLabel?: string }) {
  const card = <Card className="min-h-30 rounded-lg shadow-sm transition-colors hover:bg-muted/30"><CardContent className="flex h-full flex-col p-5"><div className="flex items-start justify-between gap-3"><p className="text-sm font-medium text-muted-foreground">{label}</p>{Icon ? <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}</div>{isLoading ? <Skeleton className="mt-4 h-10 w-24" /> : <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums">{value}</p>}<p className="mt-auto pt-3 text-sm text-muted-foreground">{detail}</p>{href && secondaryHref ? <Link to={href} className="mt-2 inline-flex min-h-10 items-center text-sm font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">Voir {label.toLowerCase()}</Link> : null}{secondaryHref && secondaryLabel ? <Link to={secondaryHref} className="mt-1 inline-flex min-h-10 items-center text-sm font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">{secondaryLabel}</Link> : null}</CardContent></Card>
  return href && !secondaryHref ? <Link to={href} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" aria-label={`${label} : ${value}. ${detail}`}>{card}</Link> : card
}

function AttendanceHistoryChart({ history }: { history: DashboardHistoryPoint[] }) {
  const trend = useMemo(
    () => history.map((item) => ({ ...item, label: new Date(item.date).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit" }) })),
    [history],
  )
  const legend = ATTENDANCE_SERIES.filter((series) => trend.some((point) => point[series.key as AttendanceSeriesKey] > 0))

  return (
    <Card data-tour="dashboard-chart" className="min-w-0 rounded-lg shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-none p-5 pb-3">
        <div>
          <CardTitle className="text-lg">Présence des professeurs, 7 derniers jours</CardTitle>
          <CardDescription>Par cours planifié, aujourd’hui et les 6 jours précédents.</CardDescription>
        </div>
        <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-800">Temps réel</Badge>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        {trend.length > 0 ? <>
          <div className="h-64 min-w-0" role="img" aria-label="Graphique empilé des présences professeurs sur sept jours">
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
          {legend.length > 0 ? <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs" aria-label="Légende du graphique">
            {legend.map((item) => <span key={item.key} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${item.swatchClass}`} aria-hidden="true" />{item.label}</span>)}
          </div> : null}
          <p className="sr-only">Utilisez les flèches du clavier sur le graphique pour consulter les valeurs de chaque jour. L’infobulle donne les présents, retards et absents.</p>
        </> : <EmptyState title="Aucune tendance de présence" message="Les données des sept derniers jours apparaîtront ici dès que des cours seront planifiés." classNameRendu="py-8" />}
      </CardContent>
    </Card>
  )
}

const priorityWeight: Record<DashboardPriorityAction["priority"], number> = { high: 0, medium: 1, low: 2 }
const priorityCounterClass: Record<DashboardPriorityAction["priority"], string> = {
  high: "bg-red-50 text-red-700",
  medium: "bg-amber-50 text-amber-800",
  low: "bg-slate-100 text-slate-700",
}

function priorityCount(message: string): number {
  const value = Number(message.match(/^\s*(\d+)/)?.[1] ?? 0)
  return Number.isFinite(value) ? value : 0
}

const WATCH_LIST_VISIBLE = 4

function WatchList({ items, isLoading, isError, onRetry }: { items: DashboardPriorityAction[]; isLoading: boolean; isError: boolean; onRetry?: () => void }) {
  const [showAll, setShowAll] = useState(false)
  const orderedItems = [...items].sort((a, b) => priorityWeight[a.priority] - priorityWeight[b.priority])
  const visibleItems = showAll ? orderedItems : orderedItems.slice(0, WATCH_LIST_VISIBLE)
  const hiddenCount = orderedItems.length - visibleItems.length
  return (
    <Card data-tour="dashboard-priorities" className="rounded-lg shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-none p-5 pb-3">
        <div><CardTitle className="text-lg">Actions prioritaires</CardTitle><CardDescription>Situations qui nécessitent votre décision</CardDescription></div>
        <Badge variant="outline" className="border-border bg-muted text-foreground">{orderedItems.length} sujet{orderedItems.length > 1 ? "s" : ""}</Badge>
      </CardHeader>
      <CardContent className="space-y-2 px-5 pb-5">
        {visibleItems.length === 0 && isLoading ? <Skeleton className="h-16 w-full" /> : null}
        {visibleItems.length === 0 && !isLoading && isError ? <QueryErrorState title="Actions prioritaires indisponibles" message="Impossible de vérifier les sujets à traiter. Réessayez." onRetry={onRetry} /> : null}
        {visibleItems.length > 0 ? visibleItems.map((item) => {
          const count = priorityCount(item.message) || null
          return (
            <Link key={item.id} to={item.href} className="flex min-h-16 items-center gap-3 rounded-lg border px-3 py-2 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
              <span className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-md px-2 text-lg font-bold tabular-nums ${priorityCounterClass[item.priority]}`} aria-hidden="true">{count ?? "!"}</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{item.title}</span><span className="block text-xs text-muted-foreground">{item.message}</span></span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          )
        }) : !isLoading && !isError ? <div className="rounded-lg bg-green-50 p-4 text-sm text-green-800">Aucun sujet prioritaire pour le moment.</div> : null}
        {orderedItems.length > WATCH_LIST_VISIBLE ? (
          <Button type="button" variant="ghost" className="min-h-12 w-full text-blue-700" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
            {showAll ? "Voir moins" : `Voir tout (${hiddenCount} de plus)`}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  )
}

function AcademicProgress({ levels, confirmedStudents, isLoading, isError }: { levels: Awaited<ReturnType<typeof getDashboardPilotage>>["academic"]; confirmedStudents?: number; isLoading: boolean; isError: boolean }) {
  if (isError) return <QueryErrorState message="Impossible de charger la performance académique." />
  const hasIncompleteSubjects = levels.some((level) => level.completedSubjects < level.expectedSubjects)
  return (
    <Card data-tour="dashboard-academic" className="rounded-lg shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-none p-5 pb-3">
        <div><CardTitle className="text-lg">Performance académique de la période</CardTitle><CardDescription>Moyennes générales réelles, regroupées par niveau.</CardDescription>{!isLoading && hasIncompleteSubjects ? <Badge variant="outline" className="mt-2 border-amber-200 bg-amber-50 text-amber-800">Provisoire : moyennes non clôturées</Badge> : null}</div>
        <Button asChild type="button" variant="ghost" size="sm" className="min-h-10 text-blue-700"><Link to="/academic/evaluations">Détails</Link></Button>
      </CardHeader>
      <CardContent className="overflow-x-auto px-5 pb-5" tabIndex={0} role="region" aria-label="Performance académique de la période">
        {!isLoading && confirmedStudents === 0 ? <EmptyState title="Aucun élève confirmé" message="Les dossiers en attente ne font pas partie de l’effectif scolaire de cette année." classNameRendu="py-5" /> : null}
        {isLoading ? <Skeleton className="h-56 w-full" /> : levels.length > 0 ? (
          <table className="w-full min-w-[42rem] text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground"><tr><th className="pb-3 font-medium">Niveau</th><th className="pb-3 font-medium">Moyenne générale</th><th className="pb-3 text-right font-medium">Élèves notés</th><th className="pb-3 text-right font-medium">Notes saisies</th><th className="pb-3 text-right font-medium">Notes ≥ 10/20</th></tr></thead>
            <tbody>{levels.map((level) => {
              const hasAverage = level.studentsWithAverage > 0
              const averageTone = (level.averageScore ?? 0) >= 10 ? "text-green-700" : (level.averageScore ?? 0) >= 8 ? "text-amber-800" : "text-red-700"
              const gradesAtLeastTenRate = level.gradeCount > 0 ? Math.round((level.gradesAtLeastTen / level.gradeCount) * 100) : 0
              return <tr key={level.levelId} className="border-b last:border-0"><td className="py-3 font-medium">{level.levelName}<span className="ml-2 text-xs font-normal text-muted-foreground">{level.classCount} classe{level.classCount > 1 ? "s" : ""} · {level.completedSubjects}/{level.expectedSubjects} matières clôturées</span></td><td className={`py-3 font-semibold ${hasAverage ? averageTone : "text-muted-foreground"}`}>{hasAverage ? `${level.averageScore?.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}/20` : "En attente"}</td><td className="py-3 text-right font-medium">{level.studentsWithAverage}</td><td className="py-3 text-right font-medium">{level.gradeCount}</td><td className="py-3 text-right font-medium text-green-700">{level.gradesAtLeastTen} <span className="text-xs font-normal text-muted-foreground">({gradesAtLeastTenRate} %)</span></td></tr>
            })}</tbody>
          </table>
        ) : confirmedStudents !== 0 ? <EmptyState icon={BookOpenCheck} title="Aucun niveau à suivre" message="La performance apparaîtra dès que les moyennes de période seront calculées." /> : null}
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
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-none p-5 pb-3">
        <div>
          <CardTitle className="text-lg">
            Risques élèves et professeurs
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
          className="min-h-10 text-blue-700"
        >
          <Link to={studentHref}>Voir plus</Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 px-5 pb-5">
        {studentRows.length > 0 ? <RiskGroup title="Élèves" total={studentTotal} rows={studentRows} /> : null}
        {showTeachers ? (
          <RiskGroup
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

function RiskGroup({ title, total, rows }: { title: string; total: number; rows: Array<{ label: string; value: number; href: string }> }) {
  return <div><div className="flex items-center justify-between gap-3 pb-2"><div><p className="font-medium">{title}</p>{title === "Élèves" ? <p className="mt-1 text-xs text-muted-foreground">Un élève peut cumuler plusieurs signaux.</p> : null}</div><Badge variant="outline">{title === "Élèves" ? `${total} signaux de risque` : `${total} à risque`}</Badge></div>{rows.map((row) => <Link key={row.label} to={row.href} className="flex min-h-12 items-center gap-2 border-b px-1 text-sm last:border-b-0 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"><Badge variant="outline" className={row.value > 0 ? "border-amber-200 bg-amber-50 text-amber-800" : "border-border bg-muted text-foreground"}>{row.value}</Badge><span className="flex-1">{row.label}</span><ChevronRight className="h-4 w-4 text-muted-foreground" /></Link>)}</div>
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
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-none p-5 pb-3">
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
              className="min-h-12 text-blue-700"
              aria-expanded={showAll}
              onClick={() => setShowAll((current) => !current)}
            >
              {showAll ? "Afficher moins" : `Afficher tout (${hiddenCount} autres)`}
            </Button>
          ) : null}
          <Button asChild type="button" variant="ghost" size="sm" className="min-h-10 text-blue-700">
            <Link to={`/teachers?tab=analyse&run=1&from=${date}&to=${date}`}>Analyser</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        {visibleCourses.length > 0 ? (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Présences professeurs aujourd’hui">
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
        ) : (
          <EmptyState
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
      <CardHeader className="flex flex-row items-center justify-between gap-3 p-5 pb-3 border-none">
        <div>
          <CardTitle className="text-lg">Suivi financier</CardTitle>
          <CardDescription>Les mêmes indicateurs que la vue financière.</CardDescription>
        </div>
        <Button asChild type="button" variant="ghost" size="sm" className="min-h-12 text-primary">
          <Link to="/finance/dashboard">Voir tout</Link>
        </Button>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        {isLoading ? <Skeleton className="h-56 w-full" /> : null}
        {isError ? <QueryErrorState message="Impossible de charger le suivi financier." /> : null}
        {!isLoading && !isError ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 divide-y rounded-lg border bg-muted/20 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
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
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Suivi financier par niveau">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Niveau</TableHead>
                      <TableHead>Taux à date</TableHead>
                      <TableHead className="text-right">Impayés à date</TableHead>
                      <TableHead className="text-right">Élèves en retard</TableHead>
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
  return <div className="min-w-0 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 truncate text-base font-semibold tabular-nums">{value}</p></div>
}
