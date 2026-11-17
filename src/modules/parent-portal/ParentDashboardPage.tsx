import { formatPersonName } from "@/shared/utils/person-name"
import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  AlertTriangle,
  Bell,
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  ChevronRight,
  Clock3,
  GraduationCap,
  Info,
  MinusCircle,
  PieChart,
  ReceiptText,
  XCircle,
  CircleX
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Link } from "react-router-dom"

import { EmptyState, OfflineIndicator } from "@/shared/components"
import { InstallPwaCard } from "@/shared/pwa/InstallPwaCard"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import {
  getParentAbsences,
  getParentOverview,
  getParentSchedule,
  getParentStats,
  getParentSubscriptionStatus,
  listParentStudents,
} from "@/modules/parent-portal/parent.api"
import { clampPercentage, currentIsoWeek, formatAverageFr, formatDateFr, formatShortDate } from "@/modules/parent-portal/parent.utils"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { monthKeyInBusinessTimezone, todayInBusinessTimezone } from "@/shared/lib/business-date"
import { formatStudentRank, formatStudentRankWithHeadcount } from "@/shared/lib/format-student-rank"

const SELECTED_STUDENT_STORAGE_KEY = "parent_selected_student_id"
const SUBSCRIPTION_ALERT_SEEN_KEY = "parent_subscription_alert_seen"
const formatFcfa = (amount: number) => new Intl.NumberFormat("fr-FR").format(amount)

type TodayStatus = "clear" | "absent" | "upcoming" | "empty" | "unknown"

const statusCopy: Record<TodayStatus, { label: string; tone: string; message: string }> = {
  clear: {
    label: "Présent",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200",
    message: "Aucune absence signalée sur les cours déjà passés.",
  },
  absent: {
    label: "Absent",
    tone: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200",
    message: "Au moins une absence a été enregistrée aujourd'hui.",
  },
  upcoming: {
    label: "Cours à venir",
    tone: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200",
    message: "Les présences seront visibles après le début des cours.",
  },
  empty: {
    label: "Aucun cours",
    tone: "border-border bg-muted/60 text-foreground",
    message: "Aucun créneau n'est programmé pour cette journée.",
  },
  unknown: {
    label: "Non renseigné",
    tone: "border-border bg-muted/60 text-foreground",
    message: "Les informations de présence ne sont pas encore complètes.",
  },
}

const slotStatusMeta = {
  absent: {
    label: "Absent",
    icon: XCircle,
    dotClassName: "bg-red-600 text-red-50",
    pillClassName: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  },
  present: {
    label: "Présent",
    icon: CheckCircle2,
    dotClassName: "bg-emerald-600 text-emerald-50",
    pillClassName: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  },
  upcoming: {
    label: "À venir",
    icon: Clock3,
    dotClassName: "bg-amber-500 text-amber-950",
    pillClassName: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  },
  unknown: {
    label: "Non renseigné",
    icon: MinusCircle,
    dotClassName: "bg-slate-400 text-slate-50",
    pillClassName: "bg-muted text-muted-foreground",
  },
}

