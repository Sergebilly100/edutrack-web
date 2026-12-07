import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight, ClipboardList } from "lucide-react"

import { QueryErrorState } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { keepPreviousWithin } from "@/shared/lib/query-placeholder"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { getParentSchedule, listParentStudents, type ParentScheduleDay, type ParentScheduleSlot } from "@/modules/parent-portal/parent.api"
import { parentSlotStatusMeta } from "@/modules/parent-portal/parent-slot-status"
import { ParentStudentSelector } from "@/modules/parent-portal/ParentStudentSelector"
import {
  PARENT_ERROR_CLASS,
  ParentCardsSkeleton,
  ParentEmpty,
  ParentPageHeader,
  ParentPill,
  ParentSlotPill,
} from "@/modules/parent-portal/ParentUi"
import { currentIsoWeek, shiftIsoWeek, weekDaysFr } from "@/modules/parent-portal/parent.utils"
import { todayInBusinessTimezone } from "@/shared/lib/business-date"

const SELECTED_STUDENT_STORAGE_KEY = "parent_selected_student_id"

type DayViewItem = {
  date: string
  label: string
  slots: ParentScheduleSlot[]
  evaluations: NonNullable<ParentScheduleDay["evaluations"]>
}

const hasEvaluation = (day: DayViewItem) =>
  day.evaluations.length > 0 || day.slots.some((slot) => (slot.evaluations?.length ?? 0) > 0)

