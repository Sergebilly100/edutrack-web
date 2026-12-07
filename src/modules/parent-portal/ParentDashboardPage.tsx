import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  ChevronRight,
  NotebookText,
  PieChart,
  ReceiptText,
  ScrollText,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react"
import { Link } from "react-router-dom"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import {
  getParentAbsences,
  getParentOverview,
  getParentSchedule,
  getParentStats,
  getParentSubscriptionStatus,
  listParentStudents,
  type ParentSlotStatus,
} from "@/modules/parent-portal/parent.api"
import { ParentStudentSelector } from "@/modules/parent-portal/ParentStudentSelector"
import { evaluationsThisWeek, ParentEvaluationNotice, useUpcomingEvaluations } from "@/modules/parent-portal/ParentUpcomingEvaluations"
import {
  PARENT_ERROR_CLASS,
  ParentCard,
  ParentCardsSkeleton,
  ParentEmpty,
  ParentHeroFigure,
  ParentPill,
  ParentSlotPill,
  parentToneText,
  type ParentTone,
} from "@/modules/parent-portal/ParentUi"
import { currentIsoWeek, formatAmountFr, formatAverageFr, formatDateFr, formatRateFr, formatShortDate } from "@/modules/parent-portal/parent.utils"
import { isExcusedAbsence, isRecordedSlotStatus, parentSlotStatusMeta, resolveTodayStatus, todayStatusMessage, type TodayStatus } from "@/modules/parent-portal/parent-slot-status"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { fetchParentLessonLog } from "@/modules/lesson-log/lesson-log.api"
import { formatShortDate as formatLessonLogDate } from "@/modules/lesson-log/lesson-log.logic"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { monthKeyInBusinessTimezone, todayInBusinessTimezone } from "@/shared/lib/business-date"
import { formatStudentRank, formatStudentRankWithHeadcount } from "@/shared/lib/format-student-rank"
import { useDocumentTitle } from "@/shared/hooks/useDocumentTitle"

const SELECTED_STUDENT_STORAGE_KEY = "parent_selected_student_id"
const SUBSCRIPTION_ALERT_SEEN_KEY = "parent_subscription_alert_seen"
const YEAR_END_DECISION_LABELS = { promoted: "Admis(e)", repeat: "Redouble", expelled: "Exclu(e)" } as const

const countLabel = (count: number, singular: string, plural = `${singular}s`) => `${count} ${count > 1 ? plural : singular}`

type TodayHero = {
  value: string
  tone: ParentTone | "default"
  pill: { tone: ParentTone; icon?: LucideIcon; text: string }
}

/** Le bloc de présence du jour : un chiffre ou un état, et la phrase de synthèse de l'application. */
function describeToday(status: TodayStatus, slotStatuses: readonly ParentSlotStatus[]): TodayHero {
  const count = (wanted: ParentSlotStatus) => slotStatuses.filter((item) => item === wanted).length
  switch (status) {
    case "absent":
      return {
        value: countLabel(count("absent"), "absence"),
        tone: "danger",
        pill: { tone: "danger", icon: AlertTriangle, text: "Au moins une absence enregistrée" },
      }
    case "excused":
      return {
        value: `${countLabel(count("excused"), "absence")} ${count("excused") > 1 ? "justifiées" : "justifiée"}`,
        tone: "info",
        pill: { tone: "info", text: todayStatusMessage.excused },
      }
    case "clear":
      return { value: "0 absence", tone: "success", pill: { tone: "success", text: todayStatusMessage.clear } }
    case "upcoming":
      return { value: "À venir", tone: "default", pill: { tone: "neutral", text: todayStatusMessage.upcoming } }
    case "not_held":
      return { value: parentSlotStatusMeta.not_held.label, tone: "default", pill: { tone: "neutral", text: todayStatusMessage.not_held } }
    case "unknown":
      return { value: parentSlotStatusMeta.unknown.label, tone: "warning", pill: { tone: "warning", text: todayStatusMessage.unknown } }
    default:
      return { value: "Aucun cours", tone: "default", pill: { tone: "neutral", text: todayStatusMessage.empty } }
  }
}

