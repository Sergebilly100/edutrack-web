import { useMemo } from "react"

import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/shared/components/EmptyState"
import { ScheduleIcon } from "@/shared/components/icons"

import type { ScheduleRow } from "../schedule.api"
import { getSubjectColor, type SubjectColorMap } from "../schedule.colors"
import { DAYS } from "../schedule.helpers"
import { computeSlotBox, computeSlotLayouts, HOUR_HEIGHT, toGridHourRange } from "../schedule.layout"
import SlotCard from "./SlotCard"

export type ResourceAxis = "class" | "teacher" | "room"

const AXES: ReadonlyArray<{ value: ResourceAxis; label: string; singular: string; plural: string }> = [
  { value: "class", label: "Classes", singular: "classe", plural: "classes" },
  { value: "teacher", label: "Professeurs", singular: "professeur", plural: "professeurs" },
  { value: "room", label: "Salles", singular: "salle", plural: "salles" },
]

type Column = { id: string; label: string; slots: ScheduleRow[] }

const resourceOf = (slot: ScheduleRow, axis: ResourceAxis): { id: string; label: string } => {
  if (axis === "teacher") return { id: slot.teacher.id, label: slot.teacher.name }
  if (axis === "room") return { id: slot.room.id, label: slot.room.name }
  return { id: slot.class.id, label: slot.class.name }
}

/** Une colonne par classe, professeur ou salle ayant au moins un cours ce jour-là. */
export const buildResourceColumns = (daySlots: ScheduleRow[], axis: ResourceAxis): Column[] => {
  const columns = new Map<string, Column>()
  for (const slot of daySlots) {
    const { id, label } = resourceOf(slot, axis)
    const column = columns.get(id) ?? { id, label, slots: [] }
    column.slots.push(slot)
    columns.set(id, column)
  }
  return [...columns.values()].sort((a, b) => a.label.localeCompare(b.label, "fr", { numeric: true }))
}

export type DayResourceViewProps = {
  /** Cours de la semaine (déjà filtrés par niveau, classe et professeur). */
  slots: ScheduleRow[]
  day: string
  onDayChange: (day: string) => void
  axis: ResourceAxis
  onAxisChange: (axis: ResourceAxis) => void
  todayDayValue: number | null
  subjectColors: SubjectColorMap
  isBlockedTeacher: (teacherId: string) => boolean
  onSlotClick: (slot: ScheduleRow) => void
}

/**
 * Vue Jour : l'heure en ligne, une colonne par classe (ou professeur, ou salle).
 * Les cours simultanés de classes différentes se lisent côte à côte, sans compression.
 */
export default function DayResourceView({
  slots,
  day,
  onDayChange,
  axis,
  onAxisChange,
  todayDayValue,
  subjectColors,
  isBlockedTeacher,
  onSlotClick,
}: DayResourceViewProps) {
  const daySlots = useMemo(() => slots.filter((slot) => String(slot.dayOfWeek) === day), [day, slots])
  const columns = useMemo(() => buildResourceColumns(daySlots, axis), [axis, daySlots])
  // La plage horaire suit toute la semaine : elle ne saute pas d'un jour à l'autre.
  const { startHour, endHour } = useMemo(() => toGridHourRange(slots), [slots])
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index)
  const gridHeight = hours.length * HOUR_HEIGHT
  const axisInfo = AXES.find((item) => item.value === axis) ?? AXES[0]!

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3" data-tour="schedule-grid">
      <Tabs value={day} onValueChange={onDayChange}>
        <TabsList className="grid w-full grid-cols-6">
          {DAYS.map((item) => (
            <TabsTrigger key={item.value} value={String(item.value)} className="min-h-[48px]">
              {item.label}
              {todayDayValue === item.value ? " •" : ""}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center rounded-md border bg-muted/40 p-0.5" role="group" aria-label="Colonnes de la vue Jour">
          {AXES.map((item) => (
            <Button
              key={item.value}
              type="button"
              size="sm"
              variant={axis === item.value ? "secondary" : "ghost"}
              aria-pressed={axis === item.value}
              onClick={() => onAxisChange(item.value)}
              className="min-h-[48px] px-3 text-xs sm:min-h-9"
            >
              {item.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {daySlots.length} cours · {columns.length} {columns.length > 1 ? axisInfo.plural : axisInfo.singular}
        </p>
      </div>

      {columns.length === 0 ? (
        <EmptyState
          icon={ScheduleIcon}
          title="Aucun cours ce jour"
          message="Ce jour n'a pas de cours pour les filtres choisis."
        />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <div className="flex w-max min-w-full">
            <div className="sticky left-0 z-20 w-12 flex-none border-r bg-card">
              <div className="h-10 border-b" aria-hidden="true" />
              <div aria-hidden="true">
                {hours.map((hour) => (
                  <div key={hour} className="flex h-16 items-start justify-end border-b pr-1 text-[11px] text-muted-foreground">
                    {String(hour).padStart(2, "0")}h
                  </div>
                ))}
              </div>
            </div>

            {columns.map((column) => {
              const layouts = computeSlotLayouts(column.slots)
              return (
                <div key={column.id} className="w-36 flex-none border-r last:border-r-0">
                  <div className="flex h-10 items-center justify-center border-b px-1 text-center text-xs font-semibold" title={column.label}>
                    <span className="truncate">{column.label}</span>
                  </div>
                  <div className="relative" style={{ height: gridHeight }}>
                    {hours.map((hour) => (
                      <div key={hour} className="h-16 border-b" aria-hidden="true" />
                    ))}
                    {column.slots.map((slot) => {
                      const box = computeSlotBox(slot, layouts.get(slot.id), startHour * 60, HOUR_HEIGHT)
                      return (
                        <SlotCard
                          key={slot.id}
                          slot={slot}
                          height={box.height}
                          columnCount={layouts.get(slot.id)?.columnCount ?? 1}
                          onClick={() => onSlotClick(slot)}
                          isBlockedTeacher={isBlockedTeacher(slot.teacher.id)}
                          hideClass={axis === "class"}
                          teacherMinHeight={axis === "class" ? 56 : undefined}
                          className={cn("z-10", getSubjectColor(subjectColors, slot).card)}
                          style={box}
                        />
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
