import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { CalendarDays, ChevronDown, ScrollText, TrendingDown, TrendingUp, X, type LucideIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { Link } from "react-router-dom"
import { cn } from "@/lib/utils"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { keepPreviousWithin } from "@/shared/lib/query-placeholder"
import { statusToneIconBg, statusToneText, type StatusTone } from "@/shared/utils/status-tone"
import { getParentGrades, listParentReportCards, listParentStudents } from "./parent.api"
import { markParentNotificationsReadForTarget } from "@/modules/lesson-log/lesson-log.api"
import type { ParentGradeAdjustment, ParentGradeEvaluation, ParentGradeSubject } from "./parent.api"
import { ParentStudentSelector } from "./ParentStudentSelector"
import {
  PARENT_ERROR_CLASS,
  PARENT_SELECT_TRIGGER,
  ParentCard,
  ParentCardsSkeleton,
  ParentEmpty,
  ParentHeroFigure,
  ParentPageHeader,
  ParentPill,
} from "./ParentUi"
import { describePointsAdjustment, formatAverageFr, PARENT_POLL_INTERVAL_MS, sumPoints } from "./parent.utils"

const SELECTED_STUDENT_STORAGE_KEY = "parent_selected_student_id"
/** Bannière « bulletin disponible » fermée : dernier bulletin vu, par enfant, conservé d'une visite à l'autre. */
const DISMISSED_REPORT_CARDS_KEY = "ivoiredu:parent:dismissed-report-cards"
const readDismissedReportCards = (): Record<string, string> => {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_REPORT_CARDS_KEY) ?? "{}")
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, string> : {}
  } catch { return {} }
}
const writeDismissedReportCards = (value: Record<string, string>) => {
  try { window.localStorage.setItem(DISMISSED_REPORT_CARDS_KEY, JSON.stringify(value)) } catch { /* stockage indisponible : fermée jusqu'au prochain chargement */ }
}

const formatAverage = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const formatNumber = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 })
const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeZone: "UTC",
})

const formatEvaluationDate = (date: string | null): string =>
  date ? dateFormatter.format(new Date(`${date}T00:00:00.000Z`)) : "Date non renseignée"

const formatScore = (evaluation: ParentGradeEvaluation): string =>
  `${formatNumber.format(evaluation.score)} / ${formatNumber.format(evaluation.maxScore)}`

const pointsIcon: Record<StatusTone, LucideIcon | null> = {
  success: TrendingUp,
  danger: TrendingDown,
  warning: null,
  info: null,
  neutral: null,
}

const plural = (count: number, singular: string, pluralForm = `${singular}s`) =>
  `${count} ${count > 1 ? pluralForm : singular}`

/** Sous-titre d'une matière : devoirs, notes spontanées, bonus / malus, et l'état de la moyenne. */
export const describeSubjectContent = (subject: ParentGradeSubject): string => {
  const spontaneousCount = subject.evaluations.filter((evaluation) => evaluation.type === "spontaneous").length
  const scheduledCount = subject.evaluations.length - spontaneousCount
  const parts: string[] = []
  if (scheduledCount > 0) parts.push(plural(scheduledCount, "évaluation"))
  if (spontaneousCount > 0) parts.push(plural(spontaneousCount, "note spontanée", "notes spontanées"))
  if (subject.adjustments.length > 0) parts.push(plural(subject.adjustments.length, "bonus / malus", "bonus / malus"))
  // Sans aucune note, rien n'est « à valider » : la moyenne n'existe pas encore (audit UI du 06/12, §5).
  if (parts.length === 0) return "Aucune évaluation pour l’instant"
  parts.push(subject.average === null ? "moyenne publiée après validation du professeur" : "moyenne validée")
  return parts.join(" · ")
}

