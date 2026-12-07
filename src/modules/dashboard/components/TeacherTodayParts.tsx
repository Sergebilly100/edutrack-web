import { ArrowRight, CalendarDays, ChevronRight, ClipboardList, Clock3, NotebookText } from "lucide-react"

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

const SECTION_TITLE = "text-section font-bold"
const LIST_SHELL = "divide-y overflow-hidden rounded-card bg-card shadow-soft"
const LIST_ROW = "h-auto min-h-14 w-full justify-start gap-3 whitespace-normal rounded-none px-4 py-3 text-left font-normal hover:translate-y-0"
/** Carte blanche de l'espace professeur (rayon 18 px, ombre légère, sans bordure). */
const CARD = "rounded-card border-0 bg-card shadow-soft"

export const classStateTone: Record<ClassProgressState, StatusTone> = {
  validated: "success",
  closed: "neutral",
  "to-schedule": "neutral",
  "in-progress": "info",
  upcoming: "neutral",
  "to-reschedule": "warning",
  "to-validate": "warning",
}

/** Carte du cours en cours ou du prochain cours : elle chevauche le bas du bandeau bleu de l'accueil. */
export function FocusCourseCard({ kind, schedule, startsIn, onOpenCourse, onEnterNotes, canEnterNotes = true, className, evaluationReminder }: {
  kind: "current" | "next"
  schedule: TeacherSchedule
  startsIn: string
  onOpenCourse: () => void
  onEnterNotes: () => void
  /** La classe a des notes en attente de saisie : sinon « Saisir les notes » n'a rien à proposer et disparaît. */
  canEnterNotes?: boolean
  className?: string
  /** Rappel d'un devoir prévu sur ce cours (« Évaluation prévue »). */
  evaluationReminder?: string
}) {
  return (
    <Card className={cn(CARD, className)} data-tour="teacher-dashboard-course" role="region" aria-label="Résumé des cours du jour">
      <CardContent className="space-y-2 p-3">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-sm text-muted-foreground">
            <span>{kind === "current" ? "Cours en cours" : "Prochain cours"}</span>
            {kind === "next" ? <span> · {startsIn}</span> : null}
          </p>
          <span className="inline-flex shrink-0 items-center rounded-full bg-brand-soft px-3 py-1 text-sm font-bold tabular-nums text-brand-strong">
            {formatTime(schedule.start_at)}
          </span>
        </div>
        <h2 className="text-balance break-words text-[1.625rem] font-extrabold leading-tight tracking-tight">{schedule.subject_name} · {schedule.class_name}</h2>
        {evaluationReminder ? <StatusBadge tone="warning" icon={ClipboardList} className="rounded-full border-transparent px-2.5 py-1 text-xs font-bold">{evaluationReminder}</StatusBadge> : null}
        <dl className="grid grid-cols-2 gap-3">
          <div className="min-w-0 rounded-field bg-brand-tint px-3 py-2.5">
            <dt className="text-xs text-muted-foreground">Horaire</dt>
            <dd className="truncate text-item font-bold tabular-nums">{formatTime(schedule.start_at)} – {formatTime(schedule.end_at)}</dd>
          </div>
          <div className="min-w-0 rounded-field bg-brand-tint px-3 py-2.5">
            <dt className="text-xs text-muted-foreground">Lieu</dt>
            <dd className="truncate text-item font-bold">{schedule.room_name || "—"}</dd>
          </div>
        </dl>
        <div className={cn("grid gap-3", canEnterNotes ? "grid-cols-2" : "grid-cols-1")}>
          <Button type="button" className="h-auto min-h-12 min-w-0 justify-center gap-1.5 whitespace-normal rounded-button px-3 text-sm font-bold" onClick={onOpenCourse}>
            {kind === "current" ? "Ouvrir le cours" : "Préparer le cours"}
            {/* Sous 400 px la flèche céderait la place au libellé (retour à la ligne) : on la retire. */}
            <ArrowRight className="h-4 w-4 shrink-0 max-[399px]:hidden" aria-hidden="true" />
          </Button>
          {canEnterNotes ? (
            <Button type="button" variant="outline" className="h-auto min-h-12 min-w-0 justify-center gap-1.5 whitespace-normal rounded-button border-input bg-card px-3 text-sm font-bold text-brand-strong shadow-none hover:translate-y-0 hover:text-brand-strong" onClick={onEnterNotes}>
              <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
              Saisir les notes
            </Button>
          ) : null}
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
        <circle cx="32" cy="32" r={radius} className="fill-none stroke-primary" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${filled} ${circumference}`} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums">{done}/{total}</span>
    </div>
  )
}

export function DayDoneCard({ total, absences, onOpenPlanning, className }: { total: number; absences: number; onOpenPlanning: () => void; className?: string }) {
  const given = total - absences
  return (
    <Card className={cn(CARD, className)} data-tour="teacher-dashboard-course" role="region" aria-label="Résumé des cours du jour">
      <CardContent className="space-y-4 p-3">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-section font-extrabold">Journée terminée</h2>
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
        <Button type="button" className="min-h-10 w-full justify-center gap-2 rounded-button text-item font-bold" onClick={onOpenPlanning}>
          Voir le planning<ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  )
}

export function FreeDayCard({ onOpenPlanning, className }: { onOpenPlanning: () => void; className?: string }) {
  return (
    <Card className={cn(CARD, className)} data-tour="teacher-dashboard-course" role="region" aria-label="Résumé des cours du jour">
      <CardContent className="space-y-4 p-3">
        <div className="flex items-start gap-3">
          <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-section font-extrabold">Journée libre</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Aucun cours prévu aujourd’hui. Consultez votre planning ou préparez vos prochaines évaluations.</p>
          </div>
        </div>
        <Button type="button" variant="outline" className="min-h-10 w-full justify-center gap-2 rounded-button bg-card text-item font-bold shadow-none hover:translate-y-0" onClick={onOpenPlanning}>
          Consulter mes cours<ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  )
}

export function FocusCourseSkeleton({ className }: { className?: string }) {
  return <Card className={cn(CARD, className)}><CardContent className="space-y-3 p-3"><Skeleton className="h-4 w-36" /><Skeleton className="h-8 w-52" /><div className="grid grid-cols-2 gap-3"><Skeleton className="h-14" /><Skeleton className="h-14" /></div><Skeleton className="h-12 w-full" /></CardContent></Card>
}

const dotClass: Record<TodoTone, string> = { danger: "bg-danger-strong", warning: "bg-amber-500", info: "bg-primary" }

export function TodoSection({ items, onOpen }: { items: TodoItem[]; onOpen: (href: string) => void }) {
  if (items.length === 0) return null
  const urgent = items.some((item) => item.tone === "danger")
  return (
    <section data-tour="teacher-dashboard-conduct" aria-labelledby="teacher-todo-title" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="teacher-todo-title" className={SECTION_TITLE}>À faire</h2>
        <StatusBadge tone={urgent ? "danger" : "warning"} icon={null}>{items.length} en attente</StatusBadge>
      </div>
      <div className={LIST_SHELL}>
        {items.map((item) => (
          <Button key={item.key} type="button" variant="ghost" className={LIST_ROW} onClick={() => onOpen(item.href)}>
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dotClass[item.tone])} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-item font-bold leading-snug">{item.title}</span>
              <span className="block text-xs text-muted-foreground">{item.subtitle}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Button>
        ))}
      </div>
    </section>
  )
}

export function PlanningSection({ schedules, statusOf, highlightId, onOpenPlanning, lessonLogOf, onOpenLessonLog }: {
  schedules: TeacherSchedule[]
  statusOf: (schedule: TeacherSchedule) => CourseStatus
  highlightId: string | null
  onOpenPlanning: () => void
  /**
   * Cahier de textes du cours : « pending » = à rédiger et « correction » = correction demandée par la direction
   * (icône mise en évidence), « open » = déjà rédigé, null = cours non assuré.
   */
  lessonLogOf?: (schedule: TeacherSchedule) => "pending" | "correction" | "open" | null
  onOpenLessonLog?: (schedule: TeacherSchedule) => void
}) {
  return (
    <section data-tour="teacher-dashboard-today" aria-labelledby="today-courses-title" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="today-courses-title" className={SECTION_TITLE}>Planning du jour</h2>
          <p className="text-xs text-muted-foreground">{schedules.length} cours planifié{schedules.length > 1 ? "s" : ""}</p>
        </div>
        <Button type="button" variant="ghost" className="-mr-2 min-h-10 px-2 text-sm font-bold text-primary hover:translate-y-0 hover:bg-transparent hover:text-primary" onClick={onOpenPlanning}>Voir le planning</Button>
      </div>
      {schedules.length > 0 ? (
        <div className="space-y-2">
          {schedules.map((schedule) => {
            const status = statusOf(schedule)
            const highlighted = schedule.id === highlightId
            const lessonLog = lessonLogOf?.(schedule) ?? null
            return (
              <div key={schedule.id} className={cn("flex items-center gap-2 rounded-card bg-card pr-3 shadow-soft", highlighted && "ring-2 ring-inset ring-primary")}>
              <Button
                type="button"
                variant="ghost"
                className="h-auto min-h-16 min-w-0 flex-1 justify-start gap-3 whitespace-normal rounded-card bg-card px-3 py-3 text-left font-normal hover:translate-y-0 hover:bg-card"
                onClick={onOpenPlanning}
              >
                <span className={cn(
                  "flex h-12 w-14 shrink-0 items-center justify-center rounded-field text-sm font-extrabold tabular-nums",
                  highlighted ? "bg-ink text-ink-foreground" : "border border-input",
                )}>{formatTime(schedule.start_at)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-item font-bold">{schedule.subject_name} · {schedule.class_name}</span>
                  {schedule.room_name ? <span className="block truncate text-xs text-muted-foreground">{schedule.room_name}</span> : null}
                </span>
                <StatusBadge tone={status.tone} icon={null} className="shrink-0 rounded-full border-transparent px-2.5 py-1 font-bold transition-colors duration-200">{status.label}</StatusBadge>
              </Button>
              {lessonLog && onOpenLessonLog ? (
                <Button type="button" variant="outline" size="icon"
                  className={cn("h-12 w-12 shrink-0 rounded-button", lessonLog === "pending" || lessonLog === "correction" ? "border-warning-border bg-warning-soft text-warning-strong hover:bg-warning-soft" : "text-brand-strong")}
                  aria-label={`Cahier de textes de ${schedule.subject_name} · ${schedule.class_name}${lessonLog === "pending" ? " : à rédiger" : lessonLog === "correction" ? " : correction demandée" : ""}`}
                  onClick={() => onOpenLessonLog(schedule)}>
                  <NotebookText className="h-5 w-5" aria-hidden="true" />
                </Button>
              ) : null}
              </div>
            )
          })}
        </div>
      ) : (
        <EmptyState title="Aucun cours aujourd’hui" message="Vos cours apparaîtront ici lorsqu’ils seront planifiés." classNameRendu="rounded-card border border-dashed px-1 py-1" />
      )}
    </section>
  )
}

/** Lecture d'une classe : pastille, matière, progression des notes, étape suivante. Partagée avec l'accueil de Notes. */
export function ClassProgressRow({ row, onOpen, className }: { row: TeacherClassProgressRow; onOpen: () => void; className?: string }) {
  const progress = row.progress
  // Début de période : une barre « 0/0 » et un badge n'apprennent rien, une phrase dit quoi faire.
  const notStarted = progress?.state === "to-schedule" && progress.expected === 0
  // Aucun devoir n'a encore eu lieu : « Notes 0/0 » n'apprendrait rien.
  const nothingDue = progress?.expected === 0 && (progress.state === "upcoming" || progress.state === "to-reschedule")
  return (
    <Button type="button" variant="ghost" className={cn(LIST_ROW, CARD, "items-start gap-3 py-4 hover:bg-card", className)} onClick={onOpen}>
      <span className="min-w-0 flex-1 space-y-2">
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-section font-extrabold">{row.className}</span>
          {progress && !notStarted ? <StatusBadge tone={classStateTone[progress.state]} icon={null} className="shrink-0 rounded-full border-transparent">{classStateLabel[progress.state]}</StatusBadge> : null}
        </span>
        {progress && progress.subjectNames.length > 0 ? <span className="-mt-1.5 block truncate text-sm text-muted-foreground">{progress.subjectNames.join(", ")}</span> : null}
        {notStarted ? <span className="block text-xs text-muted-foreground">Aucune évaluation pour le moment · touchez pour en programmer une</span> : nothingDue ? <span className="block text-xs text-muted-foreground">{progress.state === "upcoming" ? "Devoir à venir · rien à saisir pour l’instant" : "Devoir non tenu · à reprogrammer"}</span> : progress ? (
          <>
            <Progress value={progress.percent} aria-label={`Notes saisies en ${row.className}`} className="h-2 bg-border" />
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
      {isLoading && rows.length === 0 ? <div className="space-y-2"><Skeleton className="h-24 w-full rounded-card" /><Skeleton className="h-24 w-full rounded-card" /></div> : null}
      {!isLoading && rows.length === 0 ? <EmptyState title="Aucune classe attribuée" message="Demandez à la direction de vérifier vos affectations." classNameRendu="rounded-card border border-dashed px-3 py-3" /> : null}
      {rows.length > 0 ? (
        <div className="space-y-2">
          {rows.map((row) => <ClassProgressRow key={row.classId} row={row} onOpen={() => onOpen(row)} />)}
        </div>
      ) : null}
    </section>
  )
}
