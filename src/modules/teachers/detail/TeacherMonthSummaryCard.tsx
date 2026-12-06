import { useQuery } from "@tanstack/react-query"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { getTeacherMonthlyAttendance, getTeacherSalaryDetails } from "@/modules/teachers/teachers.api"
import { QueryErrorState, StatusPill } from "@/shared/components"
import { getCurrentMonth, formatMonthLabel } from "@/shared/utils/month"
import { toDisplayedStatus } from "@/shared/utils/salary-helpers"
import { formatDecimalHours } from "@/shared/utils/time"

import { computeHoursBreakdown, describeHoursBreakdown, salaryStatusTone, type HoursBreakdown } from "./teacher-detail.helpers"

type Props = { teacherId: string; teacherType: "vacataire" | "permanent"; canViewAttendance: boolean; canViewSalary: boolean }

function DistributionBar({ breakdown }: { breakdown: HoursBreakdown }) {
  const { planned, done, absence, pending, remaining } = breakdown
  const segments = [
    { key: "done", value: done, className: "fill-green-600" },
    { key: "absence", value: absence, className: "fill-red-600" },
    { key: "pending", value: pending, className: "fill-amber-500" },
    { key: "remaining", value: remaining, className: "fill-slate-400" },
  ]
  let offset = 0
  return (
    <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
      <svg
        role="img"
        aria-label={describeHoursBreakdown(breakdown, (hours) => formatDecimalHours(hours))}
        viewBox="0 0 100 1"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        {segments.map((segment) => {
          const width = planned > 0 ? (segment.value / planned) * 100 : 0
          const rect = width > 0 ? <rect key={segment.key} x={offset} y={0} width={width} height={1} className={segment.className} /> : null
          offset += width
          return rect
        })}
      </svg>
    </div>
  )
}

function Line({ label, value, dot, valueClassName }: { label: string; value: React.ReactNode; dot?: string; valueClassName?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-b-0">
      <span className="flex items-center gap-2 text-sm">
        {dot ? <span className={`h-2.5 w-2.5 rounded-full ${dot}`} aria-hidden="true" /> : null}
        {label}
      </span>
      <span className={`text-base font-semibold tabular-nums ${valueClassName ?? ""}`}>{value}</span>
    </div>
  )
}

export function TeacherMonthSummaryCard({ teacherId, teacherType, canViewAttendance, canViewSalary }: Props) {
  const isPermanent = teacherType === "permanent"
  const month = getCurrentMonth()
  const attendanceQuery = useQuery({
    queryKey: ["teacher", teacherId, "monthly-attendance", month],
    queryFn: () => getTeacherMonthlyAttendance(teacherId, month),
    enabled: canViewAttendance,
  })
  const salaryQuery = useQuery({
    queryKey: ["teacher", teacherId, "salary-details", month],
    queryFn: () => getTeacherSalaryDetails(teacherId, month),
    enabled: canViewSalary,
  })

  const data = attendanceQuery.data
  const breakdown = data ? computeHoursBreakdown(data.rows, data.summary, new Date()) : null
  const salaryLabel = salaryQuery.data ? toDisplayedStatus(salaryQuery.data.summary.status, salaryQuery.data.summary.isPartiallyPaid) : null

  return (
    <Card className="h-full p-4" data-tour="teacher-detail-salary" aria-busy={attendanceQuery.isLoading}>
      <CardHeader className="space-y-1 border-none">
        <CardTitle className="text-lg">Synthèse du mois en cours</CardTitle>
        <p className="text-sm text-muted-foreground">
          {formatMonthLabel(month)}
          {breakdown ? ` · ${formatDecimalHours(breakdown.planned)} prévues` : ""}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {!canViewAttendance && !canViewSalary ? (
          <p className="text-sm text-muted-foreground">Votre poste ne donne pas accès aux données de ce professeur.</p>
        ) : null}

        {canViewAttendance ? (
          attendanceQuery.isLoading ? (
            <div className="space-y-2" role="status">
              <p className="text-sm text-muted-foreground">Chargement…</p>
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : attendanceQuery.isError || !breakdown ? (
            <QueryErrorState message="Impossible de charger les heures du mois." onRetry={() => void attendanceQuery.refetch()} isRetrying={attendanceQuery.isFetching} />
          ) : breakdown.planned === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun cours prévu ce mois-ci.</p>
          ) : (
            <div>
              {breakdown.isConsistent ? <DistributionBar breakdown={breakdown} /> : null}
              <div className="mt-2">
                <Line label="Faites (hors heures à valider)" dot="bg-green-600" value={formatDecimalHours(breakdown.done)} />
                <Line label="Absence" dot="bg-red-600" value={formatDecimalHours(breakdown.absence)} valueClassName="text-danger-strong" />
                {breakdown.pending > 0 ? (
                  <Line label="À valider / en cours" dot="bg-amber-500" value={formatDecimalHours(breakdown.pending)} />
                ) : null}
                <Line label="Restantes" dot="bg-slate-400" value={formatDecimalHours(breakdown.remaining)} />
              </div>
              <p className="mt-2 text-sm text-muted-foreground" data-testid="teacher-hours-impact">
                {isPermanent
                  ? <span><span className="font-semibold">Salaire fixe : </span> Ces heures mesurent l'assiduité et l'heure réelle présentée, elles ne changent pas le montant payé.</span>
                  : <span><span className="font-semibold">Payé à l'heure : </span> seules les heures faites (et validées) entrent dans le salaire du mois.</span>}
              </p>
            </div>
          )
        ) : null}

        {canViewSalary ? (
          <div className="flex items-center justify-between gap-3 text-sm !mt-8">
            <span className="text-muted-foreground">{isPermanent ? "Statut du salaire fixe" : "Statut salaire"}</span>
            {salaryQuery.isLoading ? (
              <Skeleton className="h-6 w-24" />
            ) : salaryLabel ? (
              <StatusPill tone={salaryStatusTone(salaryLabel)}>{salaryLabel}</StatusPill>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
