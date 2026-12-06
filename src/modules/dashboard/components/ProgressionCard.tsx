import { useState } from "react"
import { Link } from "react-router-dom"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { ArrowRight, BookOpenCheck, CircleAlert, TrendingDown, TrendingUp } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/shared/components/EmptyState"
import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { selectProgressionLevels } from "../dashboard.helpers"
import { getDashboardProgression, type DashboardProgression, type ProgressionLevel } from "../dashboard.api"

const decimal = (value: number) => value.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : "±"}${decimal(Math.abs(value))}`
const averageTone = (value: number | null) => value === null ? "text-muted-foreground" : value >= 10 ? "text-success-soft-foreground" : "text-danger-strong"
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`

function Evolution({ value, against }: { value: number | null; against?: string }) {
  // Masquée si la période précédente n'a pas de moyenne.
  if (value === null) return null
  const Icon = value < 0 ? TrendingDown : TrendingUp
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold", value < 0 ? "bg-danger-soft text-danger-strong" : "bg-success-soft text-success-soft-foreground")}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />{signed(value)}{against ? ` vs ${against}` : ""}
    </span>
  )
}

/** Jauge 0-20 avec repère à 10 (seuil de réussite). */
function AverageGauge({ value }: { value: number | null }) {
  return (
    <span className="relative mt-2 block" aria-hidden="true">
      <Progress value={value === null ? 0 : Math.min(100, (value / 20) * 100)} className={cn("h-1.5", value !== null && value >= 10 ? "[&>div]:bg-status-present" : "[&>div]:bg-status-absent")} />
      <span className="absolute -top-1 left-1/2 h-3.5 w-0.5 bg-foreground/50" />
    </span>
  )
}

function Bar({ rate, tone }: { rate: number | null; tone: "primary" | "success" }) {
  return <Progress aria-hidden="true" value={rate ?? 0} className={cn("mt-2 h-1.5", tone === "success" && "[&>div]:bg-status-present")} />
}

function SubjectSegments({ completed, total }: { completed: number; total: number }) {
  const done = completed >= total
  return (
    <span className="mt-2 flex gap-1" aria-hidden="true">
      {Array.from({ length: Math.min(total, 12) }, (_, index) => (
        <span key={index} className={cn("h-1.5 min-w-2 flex-1 rounded-full", index < completed ? (done ? "bg-primary" : "bg-warning-strong") : "bg-muted")} />
      ))}
    </span>
  )
}

const Kpi = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0">
    <p className="text-sm font-semibold text-muted-foreground">{label}</p>
    {children}
  </div>
)

function LevelCells({ level, previousLabel, layout }: { level: ProgressionLevel; previousLabel?: string; layout: "table" | "stack" }) {
  const cell = layout === "table" ? "py-2 pr-4 align-top" : "space-y-1"
  const Cell = layout === "table" ? "td" : "div"
  const label = (text: string) => (layout === "stack" ? <p className="text-xs font-semibold text-muted-foreground">{text}</p> : null)
  const lesson = level.lessonLog
  return (
    <>
      <Cell className={cell}>
        {label("Notes ≥ 10/20")}
        <p className="font-semibold tabular-nums"><span className="text-base text-success-soft-foreground">{level.gradesAtLeastTen.rate === null ? "—" : `${level.gradesAtLeastTen.rate} %`}</span> <span className="text-xs font-normal text-muted-foreground">· {level.gradesAtLeastTen.count}/{level.gradesAtLeastTen.total}</span></p>
        <Bar rate={level.gradesAtLeastTen.rate} tone="success" />
      </Cell>
      <Cell className={cell}>
        {label("Moyenne générale")}
        <p className="flex flex-wrap items-center gap-2">
          <span className={cn("text-base font-semibold tabular-nums", averageTone(level.average))}>{level.average === null ? "—" : decimal(level.average)}<span className="text-xs font-bold text-muted-foreground">/20</span></span>
          <Evolution value={level.evolution} against={layout === "stack" ? previousLabel : undefined} />
        </p>
        {/* <AverageGauge value={level.average} /> */}
      </Cell>
      <Cell className={cell}>
        {label("Matières clôturées")}
        <p className="text-base font-semibold tabular-nums">{level.subjects.completed}<span className="text-xs text-muted-foreground">/{level.subjects.total}</span></p>
        {/* <SubjectSegments completed={level.subjects.completed} total={level.subjects.total} /> */}
        {level.subjects.total === 0 ? null : level.subjects.toClose > 0
          ? <span className="mt-1 inline-flex rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning-strong">{level.subjects.toClose} à clôturer</span>
          : <p className="mt-1 text-xs font-medium text-success-soft-foreground">Toutes clôturées</p>}
      </Cell>

      <Cell className={cell}>
        {label("Cahier de textes")}
        <p className="font-semibold tabular-nums"><span className="text-base">{lesson.rate === null ? "—" : `${lesson.rate} %`}</span> <span className="text-xs font-normal text-muted-foreground">· {lesson.written}/{plural(lesson.held, "séance")}</span></p>
        <Bar rate={lesson.rate} tone="primary" />
        {lesson.held === 0 ? null : lesson.late > 0
          ? <span className="mt-2 inline-flex rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-medium text-danger-strong">{lesson.late} en retard</span>
          : <span className="mt-2 inline-flex rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success-soft-foreground">À jour</span>}
      </Cell>
    </>
  )
}