export default function ParentSchedulePage() {
  const studentsQuery = useQuery({
    queryKey: ["parent", "students", "schedule-page"],
    queryFn: listParentStudents,
  })

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => sessionStorage.getItem(SELECTED_STUDENT_STORAGE_KEY) ?? ""
  )
  const [week, setWeek] = useState(currentIsoWeek())
  const [selectedDayIndex, setSelectedDayIndex] = useState(0)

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

  const scheduleQuery = useQuery({
    queryKey: ["parent", "schedule", selectedStudentId, week],
    queryFn: () => getParentSchedule(selectedStudentId, week),
    enabled: selectedStudentId.length > 0,
    // Changement de semaine : on garde la semaine précédente (atténuée). Changement d'enfant : on recharge, l'ancien planning serait trompeur.
    placeholderData: keepPreviousWithin((key) => key[2] === selectedStudentId),
  })

  const selectedStudent = useMemo(
    () => (studentsQuery.data ?? []).find((item) => item.id === selectedStudentId) ?? null,
    [selectedStudentId, studentsQuery.data]
  )

  const days: DayViewItem[] = useMemo(
    () =>
      (scheduleQuery.data?.days ?? [])
        .map((day, index) => ({
          date: day.day,
          label: weekDaysFr[index] ?? "Jour",
          slots: day.slots,
          evaluations: day.evaluations ?? [],
        }))
        .filter((day) => new Date(`${day.date}T00:00:00.000Z`).getUTCDay() !== 0),
    [scheduleQuery.data]
  )

  const weekRangeLabel = useMemo(() => {
    if (days.length === 0) return week
    const formatter = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })
    const start = formatter.format(new Date(`${days[0].date}T00:00:00.000Z`))
    const end = formatter.format(new Date(`${days[days.length - 1].date}T00:00:00.000Z`))
    return `Du ${start} au ${end}`
  }, [days, week])

  useEffect(() => {
    if (!scheduleQuery.data) return
    const today = todayInBusinessTimezone()
    const idx = days.findIndex((d) => d.date === today)
    setSelectedDayIndex(idx >= 0 ? idx : 0)
  }, [scheduleQuery.data, selectedStudentId, week, days])

  const isInitialScheduleLoading = scheduleQuery.isPending && !scheduleQuery.data

  if (studentsQuery.isLoading) {
    return (
      <div className="space-y-3 text-base">
        <ParentPageHeader title="Emploi du temps" />
        <ParentCardsSkeleton label="Chargement de l'emploi du temps" count={3} cardClassName="h-24" />
      </div>
    )
  }

  // Audit F-T11-01 : une erreur de chargement ne doit pas s'afficher comme un emploi du temps vide.
  if (studentsQuery.isError && !studentsQuery.data) {
    return (
      <QueryErrorState
        className={PARENT_ERROR_CLASS}
        title="Emploi du temps indisponible"
        message="Impossible de charger la liste de vos enfants. Vérifiez votre connexion puis réessayez."
        onRetry={() => void studentsQuery.refetch()}
        isRetrying={studentsQuery.isFetching}
      />
    )
  }

  return (
    <div className="space-y-3 text-base">
      <ParentPageHeader title="Emploi du temps" />

      <ParentStudentSelector
        students={studentsQuery.data ?? []}
        selectedStudentId={selectedStudentId}
        onSelect={handleSelectStudent}
      />

      <section className="space-y-3" data-tour="parent-schedule-week">
        <div className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Afficher la semaine précédente"
            className="h-11 w-11 shrink-0 rounded-full border bg-card shadow-none hover:translate-y-0 hover:bg-card"
            onClick={() => setWeek((prev) => shiftIsoWeek(prev, -1))}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Button>
          <span className="min-w-0 text-center text-base font-extrabold">{weekRangeLabel}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Afficher la semaine suivante"
            className="h-11 w-11 shrink-0 rounded-full border bg-card shadow-none hover:translate-y-0 hover:bg-card"
            onClick={() => setWeek((prev) => shiftIsoWeek(prev, 1))}
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>

        {scheduleQuery.isFetching && !isInitialScheduleLoading ? (
          <p role="status" className="sr-only">Mise à jour du programme…</p>
        ) : null}

        <div className={cn("space-y-3", busyZoneClass(scheduleQuery.isPlaceholderData))} aria-busy={scheduleQuery.isPlaceholderData}>
        <div className="grid grid-cols-6 gap-1.5" data-tour="parent-schedule-days">
          {days.map((day, index) => {
            const isToday = day.date === todayInBusinessTimezone()
            const isSelected = selectedDayIndex === index
            return (
              <Button
                key={day.date}
                type="button"
                aria-label={`Afficher les cours du ${day.label} ${new Date(`${day.date}T00:00:00.000Z`).getUTCDate()}${hasEvaluation(day) ? ", évaluation prévue" : ""}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedDayIndex(index)}
                className={cn(
                  "flex h-auto min-h-14 w-full min-w-0 flex-col items-center justify-center gap-0 rounded-card border px-0 py-2 text-center shadow-none transition-colors hover:translate-y-0",
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground hover:bg-primary"
                    : isToday
                      ? "border-brand-soft bg-brand-soft text-brand-strong hover:bg-brand-soft"
                      : "bg-card text-foreground hover:bg-card"
                )}
              >
                <span className="text-xs font-semibold leading-tight">{day.label}</span>
                <span className="text-section font-extrabold leading-tight tabular-nums">{new Date(`${day.date}T00:00:00.000Z`).getUTCDate()}</span>
                {/* Pastille : ce jour a un devoir à préparer (dit aussi dans le libellé du bouton). */}
                <span aria-hidden="true" className={cn("mt-0.5 h-1.5 w-1.5 rounded-full", hasEvaluation(day) ? "bg-warning-strong" : "bg-transparent", isSelected && hasEvaluation(day) && "bg-primary-foreground")} />
              </Button>
            )
          })}
        </div>

        {isInitialScheduleLoading ? (
          <ParentCardsSkeleton label="Chargement des cours" count={3} cardClassName="h-20" />
        ) : scheduleQuery.isError && !scheduleQuery.data ? (
          <QueryErrorState
            className={PARENT_ERROR_CLASS}
            title="Emploi du temps indisponible"
            message="Les cours de cette semaine n'ont pas pu être chargés : réessayez."
            onRetry={() => void scheduleQuery.refetch()}
            isRetrying={scheduleQuery.isFetching}
          />
        ) : (days[selectedDayIndex]?.slots.length ?? 0) === 0 && (days[selectedDayIndex]?.evaluations.length ?? 0) === 0 ? (
          <ParentEmpty title="Pas de cours ce jour" message="Aucun cours au programme." />
        ) : (
          <div className="space-y-1.5" data-tour="parent-schedule-slots">
            {(days[selectedDayIndex]?.evaluations ?? []).map((evaluation) => (
              <div key={evaluation.id} className="rounded-card border border-warning-border bg-warning-tint p-4">
                <ParentPill tone="warning" icon={ClipboardList}>Évaluation</ParentPill>
                <p className="mt-2 break-words text-base font-extrabold leading-tight">{evaluation.subject}</p>
                <p className="break-words text-sm text-muted-foreground">{evaluation.label}</p>
              </div>
            ))}
            {(days[selectedDayIndex]?.slots ?? []).map((slot, index) => {
              const meta = parentSlotStatusMeta[slot.status]
              const [startTime, endTime] = slot.time.split("-").map((item) => item?.trim())
              return (
                <div key={`slot-${index}`} className={cn("rounded-card border p-4", meta.cardClassName)}>
                  <div className="flex items-start gap-3">
                    <div className="w-12 shrink-0 text-sm leading-snug tabular-nums">
                      <p className="font-bold">{startTime ?? slot.time}</p>
                      {endTime ? <p className="text-muted-foreground">{endTime}</p> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-base font-extrabold leading-tight">{slot.subjectDisplay || slot.subject}</p>
                      <p className="break-words text-sm text-muted-foreground">{slot.teacher} · <span className="whitespace-nowrap">{slot.room}</span></p>
                    </div>
                    <ParentSlotPill status={slot.status} withIcon />
                  </div>
                  {(slot.evaluations ?? []).map((evaluation) => (
                    <p key={evaluation.id} className="mt-2 flex items-start gap-2 rounded-field border border-warning-border bg-warning-tint px-3 py-2 text-sm font-semibold text-warning-strong">
                      <ClipboardList className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 break-words">Évaluation : {evaluation.label}</span>
                    </p>
                  ))}
                  {slot.status === "not_held" || slot.status === "not_recorded" ? (
                    <p className="mt-2 text-xs text-muted-foreground">{meta.description}</p>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
        </div>
      </section>
    </div>
  )
}