/** Bonus / malus : points gagnés (vert) ou perdus (rouge), avec le motif donné par le professeur. */
function PointsRow({ adjustment, compact = false }: { adjustment: ParentGradeAdjustment; compact?: boolean }) {
  const points = describePointsAdjustment(adjustment.points)
  const Icon = pointsIcon[points.tone]
  return (
    <li className={cn("flex min-w-0 items-center gap-3", compact ? "py-1.5" : "py-3")} data-testid={`parent-points-${adjustment.id}`}>
      <span className={cn("flex shrink-0 items-center justify-center rounded-full", compact ? "h-7 w-7" : "h-9 w-9", statusToneIconBg[points.tone], statusToneText[points.tone])}>
        {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm">
          <span className="sr-only">{points.title} : </span>
          {adjustment.reason}
        </p>
        <p className="text-xs text-muted-foreground">{formatEvaluationDate(adjustment.date)} · Pendant le cours</p>
      </div>
      <p className={cn("shrink-0 whitespace-nowrap text-right text-sm font-semibold tabular-nums", statusToneText[points.tone])}>
        {points.text}
      </p>
    </li>
  )
}

function EvaluationRow({ evaluation, adjustments }: { evaluation: ParentGradeEvaluation; adjustments: ParentGradeAdjustment[] }) {
  const spontaneous = evaluation.type === "spontaneous"
  const adjusted = evaluation.retainedScore !== undefined && adjustments.length > 0
  return (
    <li className="py-3">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium">{spontaneous ? "Note donnée en cours" : evaluation.label}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatEvaluationDate(evaluation.date)} · {spontaneous ? "Note spontanée" : "Évaluation"} · Coefficient {formatNumber.format(evaluation.coefficient)}
          </p>
          {spontaneous && evaluation.reason ? (
            <p className="mt-1 break-words text-sm">
              <span className="text-muted-foreground">Motif : </span>
              {evaluation.reason}
            </p>
          ) : null}
        </div>
        <div className="shrink-0 pt-0.5 text-right">
          <p className="text-sm font-semibold tabular-nums">
            {adjusted
              ? `${formatNumber.format(evaluation.retainedScore!)} / ${formatNumber.format(evaluation.maxScore)}`
              : formatScore(evaluation)}
          </p>
          {adjusted ? (
            <p className="text-xs text-muted-foreground tabular-nums">Note du devoir : {formatScore(evaluation)}</p>
          ) : null}
        </div>
      </div>
      {adjustments.length > 0 ? (
        <ul className="mt-2 rounded-field bg-background px-3" aria-label={`Bonus et malus sur ${evaluation.label}`}>
          {adjustments.map((adjustment) => <PointsRow key={adjustment.id} adjustment={adjustment} compact />)}
        </ul>
      ) : null}
    </li>
  )
}

function SubjectEvaluations({ subject }: { subject: ParentGradeSubject }) {
  const { evaluations, adjustments } = subject
  const pending = adjustments.filter((adjustment) => adjustment.status === "pending")
  const legacy = adjustments.filter((adjustment) => adjustment.status === "average")

  if (evaluations.length === 0 && adjustments.length === 0) {
    return <p className="border-t py-3 text-sm text-muted-foreground">Aucune évaluation détaillée disponible.</p>
  }

  return (
    <div className="border-t">
      {evaluations.length > 0 ? (
        <ul className="divide-y">
          {evaluations.map((evaluation) => (
            <EvaluationRow
              key={evaluation.id}
              evaluation={evaluation}
              adjustments={adjustments.filter((adjustment) => adjustment.status === "applied" && adjustment.evaluationId === evaluation.id)}
            />
          ))}
        </ul>
      ) : null}
      {pending.length > 0 ? (
        <section aria-label="Points en attente d’un devoir" className={cn(evaluations.length > 0 && "border-t")}>
          <p className="pt-3 text-xs text-muted-foreground">Points donnés en cours : ils compteront avec la note d’un devoir, dès qu’elle sera disponible.</p>
          <ul className="divide-y">{pending.map((adjustment) => <PointsRow key={adjustment.id} adjustment={adjustment} />)}</ul>
        </section>
      ) : null}
      {legacy.length > 0 ? (
        <section aria-label="Points ajoutés à la moyenne" className={cn((evaluations.length > 0 || pending.length > 0) && "border-t")}>
          <div className="flex items-start justify-between gap-3 pt-3">
            <p className="min-w-0 text-xs text-muted-foreground">Points donnés en cours, ajoutés à la moyenne de la matière.</p>
            {legacy.length > 1 ? (
              <p className={cn("shrink-0 whitespace-nowrap text-right text-xs font-semibold", statusToneText[describePointsAdjustment(sumPoints(legacy.map((item) => item.points))).tone])}>
                Total : {describePointsAdjustment(sumPoints(legacy.map((item) => item.points))).text}
              </p>
            ) : null}
          </div>
          <ul className="divide-y">{legacy.map((adjustment) => <PointsRow key={adjustment.id} adjustment={adjustment} />)}</ul>
        </section>
      ) : null}
    </div>
  )
}

export default function ParentGradesPage() {
  const studentsQuery = useQuery({
    queryKey: ["parent", "students"],
    queryFn: listParentStudents,
  })
  const students = studentsQuery.data ?? []

  // Lien d'une notification (« ?student= ») prioritaire sur l'enfant mémorisé.
  const [selectedStudentId, setSelectedStudentId] = useState(
    () => new URLSearchParams(window.location.search).get("student") ?? sessionStorage.getItem(SELECTED_STUDENT_STORAGE_KEY) ?? ""
  )
  const readNotifications = useMutation({ mutationFn: markParentNotificationsReadForTarget })
  useEffect(() => {
    // Lecture automatique : ouvrir les notes marque lues les notifications « évaluations / notes » de l'enfant.
    if (selectedStudentId && students.some((student) => student.id === selectedStudentId)) {
      readNotifications.mutate({ studentId: selectedStudentId, target: "grades" })
    }
  }, [selectedStudentId, students]) // eslint-disable-line react-hooks/exhaustive-deps -- une fois par enfant affiché
  const [selectedGradingPeriodId, setSelectedGradingPeriodId] = useState<string | null>(null)
  const [periods, setPeriods] = useState<Array<{ id: string; label: string; isCurrent: boolean; isFuture: boolean }>>([])
  const [dismissedReportCards, setDismissedReportCards] = useState(readDismissedReportCards)
  const dismissedReportCardId = dismissedReportCards[selectedStudentId] ?? null
  const [openSubjectId, setOpenSubjectId] = useState<string | null>(null)

  useEffect(() => {
    if (students.length === 0) {
      if (selectedStudentId) {
        setSelectedStudentId("")
        setSelectedGradingPeriodId(null)
        setPeriods([])
      }
      return
    }
    if (students.some((student) => student.id === selectedStudentId)) return

    const persistedStudentId = sessionStorage.getItem(SELECTED_STUDENT_STORAGE_KEY)
    const nextStudentId = students.find((student) => student.id === persistedStudentId)?.id
      ?? students[0]!.id
    setSelectedStudentId(nextStudentId)
    setSelectedGradingPeriodId(null)
    setPeriods([])
    sessionStorage.setItem(SELECTED_STUDENT_STORAGE_KEY, nextStudentId)
  }, [selectedStudentId, students])

  const selectedStudent = useMemo(
    () => students.find((student) => student.id === selectedStudentId) ?? null,
    [selectedStudentId, students]
  )

  const gradesQuery = useQuery({
    queryKey: ["parent", "grades", selectedStudentId, selectedGradingPeriodId],
    queryFn: () => getParentGrades(selectedStudentId, selectedGradingPeriodId ?? undefined),
    enabled: students.some((student) => student.id === selectedStudentId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    // Changement de période : on garde les résultats de l'ancienne période (atténués) le temps du chargement. Changement d'enfant : on recharge.
    placeholderData: keepPreviousWithin((key) => key[2] === selectedStudentId),
  })

  const reportCardsQuery = useQuery({
    queryKey: ["parent", "report-cards", selectedStudentId, "years"],
    queryFn: () => listParentReportCards(selectedStudentId),
    enabled: students.some((student) => student.id === selectedStudentId),
    staleTime: 0,
    refetchInterval: PARENT_POLL_INTERVAL_MS,
    refetchOnWindowFocus: "always",
  })

  useEffect(() => {
    if (gradesQuery.data) setPeriods(gradesQuery.data.periods)
  }, [gradesQuery.data])

  const selectedPeriodId = selectedGradingPeriodId
    ?? gradesQuery.data?.selectedGradingPeriodId
    ?? ""
  const isSwitchingPeriod = gradesQuery.isPlaceholderData
  const showingCurrentData = Boolean(
    gradesQuery.data &&
    gradesQuery.data.selectedGradingPeriodId === selectedPeriodId &&
    // Garde de fraîcheur : à l'ouverture, on n'affiche pas un cache tant que la vérification n'est pas revenue (résultats mis en révision).
    // Une fois cette vérification faite, un rechargement en arrière-plan (retour sur l'onglet) ne remplace plus la liste par un squelette.
    (!gradesQuery.isFetching || gradesQuery.isFetchedAfterMount)
  )
  // Pendant un changement de période, on montre les résultats de l'ancienne période, atténués et non cliquables,
  // avec leur propre période (jamais sous l'étiquette de la nouvelle) : plus de squelette qui remplace la liste.
  const showingData = showingCurrentData || (isSwitchingPeriod && Boolean(gradesQuery.data))
  const displayedPeriodId = isSwitchingPeriod ? gradesQuery.data?.selectedGradingPeriodId ?? selectedPeriodId : selectedPeriodId
  const subjects = showingData ? gradesQuery.data?.subjects ?? [] : []
  const conductGrade = showingData ? gradesQuery.data?.conductGrade ?? null : null
  const resultsInRevision = showingData && (gradesQuery.data?.resultsInRevision ?? false)
  const latestPublishedReportCard = reportCardsQuery.data?.reportCards[0] ?? null
  const showReportCardAlert = latestPublishedReportCard !== null
    && latestPublishedReportCard.id !== dismissedReportCardId

  const selectStudent = (studentId: string) => {
    setSelectedStudentId(studentId)
    setSelectedGradingPeriodId(null)
    setPeriods([])
    setOpenSubjectId(null)
    sessionStorage.setItem(SELECTED_STUDENT_STORAGE_KEY, studentId)
  }

  const gradesSchoolYearLabel = gradesQuery.data?.schoolYear.label ?? null
  // Moyenne du trimestre : celle du bulletin publié de la période affichée (aucune moyenne n'est recalculée ici).
  const displayedPeriodLabel = periods.find((period) => period.id === displayedPeriodId)?.label ?? null
  const periodReportCard = showingData && displayedPeriodLabel
    ? (reportCardsQuery.data?.reportCards ?? []).find(
        (card) => card.periodLabel === displayedPeriodLabel && (!gradesSchoolYearLabel || card.schoolYearLabel === gradesSchoolYearLabel),
      ) ?? null
    : null

  return (
    <div className="space-y-4 text-base">
      <ParentPageHeader title="Notes" subtitle="Résultats validés pour l’année scolaire en cours." />

      {studentsQuery.isPending ? (
        <ParentCardsSkeleton label="Chargement des enfants" count={1} cardClassName="h-24" />
      ) : studentsQuery.isError ? (
        <QueryErrorState
          className={PARENT_ERROR_CLASS}
          title="Notes indisponibles"
          message="Impossible de charger les enfants rattachés à votre compte."
          onRetry={() => void studentsQuery.refetch()}
          isRetrying={studentsQuery.isFetching}
        />
      ) : students.length === 0 ? (
        <ParentEmpty title="Aucun enfant rattaché" message="Contactez l’établissement pour accéder aux résultats." />
      ) : (
        <>
          <ParentStudentSelector students={students} selectedStudentId={selectedStudentId} onSelect={selectStudent} />

          {periods.length > 1 ? (
            <div className="space-y-2" data-tour="parent-grades-period">
              <Label htmlFor="parent-grades-period" className="text-base font-bold">Période</Label>
              <Select
                value={selectedPeriodId}
                onValueChange={(periodId) => {
                  setSelectedGradingPeriodId(periodId)
                  setOpenSubjectId(null)
                }}
              >
                <SelectTrigger id="parent-grades-period" className={PARENT_SELECT_TRIGGER}>
                  <SelectValue placeholder="Choisir une période" />
                </SelectTrigger>
                <SelectContent>
                  {periods.map((period) => (
                    <SelectItem key={period.id} value={period.id} disabled={period.isFuture}>
                      {period.label}{period.isCurrent ? " · En cours" : period.isFuture ? " · À venir" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : periods.length === 1 ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              {periods[0]!.label}{periods[0]!.isCurrent ? " · En cours" : ""}
              {gradesQuery.data?.schoolYear.label ? ` · ${gradesQuery.data.schoolYear.label}` : ""}
            </p>
          ) : null}
          {periods.length > 1 && gradesQuery.data?.schoolYear.label ? (
            <p className="text-sm text-muted-foreground">
              Année scolaire : {gradesQuery.data.schoolYear.label}
            </p>
          ) : null}

          {periodReportCard ? (
            <ParentHeroFigure
              label={`Moyenne du ${displayedPeriodLabel!.charAt(0).toLowerCase()}${displayedPeriodLabel!.slice(1)}`}
              value={formatAverageFr(periodReportCard.generalAverage)}
              unit="/20"
              unitClassName="ml-0"
              footer={typeof periodReportCard.annualAverage === "number"
                ? <ParentPill tone="info" className="text-sm">Annuelle {formatAverageFr(periodReportCard.annualAverage)}/20</ParentPill>
                : null}
            />
          ) : null}

          {reportCardsQuery.isError ? (
            <QueryErrorState
              className={PARENT_ERROR_CLASS}
              title="Bulletins indisponibles"
              message="Impossible de vérifier la disponibilité des bulletins."
              onRetry={() => void reportCardsQuery.refetch()}
              isRetrying={reportCardsQuery.isFetching}
            />
          ) : showReportCardAlert ? (
            <Alert variant="info" className="flex items-start gap-3 rounded-card border-info-border bg-info-tint p-3 pr-2 text-brand-strong text-xs">
              <ScrollText className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <AlertDescription className="flex min-w-0 flex-1 flex-col gap-1 font-bold">
                <span className="min-w-0">
                  Le bulletin du {latestPublishedReportCard.periodLabel} est disponible.
                </span>
                <Link
                  to={`/parent/report-cards?student=${encodeURIComponent(selectedStudentId)}`}
                  className="inline-flex min-h-6 items-center font-extrabold underline underline-offset-4"
                >
                  Consulter le bulletin
                </Link>
              </AlertDescription>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full text-brand-strong hover:translate-y-0 hover:bg-brand-soft hover:text-brand-strong"
                aria-label="Fermer l’alerte du bulletin"
                onClick={() => {
                  const next = { ...dismissedReportCards, [selectedStudentId]: latestPublishedReportCard.id }
                  setDismissedReportCards(next)
                  writeDismissedReportCards(next)
                }}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </Button>
            </Alert>
          ) : null}

          {gradesQuery.isError ? (
            <QueryErrorState
              className={PARENT_ERROR_CLASS}
              title="Résultats indisponibles"
              message="Impossible de charger les résultats de cet enfant."
              onRetry={() => void gradesQuery.refetch()}
              isRetrying={gradesQuery.isFetching}
            />
          ) : gradesQuery.isPending || (gradesQuery.isFetching && !isSwitchingPeriod && !showingCurrentData) ? (
            <ParentCardsSkeleton label="Chargement des résultats" count={3} cardClassName="h-20" />
          ) : resultsInRevision && subjects.length === 0 && conductGrade === null ? (
            <Alert role="status" className="rounded-card">
              <AlertDescription>Résultats en cours de révision par l’établissement</AlertDescription>
            </Alert>
          ) : subjects.length === 0 && conductGrade === null ? (
            <ParentEmpty
              title="Aucun résultat disponible"
              message="Les évaluations apparaissent ici après la saisie complète des notes. La moyenne de matière s’affiche après validation."
            />
          ) : (
            <section aria-label="Résultats validés" data-tour="parent-grades-results" aria-busy={isSwitchingPeriod} className={cn("space-y-3", busyZoneClass(isSwitchingPeriod))}>
              {resultsInRevision ? (
                <Alert role="status" className="rounded-card">
                  <AlertDescription>
                    Certains résultats sont en cours de révision par l’établissement.
                  </AlertDescription>
                </Alert>
              ) : null}
              {conductGrade !== null ? (
                <div className="flex items-center justify-between gap-3 rounded-card bg-band p-4 text-band-foreground">
                  <div className="min-w-0">
                    <p className="text-section font-extrabold">Conduite</p>
                    <p className="mt-1 text-sm text-band-muted">Note validée pour cette période</p>
                  </div>
                  <p className="shrink-0 text-stat font-extrabold tabular-nums">
                    {formatAverage.format(conductGrade)}
                    <span className="text-sm font-bold text-band-muted"> / 20</span>
                  </p>
                </div>
              ) : null}
              <div className="space-y-3">
                {subjects.map((subject) => (
                <Collapsible
                  key={subject.id}
                  className="group/subject"
                  open={openSubjectId === subject.id}
                  onOpenChange={(open) => setOpenSubjectId(open ? subject.id : null)}
                >
                  <ParentCard
                    data-testid={`parent-grade-subject-${subject.id}`}
                    className="min-w-0 p-0 transition-colors group-data-[state=open]/subject:border-primary"
                  >
                    <h2>
                      <CollapsibleTrigger
                        className="group flex min-h-[4.5rem] w-full items-center justify-between gap-3 rounded-card p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        aria-label={`Notes et évaluations de ${subject.name}`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-section font-extrabold leading-snug">
                            {subject.name}
                          </span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {describeSubjectContent(subject)}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {subject.average === null ? (
                            <span className="text-right text-sm text-muted-foreground">À valider</span>
                          ) : (
                            <span className="text-right">
                              <span className={cn("block text-stat font-extrabold tabular-nums", subject.average < 10 ? "text-danger-strong" : "text-foreground")}>
                                {formatAverage.format(subject.average)}
                                <span className="text-sm font-bold text-muted-foreground"> / 20</span>
                              </span>
                            </span>
                          )}
                          <ChevronDown
                            className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
                            aria-hidden="true"
                          />
                        </span>
                      </CollapsibleTrigger>
                    </h2>
                    <CollapsibleContent>
                      <div className="px-4 pb-2">
                        <SubjectEvaluations subject={subject} />
                      </div>
                    </CollapsibleContent>
                  </ParentCard>
                </Collapsible>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