/** Pastille icône carrée des cartes de la page. */
function IconBox({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-info-tint text-primary", className)} aria-hidden="true">
      <Icon className="h-5 w-5" />
    </span>
  )
}

export default function ParentDashboardPage() {
  useDocumentTitle("Accueil")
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

  const lessonLogQuery = useQuery({
    queryKey: ["lesson-log", "parent", "list", selectedStudentId, "all"],
    queryFn: () => fetchParentLessonLog(selectedStudentId, "all"),
    enabled: selectedStudentId.length > 0,
  })
  const upcomingQuery = useUpcomingEvaluations(selectedStudentId)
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

  const todayStatuses = useMemo(() => todaySlots.map((slot) => slot.status), [todaySlots])
  const todayStatus = useMemo(() => resolveTodayStatus(todayStatuses), [todayStatuses])
  const todayHero = useMemo(() => describeToday(todayStatus, todayStatuses), [todayStatus, todayStatuses])
  // Dénominateur honnête : seuls les cours où l'appel a été fait disent quelque chose de la présence.
  const weekRecordedCount = useMemo(
    () => (scheduleQuery.data?.days ?? []).reduce((acc, day) => acc + day.slots.filter((slot) => isRecordedSlotStatus(slot.status)).length, 0),
    [scheduleQuery.data]
  )
  const absenceRateMonth = statsQuery.data?.absence_rate_month ?? null
  const excusedThisMonth = statsQuery.data?.excused_this_month ?? 0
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
    return <ParentCardsSkeleton label="Chargement de l'accueil" count={3} cardClassName="h-28" />
  }

  if (studentsQuery.isError && !studentsQuery.data) {
    return (
      <QueryErrorState
        className={PARENT_ERROR_CLASS}
        title="Accueil indisponible"
        message="Impossible de charger la liste de vos enfants. Vérifiez votre connexion puis réessayez."
        onRetry={() => void studentsQuery.refetch()}
        isRetrying={studentsQuery.isFetching}
      />
    )
  }

  if ((studentsQuery.data ?? []).length === 0) {
    return <ParentEmpty title={`Aucun ${studentLabels.singularLower} rattaché`} message="Contactez l'école pour rattacher votre compte à votre enfant." />
  }

  const homeworkCount = lessonLogQuery.data?.weekHomeworkCount ?? 0
  const evaluationCount = evaluationsThisWeek(upcomingQuery.data ?? []).length
  const latestCard = overviewQuery.data?.latestPublishedReportCard ?? null
  const financial = overviewQuery.data?.financial ?? null

  return (
    <div className="space-y-3 text-base">
      <ParentStudentSelector
        students={studentsQuery.data ?? []}
        selectedStudentId={selectedStudentId}
        onSelect={handleSelectStudent}
      />

      {/* Titre de l'écran pour les lecteurs d'écran (audit UI du 06/12, 2.6) : la présence du jour est une section. */}
      <h1 className="sr-only">Accueil</h1>
      {selectedStudentId ? <ParentEvaluationNotice studentId={selectedStudentId} /> : null}
      <section className="space-y-4" data-tour="parent-today-status">
        {scheduleQuery.isError && !scheduleQuery.data ? (
          <QueryErrorState
            className={PARENT_ERROR_CLASS}
            title="Présence indisponible"
            message="Les cours d'aujourd'hui n'ont pas pu être chargés : réessayez."
            onRetry={() => void scheduleQuery.refetch()}
            isRetrying={scheduleQuery.isFetching}
          />
        ) : scheduleQuery.isLoading ? (
          <ParentCardsSkeleton label="Chargement de la présence du jour" count={2} cardClassName="h-32" />
        ) : (
          <>
            <ParentHeroFigure
              label={<h2 className="text-sm font-normal">Présence aujourd'hui · {todayLabel}</h2>}
              value={todayHero.value}
              tone={todayHero.tone}
              footer={<ParentPill tone={todayHero.pill.tone} icon={todayHero.pill.icon}>{todayHero.pill.text}</ParentPill>}
            />

            {/* Sans cours, le chiffre « Aucun cours » et sa pastille le disent déjà : pas de troisième message (audit UI du 06/12, 3.8). */}
            {todaySlots.length === 0 ? null : (
              <ParentCard>
                <ul className="divide-y">
                  {todaySlots.map((slot, index) => {
                    const meta = parentSlotStatusMeta[slot.status]
                    const Icon = meta.icon
                    const [startTime, endTime] = slot.time.split("-").map((item) => item?.trim())
                    return (
                      <li key={`today-slot-${index}`} className="flex items-center gap-2.5 py-3 first:pt-0 last:pb-0">
                        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", meta.dotClassName)}>
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="w-11 shrink-0 text-sm leading-snug tabular-nums">
                          <p className="font-semibold">{startTime ?? slot.time}</p>
                          {endTime ? <p className="text-muted-foreground">{endTime}</p> : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-base font-extrabold leading-tight">{slot.subjectDisplay || slot.subject}</p>
                          <p className="break-words text-sm text-muted-foreground">{slot.teacher} · <span className="whitespace-nowrap">{slot.room}</span></p>
                        </div>
                        <ParentSlotPill status={slot.status} />
                      </li>
                    )
                  })}
                </ul>
              </ParentCard>
            )}
          </>
        )}
      </section>

      {/* Vue d'ensemble enrichie (17b) : bulletin publié + finances, par enfant */}
      {selectedStudentId ? (
        <section className="grid grid-cols-2 gap-3" data-tour="parent-overview">
          {overviewQuery.isLoading ? (
            <>
              <Skeleton className="h-44 rounded-card" />
              <Skeleton className="h-44 rounded-card" />
            </>
          ) : null}

          {latestCard ? (
            <Link
              to="/parent/report-cards"
              className={cn(
                "flex min-w-0 flex-col justify-between gap-3 rounded-card bg-grey p-3 text-band-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                financial ? "" : "col-span-2"
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <IconBox icon={ScrollText} className="bg-white/15 text-band-foreground" />
                <ChevronRight className="mt-2 h-5 w-5 shrink-0" aria-hidden="true" />
              </span>
              <span
                className="block min-w-0"
                aria-label={`Moyenne ${formatAverageFr(latestCard.generalAverage)} sur 20, rang ${formatStudentRank(latestCard.rank, latestCard.rankTied) ?? "non renseigné"} sur ${latestCard.classHeadcount}`}
              >
                <span className="block text-sm">Bulletin {latestCard.periodLabel}</span>
                <span className="block text-screen-title font-extrabold tabular-nums">
                  {formatAverageFr(latestCard.generalAverage)}
                  <span className="text-base font-bold">/20</span>
                </span>
                {typeof latestCard.annualAverage === "number" ? (
                  <span className="block text-sm">Moy. annuelle {formatAverageFr(latestCard.annualAverage)}/20</span>
                ) : null}
                {formatStudentRank(latestCard.rank, latestCard.rankTied) ? (
                  <span className="block text-sm">Rang {formatStudentRank(latestCard.rank, latestCard.rankTied)} / {latestCard.classHeadcount}</span>
                ) : null}
              </span>
            </Link>
          ) : !overviewQuery.isLoading ? (
            <Link
              to="/parent/report-cards"
              className="flex min-h-10 min-w-0 flex-col justify-between gap-3 rounded-card border bg-card p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-start justify-between gap-2">
                <IconBox icon={ScrollText} />
                <ChevronRight className="mt-2 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </span>
              <span className="block text-sm font-bold">Consulter les bulletins scolaires</span>
            </Link>
          ) : null}

          {financial ? (
            <Link
              to={paymentsHref}
              className={cn("flex min-w-0 flex-col border justify-between gap-3 rounded-card bg-card p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", 
                (financial.status !== "up_to_date" ? "border-destructive" : null)
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <IconBox icon={Wallet} />
              </span>
              <span className="block min-w-0">
                <span className="block text-sm text-muted-foreground">Scolarité</span>
                <span className="block text-screen-title font-extrabold tabular-nums">
                  {formatAmountFr(Math.round(financial.remainingDue))}{" "}
                  <span className="text-sm font-bold text-muted-foreground">FCFA</span>
                </span>
                {/* <span className="block text-xs text-muted-foreground">restant dû sur l'année scolaire</span> */}
                <ParentPill tone={financial.status === "up_to_date" ? "success" : "warning"} className="mt-2">
                  {financial.status === "up_to_date" ? "À jour" : "En retard"}
                </ParentPill>
              </span>
            </Link>
          ) : null}
        </section>
      ) : null}

      <section className="grid grid-cols-2 gap-3" data-tour="parent-stats">
        <ParentCard className="min-w-0">
          <IconBox icon={CalendarX2} />
          <p className="mt-3 text-xs leading-snug text-muted-foreground">Absences cette semaine</p>
          {statsQuery.isLoading || scheduleQuery.isLoading ? (
            <Skeleton className="mt-2 h-8 w-14" />
          ) : (
            <p className={cn("mt-1 text-screen-title font-extrabold tabular-nums", (statsQuery.data?.absences_this_week ?? 0) > 0 ? parentToneText.danger : parentToneText.success)}>
              {statsQuery.data?.absences_this_week ?? 0}
            </p>
          )}
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            <span className="sm:hidden">sur {weekRecordedCount} cours</span>
            <span className="hidden sm:inline">sur {weekRecordedCount} cours · {weeklyRangeLabel}</span>
          </p>
        </ParentCard>

        <ParentCard className="min-w-0">
          <IconBox icon={PieChart} />
          <p className="mt-3 text-xs leading-snug text-muted-foreground">Taux d'absence ce mois</p>
          {statsQuery.isLoading ? (
            <Skeleton className="mt-2 h-8 w-16" />
          ) : (
            <p className={cn("mt-1 text-screen-title font-extrabold tabular-nums", absenceRateMonth === null ? "text-muted-foreground" : absenceRateMonth > 20 ? parentToneText.danger : parentToneText.success)}>
              {absenceRateMonth === null ? "—" : `${formatRateFr(absenceRateMonth)} %`}
            </p>
          )}
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            {absenceRateMonth === null ? (
              "Aucun appel fait ce mois"
            ) : (
              <>
                {statsQuery.data?.absences_this_month ?? 0} absence(s)
                {excusedThisMonth > 0 ? ` · ${excusedThisMonth} justifiée(s)` : ""}
                <span className="hidden sm:inline"> sur {statsQuery.data?.recorded_sessions_month ?? 0} cours avec appel</span>
              </>
            )}
          </p>
        </ParentCard>
        <Link
          to={`/parent/cahier-de-textes?student=${encodeURIComponent(selectedStudentId)}`}
          data-tour="parent-lesson-log-card"
          className="col-span-2 flex items-center gap-3 rounded-card border bg-card p-4 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <IconBox icon={NotebookText} className={homeworkCount > 0 || evaluationCount > 0 ? "bg-warning-soft text-warning-strong" : undefined} />
          <div className="min-w-0 flex-1">
            <p className="text-base font-extrabold">Cahier de textes</p>
            {lessonLogQuery.isLoading ? <Skeleton className="mt-1 h-4 w-32" /> : (
              <p className="break-words text-sm text-muted-foreground">
                {lessonLogQuery.isError ? "Ce qui a été vu et le travail à faire"
                  : homeworkCount > 0
                    ? `${homeworkCount} ${homeworkCount > 1 ? "travaux" : "travail"} à la maison${lessonLogQuery.data?.nextDueDate ? ` · prochain ${formatLessonLogDate(lessonLogQuery.data.nextDueDate)}` : ""}`
                    : "Aucun travail à la maison cette semaine"}
              </p>
            )}
            {evaluationCount > 0 ? (
              <p className="text-sm font-bold text-warning-strong">
                {evaluationCount} évaluation{evaluationCount > 1 ? "s" : ""} à préparer
              </p>
            ) : null}
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      </section>

      {absencesQuery.isError && !absencesQuery.data ? (
        <QueryErrorState
          className={PARENT_ERROR_CLASS}
          title="Dernière absence indisponible"
          message="Les absences du mois n'ont pas pu être chargées : réessayez."
          onRetry={() => void absencesQuery.refetch()}
          isRetrying={absencesQuery.isFetching}
        />
      ) : latestAbsence ? (
        <Link
          to="/parent/absences"
          className="flex items-center gap-3 rounded-card border bg-card p-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <IconBox icon={CalendarX2} className={isExcusedAbsence(latestAbsence) ? "bg-brand-soft text-brand-strong" : "bg-danger-soft text-danger-strong"} />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground">{isExcusedAbsence(latestAbsence) ? "Dernière absence (justifiée)" : "Dernière absence"}</p>
            <p className={cn("truncate text-base font-extrabold", isExcusedAbsence(latestAbsence) ? "text-foreground" : parentToneText.danger)}>{formatDateFr(latestAbsence.date)}</p>
            <p className="truncate text-sm text-muted-foreground">{latestAbsence.subject} · {latestAbsence.time_label}</p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      ) : (
        <ParentCard className="flex items-center gap-3">
          <IconBox icon={CheckCircle2} className="bg-success-soft text-success-soft-foreground" />
          <div>
            <p className="text-sm font-bold">Aucune absence récente</p>
            <p className="text-xs text-muted-foreground">{`Aucune absence enregistrée pour cet ${studentLabels.singularLower} sur la période.`}</p>
          </div>
        </ParentCard>
      )}

      {subscriptionQuery.isPending ? <ParentCardsSkeleton label="Chargement de l'abonnement" count={1} cardClassName="h-20" /> : null}
      {subscriptionQuery.isError ? (
        <Alert variant="destructive" className="rounded-card">
          <AlertDescription>Impossible de charger l'abonnement.</AlertDescription>
        </Alert>
      ) : null}

      {!subscriptionQuery.isError && subscriptionAlert && showSubscriptionAlert ? (
        <div className="rounded-card border border-warning-border bg-warning-tint p-3 text-warning-strong">
          <div className="flex items-center gap-3">
            <IconBox icon={Bell} className="bg-warning-soft text-warning-strong" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold">{subscriptionAlert.title}</p>
              <p className="mt-1 text-xs leading-snug sm:text-sm">{subscriptionAlert.message}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-full text-warning-strong hover:translate-y-0 hover:bg-warning-soft hover:text-warning-strong"
              onClick={() => {
                setShowSubscriptionAlert(false)
                sessionStorage.setItem(SUBSCRIPTION_ALERT_SEEN_KEY, "1")
              }}
              aria-label="Fermer l'alerte abonnement"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {!subscriptionQuery.isError && subscriptionQuery.data?.subscription === null && subscriptionOffer?.available && subscriptionOffer.unit_price_fcfa ? (
        <div className="rounded-card border border-info-border bg-info-tint p-3">
          <div className="flex items-start gap-3">
            <IconBox icon={Bell} className="bg-card" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold">Alertes d&apos;absence en temps réel</p>
              <p className="mt-1 text-xs leading-snug text-muted-foreground sm:text-sm">
                Vous n&apos;êtes pas abonné : vous ne recevrez pas les alertes d&apos;absence de votre enfant. Pour {formatAmountFr(subscriptionOffer.unit_price_fcfa)} FCFA par enfant et par mois, elles vous seront envoyées en temps réel. Rendez-vous à l&apos;administration de l&apos;école.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <ParentCard className="overflow-hidden p-0" data-tour="parent-nav-links">
        <ul className="divide-y">
          {[
            { to: "/parent/report-cards", icon: ScrollText, title: "Bulletins scolaires", detail: "Consulter les bulletins officiels publiés" },
            {
              to: "/parent/absences",
              icon: CalendarX2,
              title: "Historique des absences",
              detail: selectedStudent ? `Consulter toutes les absences de ${selectedStudent.first_name}` : "Consulter toutes les absences",
            },
            { to: "/parent/schedule", icon: CalendarClock, title: "Emploi du temps (EDT)", detail: "Voir l'emploi du temps complet" },
            { to: paymentsHref, icon: ReceiptText, title: "Frais et paiements", detail: "Consulter les frais et les versements de l’établissement" },
          ].map((item) => (
            <li key={item.title}>
              <Link
                to={item.to}
                className="flex min-h-14 items-center gap-3 p-4 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <IconBox icon={item.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{item.title}</span>
                  <span className="block truncate text-xs text-muted-foreground sm:text-sm">{item.detail}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </ParentCard>
    </div>
  )
}
