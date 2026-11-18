import { ArrowRight, CalendarDays, ChevronRight, ClipboardList, Clock3 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { classBadge, classStateLabel, classStateSummary, type ClassProgressState } from "@/modules/academic/teacher-class-progress.logic"
import type { TeacherClassProgressRow } from "@/modules/academic/useTeacherClassProgress"
import { EmptyState } from "@/shared/components/EmptyState"
import { StatusBadge } from "@/shared/components/StatusBadge"
import type { StatusTone } from "@/shared/utils/status-tone"
import type { TeacherSchedule } from "@/modules/schedule/schedule.api"
import { type CourseStatus, type TodoItem, type TodoTone } from "../teacher-today.logic"

export const formatTime = (dateValue: string) =>
  new Date(dateValue).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" })

const SECTION_TITLE = "text-base font-semibold tracking-tight"
const LIST_SHELL = "divide-y overflow-hidden rounded-lg border bg-card shadow-sm"
const LIST_ROW = "h-auto min-h-12 w-full justify-start gap-3 whitespace-normal rounded-none px-4 py-3 text-left font-normal"

export const classStateTone: Record<ClassProgressState, StatusTone> = {
  validated: "success",
  closed: "neutral",
  "to-schedule": "neutral",
  "in-progress": "info",
  "to-validate": "warning",
}

/** Carte d'emphase unique de l'écran : le cours en cours ou le prochain (DESIGN.md §10, fond plein bleu). */
export function FocusCourseCard({ kind, schedule, startsIn, onOpenCourse, onEnterNotes }: {
  kind: "current" | "next"
  schedule: TeacherSchedule
  startsIn: string
  onOpenCourse: () => void
  onEnterNotes: () => void
}) {
  const details = [`${formatTime(schedule.start_at)} – ${formatTime(schedule.end_at)}`, schedule.room_name].filter(Boolean).join(" · ")
  return (
    <Card className="border-0 bg-blue-700 text-white shadow-sm" data-tour="teacher-dashboard-course" role="region" aria-label="Résumé des cours du jour">
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-medium text-white">
            <span>{kind === "current" ? "Cours en cours" : "Prochain cours"}</span>
            {kind === "next" ? <span> · {startsIn}</span> : null}
          </p>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums">
            <Clock3 className="h-4 w-4" aria-hidden="true" />{formatTime(schedule.start_at)}
          </span>
        </div>
        <div className="min-w-0">
          <h2 className="break-words text-xl font-semibold leading-tight">{schedule.subject_name} · {schedule.class_name}</h2>
          <p className="mt-0.5 text-sm text-white">{details}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" className="min-h-12 min-w-0 justify-center gap-2 whitespace-normal bg-background text-blue-700 hover:bg-blue-50" onClick={onOpenCourse}>
            {kind === "current" ? "Ouvrir le cours" : "Préparer le cours"}
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" className="min-h-12 min-w-0 justify-center gap-2 whitespace-normal bg-white/15 text-white hover:bg-white/25 hover:text-white" onClick={onEnterNotes}>
            Saisir les notes
            <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const radius = 26
  const circumference = 2 * Math.PI * radius
  const filled = total > 0 ? (done / total) * circumference : 0
  return (
    <div className="relative h-14 w-14 shrink-0" role="img" aria-label={`${done} cours sur ${total} assurés`}>
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
        <circle cx="32" cy="32" r={radius} className="fill-none stroke-muted" strokeWidth="6" />
        <circle cx="32" cy="32" r={radius} className="fill-none stroke-blue-600" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${filled} ${circumference}`} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums">{done}/{total}</span>
    </div>
  )
}

export function DayDoneCard({ total, absences, onOpenPlanning }: { total: number; absences: number; onOpenPlanning: () => void }) {
  const given = total - absences
  return (
    <Card className="shadow-sm" data-tour="teacher-dashboard-course" role="region" aria-label="Résumé des cours du jour">
      <CardContent className="space-y-4 p-3">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Journée terminée</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {total === 1 ? "Votre cours prévu aujourd’hui est terminé. Consultez son statut ci-dessous." : `Vos ${total} cours prévus aujourd’hui sont terminés. Consultez leur statut ci-dessous.`}
            </p>
          </div>
          <ProgressRing done={given} total={total} />
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge tone="success">{given} {given > 1 ? "cours assurés" : "cours assuré"}</StatusBadge>
          {absences > 0 ? <StatusBadge tone="danger">{absences} {absences > 1 ? "absences" : "absence"}</StatusBadge> : null}
        </div>
        <Button type="button" className="min-h-10 w-full justify-center gap-2" onClick={onOpenPlanning}>
          Voir le planning<ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  )
}

export function FreeDayCard({ onOpenPlanning }: { onOpenPlanning: () => void }) {
  return (
    <Card className="shadow-sm" data-tour="teacher-dashboard-course" role="region" aria-label="Résumé des cours du jour">
      <CardContent className="space-y-4 p-3">
        <div className="flex items-start gap-3">
          <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-semibold">Journée libre</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Aucun cours prévu aujourd’hui. Consultez votre planning ou préparez vos prochaines évaluations.</p>
          </div>
        </div>
        <Button type="button" variant="outline" className="min-h-10  w-full justify-center gap-2" onClick={onOpenPlanning}>
          Consulter mes cours<ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  )
}

export function FocusCourseSkeleton() {
  return <Card className="border-0 bg-blue-700 shadow-sm"><CardContent className="space-y-3 p-5"><Skeleton className="h-4 w-28 bg-blue-600" /><Skeleton className="h-7 w-48 bg-blue-600" /><Skeleton className="h-4 w-40 bg-blue-600" /><Skeleton className="mt-5 h-12 w-full bg-blue-600" /></CardContent></Card>
}

const dotClass: Record<TodoTone, string> = { danger: "bg-red-600", warning: "bg-amber-500", info: "bg-blue-600" }

export function TodoSection({ items, onOpen }: { items: TodoItem[]; onOpen: (href: string) => void }) {
  if (items.length === 0) return null
  const urgent = items.some((item) => item.tone === "danger")
  return (
    <section data-tour="teacher-dashboard-conduct" aria-labelledby="teacher-todo-title" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="teacher-todo-title" className={SECTION_TITLE}>À faire</h2>
        <StatusBadge tone={urgent ? "danger" : "warning"} icon={null}>{items.length} en attente</StatusBadge>
      </div>
      <div className={LIST_SHELL}>
        {items.map((item) => (
          <Button key={item.key} type="button" variant="ghost" className={LIST_ROW} onClick={() => onOpen(item.href)}>
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dotClass[item.tone])} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-snug">{item.title}</span>
              <span className="block text-xs text-muted-foreground">{item.subtitle}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Button>
        ))}
      </div>
    </section>
  )
}

export function PlanningSection({ schedules, statusOf, highlightId, onOpenPlanning }: {
  schedules: TeacherSchedule[]
  statusOf: (schedule: TeacherSchedule) => CourseStatus
  highlightId: string | null
  onOpenPlanning: () => void
}) {
  return (
    <section data-tour="teacher-dashboard-today" aria-labelledby="today-courses-title" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="today-courses-title" className={SECTION_TITLE}>Planning du jour</h2>
          <p className="text-xs text-muted-foreground">{schedules.length} cours planifié{schedules.length > 1 ? "s" : ""}</p>
        </div>
        <Button type="button" variant="ghost" className="min-h-12 px-2 text-sm font-semibold text-blue-700 dark:text-blue-300" onClick={onOpenPlanning}>Voir le planning</Button>
      </div>
      {schedules.length > 0 ? (
        <div className="space-y-2">
          {schedules.map((schedule) => {
            const status = statusOf(schedule)
            return (
              <Button
                key={schedule.id}
                type="button"
                variant="outline"
                className={cn(
                  "h-auto min-h-12 w-full justify-start gap-3 whitespace-normal rounded-lg px-4 py-3 text-left font-normal shadow-sm",
                  schedule.id === highlightId && "border-blue-600 bg-blue-50 dark:bg-blue-950/40",
                )}
                onClick={onOpenPlanning}
              >
                <span className="w-11 shrink-0 text-sm font-semibold tabular-nums">{formatTime(schedule.start_at)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{schedule.subject_name} · {schedule.class_name}</span>
                  {schedule.room_name ? <span className="block truncate text-xs text-muted-foreground">{schedule.room_name}</span> : null}
                </span>
                <StatusBadge tone={status.tone} className="shrink-0 transition-colors duration-200">{status.label}</StatusBadge>
              </Button>
            )
          })}
        </div>
      ) : (
        <EmptyState title="Aucun cours aujourd’hui" message="Vos cours apparaîtront ici lorsqu’ils seront planifiés." classNameRendu="rounded-lg border border-dashed px-4 py-6" />
      )}
    </section>
  )
}

/** Lecture d'une classe : pastille, matière, progression des notes, étape suivante. Partagée avec l'accueil de Notes. */
export function ClassProgressRow({ row, onOpen, className }: { row: TeacherClassProgressRow; onOpen: () => void; className?: string }) {
  const progress = row.progress
  return (
    <Button type="button" variant="ghost" className={cn(LIST_ROW, "items-start gap-3 py-3.5", className)} onClick={onOpen}>
      
      <span className="min-w-0 flex-1 space-y-2">
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-semibold">{row.className}</span>
          {progress ? <StatusBadge tone={classStateTone[progress.state]} icon={null} className="shrink-0">{classStateLabel[progress.state]}</StatusBadge> : null}
        </span>
        {progress && progress.subjectNames.length > 0 ? <span className="block truncate text-xs text-muted-foreground">{progress.subjectNames.join(", ")}</span> : null}
        {progress ? (
          <>
            <Progress value={progress.percent} aria-label={`Notes saisies en ${row.className}`} className="h-1.5" />
            <span className="block text-xs text-muted-foreground">Notes {progress.entered}/{progress.expected} · {classStateSummary[progress.state]}</span>
          </>
        ) : row.isLoading ? <Skeleton className="h-2 w-full" /> : <span className="block text-sm text-muted-foreground">{row.isError ? "Avancement indisponible" : "Aucune période de saisie ouverte"}</span>}
      </span>
      <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Button>
  )
}

export function ClassesSection({ rows, periodLabel, isLoading, onOpen }: {
  rows: TeacherClassProgressRow[]
  periodLabel: string
  isLoading: boolean
  onOpen: (row: TeacherClassProgressRow) => void
}) {
  return (
    <section aria-labelledby="teaching-title" className="space-y-3" data-tour="teacher-dashboard-classes">
      <h2 id="teaching-title" className={SECTION_TITLE}>Mes classes{periodLabel ? ` · ${periodLabel}` : ""}</h2>
      {isLoading && rows.length === 0 ? <div className="space-y-2"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div> : null}
      {!isLoading && rows.length === 0 ? <EmptyState title="Aucune classe attribuée" message="Demandez à la direction de vérifier vos affectations." classNameRendu="rounded-lg border border-dashed px-4 py-6" /> : null}
      {rows.length > 0 ? (
        <div className={LIST_SHELL}>
          {rows.map((row) => <ClassProgressRow key={row.classId} row={row} onOpen={() => onOpen(row)} />)}
        </div>
      ) : null}
    </section>
  )
}
