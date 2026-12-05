import { useMemo } from "react"
import { useQueries, useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { fetchWeeklySchedule, getTeacherMonthlyAttendance, type TeacherMonthlyAttendanceRow } from "@/modules/teachers/teachers.api"
import { QueryErrorState, StatusPill, SubjectPill } from "@/shared/components"
import type { StatusTone } from "@/shared/components/StatusPill"
import { buildSubjectToneIndex } from "@/shared/components/SubjectPill"
import { businessToday } from "@/shared/lib/academic-calendar"
import { cn } from "@/lib/utils"

import { isoDayOfWeek, resolveWeekSlotState, WEEK_DAYS, WEEK_SLOT_CARD_CLASS, weekDayDates } from "./teacher-detail.helpers"

const LEGEND: ReadonlyArray<{ label: string; tone: StatusTone }> = [
  { label: "Présent", tone: "success" },
  { label: "À valider", tone: "warning" },
  { label: "Absent", tone: "danger" },
  { label: "En cours", tone: "info" },
  { label: "À venir", tone: "neutral" },
]

export function TeacherWeekScheduleCard({ teacherId, canViewAttendance }: { teacherId: string; canViewAttendance: boolean }) {
  const navigate = useNavigate()
  const query = useQuery({
    queryKey: ["schedule", "weekly", teacherId],
    queryFn: () => fetchWeeklySchedule(),
  })

  const today = businessToday()
  const todayIso = isoDayOfWeek(today)
  const dayDates = useMemo(() => weekDayDates(today), [today])

  // Les pointages viennent du détail mensuel (même clé que l'onglet Présences) : une semaine peut chevaucher deux mois.
  const months = useMemo(() => [...new Set(Object.values(dayDates).map((date) => date.slice(0, 7)))], [dayDates])
  const attendanceQueries = useQueries({
    queries: months.map((month) => ({
      queryKey: ["teacher", teacherId, "monthly-attendance", month],
      queryFn: () => getTeacherMonthlyAttendance(teacherId, month),
      enabled: canViewAttendance,
    })),
  })
  const attendanceRows = attendanceQueries.flatMap((attendanceQuery) => attendanceQuery.data?.rows ?? [])
  const attendanceBySlot = new Map(
    attendanceRows.filter((row) => row.scheduleId).map((row) => [`${row.scheduleId}|${row.date}`, row] as const)
  )
  const hasAttendance = attendanceQueries.length > 0 && attendanceQueries.every((attendanceQuery) => attendanceQuery.isSuccess)
  const now = new Date()

  const slots = useMemo(
    () =>
      (query.data?.schedules ?? [])
        .filter((item) => item.teacher.id === teacherId)
        .sort((a, b) => a.timeSlot.sortOrder - b.timeSlot.sortOrder || a.timeSlot.startTime.localeCompare(b.timeSlot.startTime)),
    [query.data?.schedules, teacherId]
  )

  const subjects = useMemo(() => [...new Set(slots.map((slot) => slot.subject))].sort((a, b) => a.localeCompare(b, "fr")), [slots])
  const toneIndex = useMemo(() => buildSubjectToneIndex(subjects), [subjects])
  const showSubjectOnSlots = subjects.length >= 2
  const weekendCount = slots.filter((slot) => slot.dayOfWeek > 5).length

  return (
    <Card className="h-full" aria-busy={query.isLoading}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0  p-4">
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          <span>Emploi du temps de la semaine</span>
          {subjects.length === 1 ? <span className="font-semibold text-muted-foreground">· {subjects[0]}</span> : null}
          {showSubjectOnSlots
            ? subjects.map((subject) => <SubjectPill key={subject} name={subject} toneIndex={toneIndex.get(subject)} />)
            : null}
        </CardTitle>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => navigate("/schedule")}>
          Voir l'EDT complet
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 p-4">
        {query.isLoading ? (
          <div className="space-y-2" role="status">
            <p className="text-sm text-muted-foreground">Chargement…</p>
            <div className="grid grid-cols-5 gap-2">
              {WEEK_DAYS.map((day) => (
                <Skeleton key={day.iso} className="h-28 w-full" />
              ))}
            </div>
          </div>
        ) : query.isError ? (
          <QueryErrorState message="Impossible de charger l'emploi du temps." onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
        ) : slots.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground shadow">
            Aucun créneau cette semaine pour ce professeur.
          </p>
        ) : (
          <div className="space-y-2">
            <div className="overflow-x-auto">
              <div className="grid min-w-[760px] grid-cols-5 gap-2">
                {WEEK_DAYS.map((day) => {
                  const daySlots = slots.filter((slot) => slot.dayOfWeek === day.iso)
                  const isToday = day.iso === todayIso
                  return (
                    <section
                      key={day.iso}
                      aria-label={day.label}
                      className={cn("min-w-[125px] space-y-2 rounded-lg p-2", isToday && "bg-accent")}
                    >
                      <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-sm font-semibold">{day.label}</h3>
                        {isToday ? (
                          <span className="inline-flex whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-accent-foreground">
                            Aujourd'hui
                          </span>
                        ) : null}
                      </div>
                      {daySlots.length === 0 ? <p className="text-xs text-muted-foreground">—</p> : null}
                      {daySlots.map((slot) => {
                        const attendance = hasAttendance ? attendanceBySlot.get(`${slot.id}|${dayDates[day.iso]}`) : undefined
                        const state = attendance ? resolveWeekSlotState(attendance, now) : null
                        return (
                        <div
                          key={slot.id}
                          className={cn("space-y-1 rounded-md border p-2", state ? WEEK_SLOT_CARD_CLASS[state.key] : "border-border bg-card")}
                        >
                          <p className="whitespace-nowrap text-sm font-semibold tabular-nums">
                            {slot.timeSlot.startTime} – {slot.timeSlot.endTime} 
                          </p>
                          {showSubjectOnSlots ? <SubjectPill name={slot.subject} toneIndex={toneIndex.get(slot.subject)} /> : null}
                          <p className="whitespace-nowrap text-xs text-muted-foreground">
                            {slot.class.name} · {slot.room.name}
                          </p>
                          {state ? (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              {state.detail ? <span className="text-xs text-muted-foreground"><StatusPill className=" p-0" tone={state.tone}>{cn( "(", state.detail, ")")}</StatusPill> </span> : null}
                            </div>
                          ) : null}
                        </div>
                        )
                      })}
                    </section>
                  )
                })}
              </div>
            </div>
            {hasAttendance ? (
              <ul className="flex flex-wrap items-center gap-2" aria-label="Légende des états de cours">
                {LEGEND.map((item) => (
                  <li key={item.label}><StatusPill tone={item.tone}>{item.label}</StatusPill></li>
                ))}
              </ul>
            ) : null}
            {weekendCount > 0 ? (
              <p className="text-xs text-muted-foreground">
                + {weekendCount} créneau{weekendCount > 1 ? "x" : ""} le week-end, visible{weekendCount > 1 ? "s" : ""} dans l'EDT complet.
              </p>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
