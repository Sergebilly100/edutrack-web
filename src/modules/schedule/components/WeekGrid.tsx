import { useMemo } from "react"

import { cn } from "@/lib/utils"
import type { ScheduleRow } from "@/modules/schedule/schedule.api"

import { buildSubjectColorMap, type SubjectColorMap } from "../schedule.colors"
import { HOUR_HEIGHT, toGridHourRange, type SlotCluster } from "../schedule.layout"
import DayColumn from "./DayColumn"

export interface WeekGridProps {
  slots: ScheduleRow[]
  weekStart: Date
  hasPeriod: boolean
  isLoading?: boolean
  onSlotClick: (slot: ScheduleRow) => void
  onSlotAdd: (day: number, hour: number) => void
  onWeekChange?: (nextWeekStart: Date) => void
  onToday?: () => void
  isBlockedTeacher?: (teacherId: string) => boolean
  /** Couleur par matière, partagée avec la vue liste. Calculée localement si absente. */
  subjectColors?: SubjectColorMap
  onClusterOpen?: (cluster: SlotCluster) => void
}

const DAYS = [
  { value: 1, label: "Lun" },
  { value: 2, label: "Mar" },
  { value: 3, label: "Mer" },
  { value: 4, label: "Jeu" },
  { value: 5, label: "Ven" },
  { value: 6, label: "Sam" },
] as const

const addDays = (date: Date, amount: number) => {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + amount)
  return copy
}

export default function WeekGrid({
  slots,
  weekStart,
  hasPeriod,
  isLoading = false,
  onSlotClick,
  onSlotAdd,
  onWeekChange: _onWeekChange,
  onToday: _onToday,
  isBlockedTeacher,
  subjectColors,
  onClusterOpen,
}: WeekGridProps) {
  const fallbackColors = useMemo(
    () => (subjectColors ? null : buildSubjectColorMap(slots.map((slot) => slot.subject))),
    [slots, subjectColors]
  )
  const colors: SubjectColorMap = subjectColors ?? fallbackColors ?? new Map()
  const { startHour: gridStartHour, endHour: gridEndHour } = toGridHourRange(slots)
  const hours = Array.from(
    { length: gridEndHour - gridStartHour + 1 },
    (_, index) => gridStartHour + index
  )
  const days = DAYS.map((day, index) => ({
    ...day,
    date: addDays(weekStart, index),
  }))
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`

  const slotsByDay = new Map<number, ScheduleRow[]>()
  for (const slot of slots) {
    const list = slotsByDay.get(slot.dayOfWeek) ?? []
    list.push(slot)
    slotsByDay.set(slot.dayOfWeek, list)
  }

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3">
      {/* État de chargement - skeleton overlay léger */}
      {isLoading ? (
        <div className="flex h-24 items-center justify-center rounded-md border bg-muted/30">
          <p className="text-sm text-muted-foreground">Chargement de la semaine...</p>
        </div>
      ) : !hasPeriod ? (
        /* FIX BUG 1 : Pas de période active → grille vide explicite */
        <div className="flex h-40 items-center justify-center rounded-md border border-dashed bg-muted/20">
          <div className="space-y-1 text-center">
            <p className="text-sm font-medium">Aucune période active cette semaine</p>
            <p className="text-xs text-muted-foreground">
              Sélectionnez une autre semaine ou créez une période avant d'ajouter des créneaux.
            </p>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="flex min-w-[1100px]">
            <div className="w-12 flex-shrink-0 border-r">
              <div
                className="sticky top-0 z-20 h-[53px] border-b bg-background/95 backdrop-blur"
                aria-hidden="true"
              />
              <div aria-hidden="true">
                {hours.map((hour, index) => (
                  <div
                    key={hour}
                    className={cn(
                      "flex h-16 items-start justify-end pr-1 text-[11px] text-muted-foreground",
                      index < hours.length - 1 ? "border-b" : ""
                    )}
                  >
                    {String(hour).padStart(2, "0")}h
                  </div>
                ))}
              </div>
            </div>

            <div className="flex min-w-0 flex-1">
              {days.map((day) => (
                <DayColumn
                  key={day.value}
                  day={day}
                  isToday={`${day.date.getFullYear()}-${day.date.getMonth()}-${day.date.getDate()}` === todayKey}
                  slots={(slotsByDay.get(day.value) ?? []).sort(
                    (a, b) => a.timeSlot.sortOrder - b.timeSlot.sortOrder
                  )}
                  gridStartHour={gridStartHour}
                  gridEndHour={gridEndHour}
                  hourHeight={HOUR_HEIGHT}
                  onSlotClick={onSlotClick}
                  onSlotAdd={onSlotAdd}
                  isBlockedTeacher={(teacherId) =>
                    isBlockedTeacher ? isBlockedTeacher(teacherId) : false
                  }
                  subjectColors={colors}
                  onClusterOpen={(cluster) => onClusterOpen?.(cluster)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