function ProgressionContent({ data, canViewLessonLog }: { data: DashboardProgression; canViewLessonLog: boolean }) {
  const { totals } = data
  const previousLabel = data.previousPeriod?.label
  const [showAll, setShowAll] = useState(false)
  const { visible: levels, hiddenCount } = selectProgressionLevels(data.levels, showAll)
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {data.provisional ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warning-border bg-warning-tint px-1 py-1 text-xs font-bold text-warning-strong">
            <CircleAlert className="h-4 w-4" aria-hidden="true" />Provisoire : moyennes non clôturées
          </span>
        ) : null}
        <span className="text-xs text-muted-foreground">{data.period?.label ?? "Période"} · {plural(totals.studentsGraded, "élève")} noté{totals.studentsGraded > 1 ? "s" : ""}</span>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 xl:grid-cols-4">
        <Kpi label="Moyenne générale">
          <p className={cn("mt-1 text-2xl font-extrabold tabular-nums", averageTone(totals.average))}>{totals.average === null ? "—" : decimal(totals.average)}<span className="text-lg text-muted-foreground">/20</span></p>
          <div className="mt-1"><Evolution value={totals.evolution} against={previousLabel} /></div>
        </Kpi>
        <Kpi label="Matières clôturées">
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{totals.subjects.completed}<span className="text-lg text-muted-foreground">/{totals.subjects.total}</span></p>
          <p className="mt-1 text-sm text-muted-foreground">{totals.subjects.toClose > 0 ? `${totals.subjects.toClose} à clôturer ` : "Toutes clôturées"}</p>
        </Kpi>
        <Kpi label="Notes ≥ 10/20">
          <p className="mt-1 text-2xl  font-extrabold tabular-nums text-success-soft-foreground">{totals.gradesAtLeastTen.rate === null ? "—" : totals.gradesAtLeastTen.rate}<span className="text-lg">{totals.gradesAtLeastTen.rate === null ? "" : " %"}</span></p>
          <p className="mt-1 text-sm text-muted-foreground">{totals.gradesAtLeastTen.count} sur {totals.gradesAtLeastTen.total} notes saisies</p>
        </Kpi>
        <Kpi label="Cahier de textes">
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{totals.lessonLog.rate === null ? "—" : totals.lessonLog.rate}<span className="text-lg">{totals.lessonLog.rate === null ? "" : " %"}</span></p>
          <p className="mt-1 text-sm text-muted-foreground">{totals.lessonLog.written} séance{totals.lessonLog.written > 0 ? "s" : ""} saisie{totals.lessonLog.written > 0 ? "s" : ""} sur {totals.lessonLog.held} </p>
        </Kpi>
      </div>

      {/* Tableau par niveau (≥ 1024 px) */}
      <div className="hidden lg:block" role="region" aria-label="Progression par niveau">
        <table className="w-full table-fixed text-sm">
          <thead className="border-b text-left text-sm text-muted-foreground">
            <tr>
              <th scope="col" className="w-[18%] pb-3 font-medium text-muted-foreground">Niveau</th>
              <th scope="col" className="w-[19%] pb-3 font-medium text-muted-foreground">Notes ≥ 10/20</th>
              <th scope="col" className="w-[22%] pb-3 font-medium text-muted-foreground">Moyenne générale</th>
              <th scope="col" className="w-[18%] pb-3 font-medium text-muted-foreground">Matières clôturées</th>
              <th scope="col" className="w-[23%] pb-3 font-medium text-muted-foreground">Cahier de textes</th>
            </tr>
          </thead>
          <tbody>
            {levels.map((level) => (
              <tr key={level.levelId} className="border-b last:border-0">
                <th scope="row" className="py-2 pr-4 text-left align-top font-normal">
                  <span className="block truncate text-base font-semibold" title={level.levelName}>{level.levelName}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{plural(level.classCount, "classe")} · {plural(level.studentsGraded, "élève")}</span>
                </th>
                <LevelCells level={level} layout="table" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Une ligne par niveau (< 1024 px) : moyenne et point le plus urgent ; le détail reste dans « Détails ». */}
      <ul className="divide-y border-t lg:hidden" aria-label="Progression par niveau">
        {levels.map((level) => {
          const urgent = level.lessonLog.late > 0
            ? { text: `${level.lessonLog.late} séance${level.lessonLog.late > 1 ? "s" : ""} en retard`, className: "bg-danger-soft text-danger-strong" }
            : level.subjects.toClose > 0
              ? { text: `${level.subjects.toClose} à clôturer`, className: "bg-warning-soft text-warning-strong" }
              : null
          return (
            <li key={level.levelId} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{level.levelName}</p>
                <p className="text-xs text-muted-foreground">{plural(level.classCount, "classe")} · {plural(level.studentsGraded, "élève")}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className={cn("text-base font-semibold tabular-nums", averageTone(level.average))}>{level.average === null ? "—" : decimal(level.average)}<span className="text-xs font-bold text-muted-foreground">/20</span></span>
                {urgent ? <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", urgent.className)}>{urgent.text}</span> : null}
              </div>
            </li>
          )
        })}
      </ul>

      <ShowAllButton showAll={showAll} hiddenCount={hiddenCount} onToggle={() => setShowAll((current) => !current)} />

      <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-2 text-sm">
        <span className="text-muted-foreground">Seuil de réussite : {data.passThreshold}/20</span>
        {canViewLessonLog && totals.lessonLog.late > 0 ? (
          <Link to="/academic/cahier-de-textes?tab=late" className="inline-flex min-h-11 items-center gap-1 font-bold text-primary hover:underline">
            Voir les {totals.lessonLog.late} séances en retard<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
        {totals.subjects.toClose > 0 ? (
          <Link to="/academic/report-cards" className="inline-flex min-h-11 items-center gap-1 font-bold text-primary hover:underline">
            {totals.subjects.toClose} matière{totals.subjects.toClose > 1 ? "s" : ""} à clôturer<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
      </footer>
    </>
  )
}

/** Tableau de bord directeur : « Progression pédagogique » (droit `dashboard.progression.consulter`). */
export function ProgressionCard({ schoolYearId, gradingPeriodId, canViewLessonLog }: { schoolYearId?: string; gradingPeriodId?: string; canViewLessonLog: boolean }) {
  const query = useQuery({
    queryKey: ["dashboard", "progression", schoolYearId, gradingPeriodId],
    queryFn: () => getDashboardProgression({ schoolYearId, gradingPeriodId }),
    staleTime: 60_000,
    // Changement de période : on garde la progression précédente (atténuée).
    placeholderData: keepPreviousData,
  })
  return (
    <Card data-tour="dashboard-academic" className="rounded-card shadow-sm">
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-none p-4 pb-2 sm:p-5 sm:pb-3">
        <div>
          <CardTitle className="text-xl font-semibold">Progression pédagogique</CardTitle>
          <CardDescription>Avancement de la période : résultats, clôture des notes et cahier de textes, par niveau.</CardDescription>
        </div>
        <Button
          asChild
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-10 text-blue-700"
        >
          <Link to="/academic/evaluations">Détails</Link>
        </Button>
      </CardHeader>
      <CardContent className={`space-y-4 px-4 pb-4 sm:space-y-5 sm:px-5 sm:pb-5 ${busyZoneClass(query.isPlaceholderData)}`} aria-busy={query.isPlaceholderData}>
        {query.isLoading ? (
          <div role="status" aria-label="Chargement de la progression" className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div>
        ) : query.isError || !query.data ? (
          <QueryErrorState message="Impossible de charger la progression pédagogique." onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
        ) : query.data.levels.length === 0 || (!query.data.hasEvaluations && query.data.totals.lessonLog.held === 0) ? (
          <EmptyState classNameRendu="py-6 sm:py-12" icon={BookOpenCheck} title="Aucune évaluation sur la période" message="La progression apparaîtra dès que des notes seront saisies ou des séances tenues." />
        ) : (
          <ProgressionContent data={query.data} canViewLessonLog={canViewLessonLog} />
        )}
      </CardContent>
    </Card>
  )
}
