import { formatPersonName } from "@/shared/utils/person-name"
import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"

import { EmptyState, OfflineIndicator, QueryErrorState } from "@/shared/components"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { getParentSchedule, listParentStudents, type ParentSlotStatus } from "@/modules/parent-portal/parent.api"
import { parentSlotStatusMeta } from "@/modules/parent-portal/parent-slot-status"
import { ParentStudentSelector } from "@/modules/parent-portal/ParentStudentSelector"
import { currentIsoWeek, shiftIsoWeek, weekDaysFr } from "@/modules/parent-portal/parent.utils"
import { todayInBusinessTimezone } from "@/shared/lib/business-date"
import { InstallPwaCard } from "@/shared/pwa/InstallPwaCard"

const SELECTED_STUDENT_STORAGE_KEY = "parent_selected_student_id"

type DayViewItem = {
  date: string
  label: string
  slots: Array<{
    time: string
    subject: string
    subjectDisplay?: string
    teacher: string
    room: string
    status: ParentSlotStatus
  }>
}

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
    return <Skeleton className="h-24 w-full rounded-lg" />
  }

  // Audit F-T11-01 : une erreur de chargement ne doit pas s'afficher comme un emploi du temps vide.
  if (studentsQuery.isError && !studentsQuery.data) {
    return (
      <QueryErrorState
        title="Emploi du temps indisponible"
        message="Impossible de charger la liste de vos enfants. Vérifiez votre connexion puis réessayez."
        onRetry={() => void studentsQuery.refetch()}
        isRetrying={studentsQuery.isFetching}
      />
    )
  }

  return (
    <div className="space-y-4 text-base">
      <OfflineIndicator />
      <InstallPwaCard
        audience="parent"
        headline="Installez IvoirEdu pour suivre votre enfant"
      />
      <section className="space-y-3">
        <h1 className="text-xl font-semibold">Emploi du temps</h1>
      </section>

      <ParentStudentSelector
        students={studentsQuery.data ?? []}
        selectedStudentId={selectedStudentId}
        onSelect={handleSelectStudent}
      />

      <section className="space-y-3" data-tour="parent-schedule-week">
        <div className="flex items-center justify-between">
          {/* <h2 className="text-lg font-semibold">Programme</h2> */}
          <div className="flex items-center gap-1 my-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Afficher la semaine précédente"
              className="h-10 w-10 bg-muted  border"
              onClick={() => setWeek((prev) => shiftIsoWeek(prev, -1))}
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <span className="min-w-[140px] text-center text-sm text-muted-foreground">{weekRangeLabel}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Afficher la semaine suivante"
              className="h-10 w-10  bg-muted  border"
              onClick={() => setWeek((prev) => shiftIsoWeek(prev, 1))}
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {scheduleQuery.isFetching && !isInitialScheduleLoading ? (
          <p className="text-xs text-muted-foreground">Mise à jour du programme…</p>
        ) : null}

        <div className="grid grid-cols-6 gap-1" data-tour="parent-schedule-days">
          {days.map((day, index) => {
            const isToday = day.date === todayInBusinessTimezone()
            const isSelected = selectedDayIndex === index
            return (
              <Button
                key={day.date}
                type="button"
                aria-label={`Afficher les cours du ${day.label} ${new Date(`${day.date}T00:00:00.000Z`).getUTCDate()}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedDayIndex(index)}
                className={cn(
                  "flex h-10 w-full flex-col items-center justify-center rounded-xl px-1 py-1 text-center transition-colors",
                  isSelected
                    ? "bg-primary text-primary-foreground"
                    : isToday
                      ? "bg-primary/10 text-primary"
                      : "bg-muted text-muted-foreground"
                )}
              >
                <span className="text-[12px] font-medium leading-[0.25]">{day.label}</span>
                <span className="text-sm font-semibold leading-none">{new Date(`${day.date}T00:00:00.000Z`).getUTCDate()}</span>
              </Button>
            )
          })}
        </div>

        {isInitialScheduleLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-20 w-full rounded-xl" />
          </div>
        ) : scheduleQuery.isError && !scheduleQuery.data ? (
          <QueryErrorState
            title="Emploi du temps indisponible"
            message="Les cours de cette semaine n'ont pas pu être chargés : réessayez."
            onRetry={() => void scheduleQuery.refetch()}
            isRetrying={scheduleQuery.isFetching}
          />
        ) : (days[selectedDayIndex]?.slots.length ?? 0) === 0 ? (
          <EmptyState title="Pas de cours ce jour" message="Aucun cours au programme." />
        ) : (
          <div className="space-y-2" data-tour="parent-schedule-slots">
            {(days[selectedDayIndex]?.slots ?? []).map((slot, index) => {
              const meta = parentSlotStatusMeta[slot.status]
              const Icon = meta.icon
              return (
                <div key={`slot-${index}`} className={cn("rounded-xl border p-3", meta.cardClassName)}>
                  <div className="flex items-start gap-3">
                    <div className="w-14 flex-shrink-0 text-center">
                      <p className="text-xs font-semibold leading-tight text-muted-foreground">{slot.time}</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{slot.subjectDisplay || slot.subject}</p>
                      <p className="truncate text-xs text-muted-foreground">{slot.teacher} · {slot.room}</p>
                    </div>
                    <span className={cn("inline-flex flex-shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium", meta.pillClassName)}>
                      <Icon className="h-3 w-3" aria-hidden="true" /> {meta.label}
                    </span>
                  </div>
                  {slot.status === "not_held" || slot.status === "not_recorded" ? (
                    <p className="mt-2 text-xs text-muted-foreground">{meta.description}</p>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
