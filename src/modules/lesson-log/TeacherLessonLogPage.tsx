import { useNavigate, useSearchParams } from "react-router-dom"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { PenLine, Paperclip, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/shared/components/EmptyState"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { MonthSelect } from "@/shared/components/MonthSelect"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { TeacherPageBand } from "@/shared/components/layout/TeacherBand"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { teacherLessonLogTourSteps } from "@/shared/lib/tour-steps"
import { errorMessageOf } from "./lesson-log-errors"
import { fetchTeacherLessonLog, type LessonLogSession } from "./lesson-log.api"
import { HOMEWORK_TYPE_LABEL, formatDayHeading, formatShortDate, groupByDay, teacherEntryBadge } from "./lesson-log.logic"
import { LessonLogStatusPill } from "./components/LessonLogStatusPill"

const BAND_SELECT = "min-h-10 rounded-field border-0 bg-card text-base font-bold text-foreground shadow-none"

const editorPath = (session: { scheduleId: string; sessionDate: string }) => `/cahier-de-textes/${session.scheduleId}/${session.sessionDate}`

function EntryCard({ session, onEdit }: { session: LessonLogSession; onEdit: () => void }) {
  const entry = session.entry!
  const badge = teacherEntryBadge(entry.status, entry.correctionRequested)
  return (
    <li className="space-y-3 rounded-card bg-card p-4 shadow-soft">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-field border border-input text-sm font-semibold tabular-nums">{session.startTime}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-item font-semibold">{session.subjectName} · {session.className}</span>
          {session.roomName ? <span className="block truncate text-xs text-muted-foreground">{session.roomName}</span> : null}
        </span>
        <Button type="button" variant="outline" size="icon" className="h-10 w-12 shrink-0 rounded-button text-brand-strong" aria-label={`Modifier ${session.subjectName} · ${session.className} du ${formatShortDate(session.sessionDate)}`} onClick={onEdit}>
          <PenLine className="h-5 w-5" aria-hidden="true" />
        </Button>
      </div>
      {entry.content ? <p className="line-clamp-4 whitespace-pre-line break-words text-item">{entry.content}</p> : null}
      {entry.correctionRequested && entry.correctionComment ? (
        <p className="rounded-field bg-danger-soft p-2 text-sm text-danger-strong"><span className="font-bold">Correction demandée : </span>{entry.correctionComment}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {entry.homework ? (
          <LessonLogStatusPill tone="warning" icon={PenLine} className="whitespace-normal">
            {entry.homework.description?.trim() || HOMEWORK_TYPE_LABEL[entry.homework.type]}{entry.homework.dueDate ? ` · ${formatShortDate(entry.homework.dueDate)}` : ""}
          </LessonLogStatusPill>
        ) : null}
        {entry.attachmentCount > 0 ? (
          <LessonLogStatusPill tone="neutral" icon={Paperclip}>{entry.attachmentCount} pièce{entry.attachmentCount > 1 ? "s" : ""} jointe{entry.attachmentCount > 1 ? "s" : ""}</LessonLogStatusPill>
        ) : null}
        <LessonLogStatusPill tone={badge.tone} icon={entry.status === "published" ? ShieldCheck : undefined}>{badge.label}</LessonLogStatusPill>
      </div>
    </li>
  )
}

/** Cahier de textes du professeur : séances à rédiger puis entrées par jour, filtrées par période et classe. */
export default function TeacherLessonLogPage() {
  const navigate = useNavigate()
  const tour = useTourGuide("teacher-lesson-log", true)
  const [params, setParams] = useSearchParams()
  const gradingPeriodId = params.get("period") ?? undefined
  const classId = params.get("class") ?? undefined
  const month = params.get("month") ?? undefined
  const listQuery = useQuery({
    queryKey: ["lesson-log", "teacher", "list", gradingPeriodId ?? "", classId ?? "", month ?? ""],
    queryFn: () => fetchTeacherLessonLog({ gradingPeriodId, classId, month }),
    // Changement de période, de classe ou de mois : on garde la liste précédente (atténuée) ; les filtres gardent leurs options.
    placeholderData: keepPreviousData,
  })
  const data = listQuery.data
  const setFilter = (key: "period" | "class" | "month", value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value && value !== "all") next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })

  const periodLabel = data?.periods.find((item) => item.id === data.gradingPeriodId)?.label ?? "Période"
  const classLabel = data?.classes.find((item) => item.id === data.classId)?.name ?? "Toutes les classes"
  const total = (data?.pending.length ?? 0) + (data?.entries.length ?? 0)

  return (
    <>
      <OfflineIndicator offlineCapable />
      <TourGuide steps={teacherLessonLogTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
      <TeacherPageBand title="Cahier de textes" subtitle="Ce qui a été vu et le travail à faire." tourId="teacher-lesson-log-header"></TeacherPageBand>
        <div className="grid grid-cols-2 gap-3" data-tour="teacher-lesson-log-filters">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="teacher-ll-period" className="font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-xs text-muted-foreground">Période</Label>
            <Select value={data?.gradingPeriodId ?? ""} onValueChange={(value) => setFilter("period", value)} disabled={!data?.periods.length || Boolean(month)}>
              <SelectTrigger id="teacher-ll-period" className={BAND_SELECT}><SelectValue placeholder="Période" /></SelectTrigger>
              <SelectContent>{(data?.periods ?? []).map((period) => <SelectItem key={period.id} value={period.id}>{period.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="teacher-ll-class" className="font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-xs text-muted-foreground">Classe</Label>
            <Select value={classId ?? "all"} onValueChange={(value) => setFilter("class", value)}>
              <SelectTrigger id="teacher-ll-class" className={BAND_SELECT}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes les classes</SelectItem>
                {(data?.classes ?? []).map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2 min-w-0 space-y-1">
            <Label htmlFor="teacher-ll-month" className="font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-xs text-muted-foreground">Mois</Label>
            <MonthSelect id="teacher-ll-month" months={data?.months ?? []} value={month ?? ""} triggerClassName={BAND_SELECT} onChange={(value) => setFilter("month", value)} />
          </div>
        </div>

      <div className="space-y-5">
        {listQuery.isLoading ? (
          <div role="status" aria-label="Chargement du cahier de textes" className="space-y-3"><Skeleton className="h-40 rounded-card" /><Skeleton className="h-32 rounded-card" /></div>
        ) : listQuery.isError || !data ? (
          <QueryErrorState title="Cahier de textes indisponible" message={errorMessageOf(listQuery.error, "Vérifiez la connexion puis réessayez.")} onRetry={() => void listQuery.refetch()} isRetrying={listQuery.isFetching} />
        ) : (
          <div className={`space-y-5 ${busyZoneClass(listQuery.isPlaceholderData)}`} aria-busy={listQuery.isPlaceholderData}>
            <p className="text-sm text-muted-foreground mt-4">{periodLabel} · {classLabel} · <span className="font-bold text-foreground">{total} séance{total > 1 ? "s" : ""}</span></p>

            {data.pending.length > 0 ? (
              <section aria-labelledby="ll-pending-title" data-tour="teacher-lesson-log-pending" className="rounded-card border border-warning-border bg-warning-tint p-4">
                <div className="flex items-center justify-between gap-3 border-b border-warning-border pb-2">
                  <h2 id="ll-pending-title" className="text-section font-semibold">À rédiger</h2>
                  <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-warning-soft px-2 text-sm font-semibold text-warning-strong">{data.pending.length}</span>
                </div>
                <ul className="divide-y divide-warning-border">
                  {data.pending.map((session) => (
                    <li key={`${session.scheduleId}-${session.sessionDate}`} className="flex items-center gap-3 py-3">
                      <span className="w-12 shrink-0 text-sm font-semibold tabular-nums leading-5">{session.startTime}<br /><span className="font-normal text-muted-foreground">{session.endTime}</span></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-item font-semibold">{session.subjectName} · {session.className}</span>
                        <span className={cn("block truncate text-sm", session.status === "late" ? "font-semibold text-danger-strong" : "text-muted-foreground")}>
                          {session.status === "late" ? "En retard · " : ""}{session.entry?.status === "draft" ? "Brouillon · " : ""}{formatShortDate(session.sessionDate)}{session.roomName ? ` · ${session.roomName}` : ""}
                        </span>
                      </span>
                      <Button type="button" className="min-h-10 shrink-0 gap-2 rounded-button px-4" onClick={() => navigate(editorPath(session))}>
                        <PenLine className="h-4 w-4" aria-hidden="true" />Rédiger
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {data.entries.length === 0 && data.pending.length === 0 ? (
              <EmptyState headingLevel={2} title="Aucune séance pour ces filtres" message="Les séances apparaissent ici dès qu’un cours est pointé comme assuré." />
            ) : null}

            {groupByDay(data.entries).map((group) => (
              <section key={group.date} aria-labelledby={`ll-day-${group.date}`} className="space-y-3" data-tour="teacher-lesson-log-entries">
                <h2 id={`ll-day-${group.date}`} className="text-section font-semibold">{formatDayHeading(group.date)}</h2>
                <ul className="space-y-3">
                  {group.items.map((session) => <EntryCard key={`${session.scheduleId}-${session.sessionDate}`} session={session} onEdit={() => navigate(editorPath(session))} />)}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