export default function ParentDashboardPage() {
  const studentLabels = useStudentLabels()
  const studentsQuery = useQuery({
    queryKey: ["parent", "students"],
    queryFn: listParentStudents,
  })

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => sessionStorage.getItem(SELECTED_STUDENT_STORAGE_KEY) ?? ""
  )
  const [showSubscriptionAlert, setShowSubscriptionAlert] = useState(
    () => sessionStorage.getItem(SUBSCRIPTION_ALERT_SEEN_KEY) !== "1"
  )

  useEffect(() => {
    const students = studentsQuery.data ?? []
    if (students.length === 0) return
    if (students.some((s) => s.id === selectedStudentId)) return
    setSelectedStudentId(students[0].id)
  }, [studentsQuery.data, selectedStudentId])

  const handleSelectStudent = (studentId: string) => {
    setSelectedStudentId(studentId)
    sessionStorage.setItem(SELECTED_STUDENT_STORAGE_KEY, studentId)
  }

  const subscriptionQuery = useQuery({
    queryKey: ["parent", "subscription-status"],
    queryFn: getParentSubscriptionStatus,
  })

  const statsQuery = useQuery({
    queryKey: ["parent", "stats", selectedStudentId],
    queryFn: () => getParentStats(selectedStudentId),
    enabled: selectedStudentId.length > 0,
  })
  const overviewQuery = useQuery({
    queryKey: ["parent", "overview", selectedStudentId],
    queryFn: () => getParentOverview(selectedStudentId),
    enabled: selectedStudentId.length > 0,
  })

  const scheduleQuery = useQuery({
    queryKey: ["parent", "schedule", selectedStudentId, "today-widget", currentIsoWeek()],
    queryFn: () => getParentSchedule(selectedStudentId, currentIsoWeek()),
    enabled: selectedStudentId.length > 0,
  })

  const month = useMemo(() => monthKeyInBusinessTimezone(), [])

  const absencesQuery = useQuery({
    queryKey: ["parent", "latest-absences", selectedStudentId, month],
    queryFn: async () => {
      const rows = await getParentAbsences(selectedStudentId, month)
      return rows.slice(0, 5)
    },
    enabled: selectedStudentId.length > 0,
  })

  const selectedStudent = useMemo(
    () => (studentsQuery.data ?? []).find((item) => item.id === selectedStudentId) ?? null,
    [selectedStudentId, studentsQuery.data]
  )
  const paymentsHref = selectedStudentId
    ? `/parent/payments?student=${encodeURIComponent(selectedStudentId)}`
    : "/parent/payments"

  const today = todayInBusinessTimezone()
  const todaySlots = useMemo(() => {
    const day = (scheduleQuery.data?.days ?? []).find((item) => item.day === today)
    return day?.slots ?? []
  }, [scheduleQuery.data, today])

  const todayAbsentCount = todaySlots.filter((slot) => slot.status === "absent").length
  const todayPresentCount = todaySlots.filter((slot) => slot.status === "present").length
  const todayUpcomingCount = todaySlots.filter((slot) => slot.status === "upcoming").length
  const todayUnknownCount = todaySlots.filter((slot) => slot.status === "unknown").length
  const todayStatus: TodayStatus = useMemo(() => {
    if (todaySlots.length === 0) return "empty"
    if (todayAbsentCount > 0) return "absent"
    if (todayPresentCount > 0 && todayUnknownCount === 0) return "clear"
    if (todayUpcomingCount === todaySlots.length) return "upcoming"
    return "unknown"
  }, [todayAbsentCount, todayPresentCount, todaySlots.length, todayUnknownCount, todayUpcomingCount])
  const weekCoursesCount = useMemo(
    () => (scheduleQuery.data?.days ?? []).reduce((acc, day) => acc + day.slots.length, 0),
    [scheduleQuery.data]
  )
  const absenceRateMonth = clampPercentage(statsQuery.data?.absence_rate_month)
  const latestAbsence = absencesQuery.data?.[0] ?? null
  const todayLabel = useMemo(() => {
    const date = new Date(`${today}T00:00:00.000Z`)
    const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" }).format(date)
    const dayMonth = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date)
    return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)} ${dayMonth}` 
  }, [today])
  const weeklyRangeLabel = useMemo(() => {
    const date = new Date(`${today}T00:00:00.000Z`)
    const day = date.getUTCDay() || 7
    const start = new Date(date)
    start.setUTCDate(date.getUTCDate() - (day - 1))
    const end = new Date(start)
    end.setUTCDate(start.getUTCDate() + 6)
    return `du ${formatShortDate(start.toISOString().slice(0, 10))} au ${formatShortDate(end.toISOString().slice(0, 10))}`
  }, [today])

  const subscription = subscriptionQuery.data?.subscription ?? null
  const subscriptionOffer = subscriptionQuery.data?.offer

  // Revue du 14/11 : un abonnement échu n'est pas « bientôt expiré », il est expiré.
  // Un abonnement annulé (remboursé) n'appelle pas de rappel.
  const subscriptionAlert =
    subscription?.status === "expired"
      ? {
          title: "Abonnement expiré",
          message: "Vous ne recevez plus les alertes d'absence. Rendez-vous à l'administration de l'école pour le renouveler.",
        }
      : subscription?.status === "active" && subscription.days_remaining <= 15
        ? {
            title: "Abonnement bientôt expiré",
            message: "Rendez-vous à l'administration de l'école pour le renouveler à son échéance.",
          }
        : null

  if (studentsQuery.isLoading) {
    return <Skeleton className="h-28 w-full rounded-xl" />
  }

  return (
    <>
    <div className="space-y-3 text-base">
      <OfflineIndicator />
      <InstallPwaCard
        audience="parent"
        headline="Installez IvoirEdu pour suivre votre enfant"
      />
      <section data-tour="parent-student-selector">
        {(studentsQuery.data?.length ?? 0) > 1 ? (
          <div className="rounded-xl border bg-card p-2 shadow-card">
            <p className="mb-2 text-sm font-semibold">Enfant sélectionné</p>
            {/* justify-start (et non center) : avec overflow-x, center rend le 1er/dernier
                enfant inaccessibles au scroll. snap-x + scroll-px ajoutent l'affordance tactile. */}
            <div
              className="flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-px-2 [-webkit-overflow-scrolling:touch] sm:flex-wrap sm:justify-center"
              role="radiogroup"
              aria-label="Sélectionner un enfant"
            >
              {(studentsQuery.data ?? []).map((student) => {
                const active = selectedStudentId === student.id
                return (
                  <Button
                    key={student.id}
                    type="button"
                    variant="ghost"
                    role="radio"
                    aria-checked={active}
                    className={cn(
                      "h-auto min-w-[10rem] flex-shrink-0 snap-start justify-start gap-2.5 rounded-lg border px-3 py-2.5 text-left",
                      active ? "border-primary bg-primary text-primary-foreground shadow-sm hover:bg-primary" : "border-transparent bg-muted/50"
                    )}
                    onClick={() => handleSelectStudent(student.id)}
                  >
                    <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold", active ? "bg-primary-foreground/15" : "bg-primary/10 text-primary")}>
                      {student.last_name[0]} {student.first_name[0]}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold leading-tight">{formatPersonName({ lastName: student.last_name, firstName: student.first_name })}</span>
                      <span className={cn("block text-xs", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{student.class_name}</span>
                    </span>
                  </Button>
                )
              })}
            </div>
          </div>
        ) : selectedStudent ? (
          <div className="flex items-center gap-3 rounded-xl border bg-card p-2 shadow-card">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
              {selectedStudent.last_name[0]} {selectedStudent.first_name[0]}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-muted-foreground">Votre Enfant</p>
              <p className="truncate text-base font-semibold">{formatPersonName({ lastName: selectedStudent.last_name, firstName: selectedStudent.first_name })}</p>
              <p className="text-xs text-muted-foreground">{selectedStudent.class_name}</p>
            </div>
          </div>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card" data-tour="parent-today-status">
        <div className={cn("border-b px-2 py-3 sm:px-4", todayStatus === "clear" ? "bg-emerald-50/70 dark:bg-emerald-950/20" : "bg-card")}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm sm:h-10 sm:w-10">
                <CalendarCheck2 className="h-[1.125rem] w-[1.125rem] sm:h-5 sm:w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-semibold leading-tight sm:text-lg">Présence aujourd'hui</h1>
                <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{todayLabel}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-3 sm:p-4">
          {scheduleQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full rounded-lg" />
              <Skeleton className="h-20 w-full rounded-lg" />
              <Skeleton className="h-20 w-full rounded-lg" />
            </div>
          ) : todaySlots.length === 0 ? (
            <EmptyState title="Aucun cours aujourd'hui" message="Aucun créneau programmé pour cette journée." />
          ) : (
            <div className="relative">
              <div className="absolute bottom-6 left-[0.8rem] top-6 w-px bg-border sm:left-[4.25rem]" aria-hidden="true" />
              {todaySlots.map((slot, index) => {
                const meta = slotStatusMeta[slot.status]
                const Icon = meta.icon
                const [startTime, endTime] = slot.time.split("-").map((item) => item?.trim())
                return (
                  <div
                    key={`today-slot-${index}`}
                    className={cn("relative grid grid-cols-[2rem_3.7rem_minmax(0,1fr)_4.25rem] items-center gap-2 border-b py-[0.5625rem] last:border-b-0 sm:grid-cols-[3.75rem_1.85rem_minmax(0,1fr)_4.75rem]", index === 0 && "pt-0", index === todaySlots.length - 1 && "pb-0")}
                  >
                    <span className={cn("relative z-10 flex h-[1.625rem] w-[1.625rem] items-center justify-center rounded-full shadow-sm sm:h-7 sm:w-7", meta.dotClassName)}>
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="text-center">
                      <p className="text-xs font-semibold leading-tight text-foreground sm:text-sm">{startTime ?? slot.time}</p>
                      {endTime ? <p className="text-xs text-muted-foreground">- {endTime}</p> : null}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold leading-tight sm:text-base">{slot.subjectDisplay || slot.subject}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{slot.teacher} <span className="mx-1">·</span> {slot.room}</p>
                    </div>
                    <span className={cn("inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium", meta.pillClassName)}>
                      {meta.label}
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          <div className="mt-3 flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <p>{statusCopy[todayStatus].message}</p>
          </div>
        </div>
      </section>

      {/* Vue d'ensemble enrichie (17b) : finances + bulletin publié, par enfant */}
      {selectedStudentId ? (
        <section className="grid grid-cols-1 gap-2.5 sm:gap-3" data-tour="parent-overview">
          {overviewQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          ) : null}

          {overviewQuery.data?.latestPublishedReportCard ? (
            <Link
              to="/parent/report-cards"
              className="flex items-center gap-3 rounded-xl border bg-blue-50 p-4 shadow-card transition-colors hover:bg-blue-100/60 dark:border-blue-900 dark:bg-blue-950/30"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                <GraduationCap className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-blue-900 dark:text-blue-100">
                  Bulletin du {overviewQuery.data.latestPublishedReportCard.periodLabel} disponible
                </span>
                <span className="block truncate text-xs text-blue-800/80 dark:text-blue-200/80" aria-label={`Moyenne ${formatAverageFr(overviewQuery.data.latestPublishedReportCard.generalAverage)} sur 20, rang ${formatStudentRank(overviewQuery.data.latestPublishedReportCard.rank, overviewQuery.data.latestPublishedReportCard.rankTied) ?? "non renseigné"} sur ${overviewQuery.data.latestPublishedReportCard.classHeadcount}`}>
                  Moyenne {formatAverageFr(overviewQuery.data.latestPublishedReportCard.generalAverage)}/20 · rang{" "}
                  {formatStudentRankWithHeadcount(overviewQuery.data.latestPublishedReportCard.rank, overviewQuery.data.latestPublishedReportCard.classHeadcount, overviewQuery.data.latestPublishedReportCard.rankTied) ?? "-"}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-blue-700" />
            </Link>
          ) : !overviewQuery.isLoading ? (
            <Link to="/parent/report-cards" className="flex min-h-12 items-center gap-3 rounded-lg border bg-card p-4 text-sm font-medium shadow-card">
              <GraduationCap className="h-5 w-5 text-primary" />
              Consulter les bulletins scolaires
              <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
            </Link>
          ) : null}

          {overviewQuery.data?.financial ? (
            <Link to={paymentsHref}>
              <div
                className={cn(
                  "rounded-xl border bg-card p-4 shadow-card",
                  overviewQuery.data.financial.status === "late" ? "border-red-200 dark:border-red-900" : "border-border"
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold">Situation de scolarité</p>
                  {overviewQuery.data.financial.status === "up_to_date" ? (
                    <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700">À jour</Badge>
                  ) : (
                    <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
                      En retard
                      {/* {overviewQuery.data.financial.daysLate !== null ? ` (${overviewQuery.data.financial.daysLate} j)` : ""} */}
                    </Badge>
                  )}
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <p className="text-lg font-semibold">
                    {new Intl.NumberFormat("fr-FR").format(Math.round(overviewQuery.data.financial.remainingDue))} FCFA
                  </p>
                  <p className="text-xs text-muted-foreground">restant dû sur l'année scolaire</p>
                </div>
              </div>
            </Link>
          ) : null}
        </section>
      ) : null}

      <section className="grid grid-cols-2 gap-2.5 sm:gap-3" data-tour="parent-stats">
        <div className="rounded-xl border bg-card p-3 shadow-card sm:p-4">
          <div className="flex items-start gap-2 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 sm:h-10 sm:w-10">
              <CalendarX2 className="h-[1.125rem] w-[1.125rem] sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs leading-snug text-muted-foreground">Absences cette semaine</p>
              {statsQuery.isLoading || scheduleQuery.isLoading ? (
                <Skeleton className="mt-2 h-7 w-14" />
              ) : (
                <p className={cn("mt-1 text-2xl font-semibold leading-none tabular-nums", (statsQuery.data?.absences_this_week ?? 0) > 0 ? "text-red-600" : "text-emerald-700")}>
                  {statsQuery.data?.absences_this_week ?? 0}
                </p>
              )}
              <p className="mt-1 text-xs leading-snug text-muted-foreground">
                <span className="sm:hidden">sur {weekCoursesCount} cours</span>
                <span className="hidden sm:inline">{weekCoursesCount} cours · {weeklyRangeLabel}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-3 shadow-card sm:p-4">
          <div className="flex items-start gap-2 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 sm:h-10 sm:w-10">
              <PieChart className="h-[1.125rem] w-[1.125rem] sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs leading-snug text-muted-foreground">Taux d'absence ce mois</p>
              {statsQuery.isLoading ? (
                <Skeleton className="mt-2 h-7 w-16" />
              ) : (
                <p className={cn("mt-1 text-2xl font-semibold leading-none tabular-nums", absenceRateMonth > 20 ? "text-red-600" : "text-emerald-700")}>
                  {absenceRateMonth}%
                </p>
              )}
              <p className="mt-1 text-xs leading-snug text-muted-foreground">
                <span className="sm:hidden">{statsQuery.data?.absences_this_month ?? 0} absence(s)</span>
                <span className="hidden sm:inline">{statsQuery.data?.absences_this_month ?? 0} absence(s) enregistrée(s)</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {latestAbsence ? (
        <Link
          to="/parent/absences"
          className="flex items-center gap-3 rounded-xl border bg-card p-3.5 shadow-card transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-300 sm:h-11 sm:w-11">
            <CalendarX2 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground sm:text-sm">Dernière absence</p>
            <p className="truncate text-base font-semibold text-red-600">{formatDateFr(latestAbsence.date)}</p>
            <p className="truncate text-xs text-muted-foreground sm:text-sm">{latestAbsence.subject} · {latestAbsence.time_label}</p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </Link>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4 shadow-card">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold">Aucune absence récente</p>
            <p className="text-xs text-muted-foreground">{`Aucune absence enregistrée pour cet ${studentLabels.singularLower} sur la période.`}</p>
          </div>
        </div>
      )}

      {subscriptionQuery.isPending ? (
        <div role="status" aria-label="Chargement de l'abonnement…">
          <Skeleton className="h-20 w-full rounded-lg" />
          <span className="sr-only">Chargement de l'abonnement…</span>
        </div>
      ) : null}
      {subscriptionQuery.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Impossible de charger l'abonnement.</AlertDescription>
        </Alert>
      ) : null}

      {!subscriptionQuery.isError && subscriptionAlert && showSubscriptionAlert ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 shadow-card dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100 sm:p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200 sm:h-11 sm:w-11">
              <Bell className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{subscriptionAlert.title}</p>
              <p className="mt-1 text-xs leading-snug sm:text-sm">{subscriptionAlert.message}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0 text-amber-800 hover:bg-amber-100 hover:text-amber-800 hover:translate-y-0 dark:text-amber-100 dark:hover:bg-amber-900/40 dark:hover:text-amber-100"
              onClick={() => {
                setShowSubscriptionAlert(false)
                sessionStorage.setItem(SUBSCRIPTION_ALERT_SEEN_KEY, "1")
              }}
              aria-label="Fermer l'alerte abonnement"
            >
              <CircleX className="h-5 w-5"/>
            </Button>
          </div>
        </div>
      ) : null}

      {!subscriptionQuery.isError && subscriptionQuery.data?.subscription === null && subscriptionOffer?.available && subscriptionOffer.unit_price_fcfa ? (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 shadow-card sm:p-4">
          <div className="flex items-start gap-3">
            <Bell className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Alertes d&apos;absence en temps réel</p>
              <p className="mt-1 text-xs leading-snug text-muted-foreground sm:text-sm">
                Vous n&apos;êtes pas abonné : vous ne recevrez pas les alertes d&apos;absence de votre enfant. Pour {formatFcfa(subscriptionOffer.unit_price_fcfa)} FCFA par enfant et par mois, elles vous seront envoyées en temps réel. Rendez-vous à l&apos;administration de l&apos;école.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-xl border bg-card shadow-card" data-tour="parent-nav-links">
        <Link
          to="/parent/report-cards"
          className="flex items-center gap-3 border-b p-3.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
            <GraduationCap className="h-[1.125rem] w-[1.125rem]" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Bulletins scolaires</p>
            <p className="truncate text-xs text-muted-foreground sm:text-sm">Consulter les bulletins officiels publiés</p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </Link>
        <Link
          to="/parent/absences"
          className="flex items-center gap-3 border-b p-3.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
            <CalendarX2 className="h-[1.125rem] w-[1.125rem]" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Historique des absences</p>
            <p className="truncate text-xs text-muted-foreground sm:text-sm">
              {selectedStudent ? `Consulter toutes les absences de ${selectedStudent.first_name}` : "Consulter toutes les absences"}
            </p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </Link>
        <Link
          to="/parent/schedule"
          className="flex items-center gap-3 border-b p-3.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
            <CalendarClock className="h-[1.125rem] w-[1.125rem]" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Emploi du temps (EDT)</p>
            <p className="truncate text-xs text-muted-foreground sm:text-sm">Voir l'emploi du temps complet</p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </Link>
        <Link
          to={paymentsHref}
          className="flex min-h-12 items-center gap-3 p-3.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
            <ReceiptText className="h-[1.125rem] w-[1.125rem]" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Frais et paiements</p>
            <p className="truncate text-xs text-muted-foreground sm:text-sm">Consulter les frais et les versements de l’établissement</p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </Link>
      </section>

    </div>
    </>
  )
}
