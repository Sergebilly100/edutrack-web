import { useMemo } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { ScheduleRow } from "@/modules/schedule/schedule.api"

import { getSubjectColor, type SubjectColorMap } from "../schedule.colors"
import { computeSlotBox, formatMinutes, splitDayByDensity, type SlotCluster } from "../schedule.layout"
import SlotCard from "./SlotCard"
import SlotClusterCard from "./SlotClusterCard"

type DayColumnProps = {
  day: { value: number; label: string; date: Date }
  isToday: boolean
  slots: ScheduleRow[]
  gridStartHour: number
  gridEndHour: number
  hourHeight: number
  onSlotClick: (slot: ScheduleRow) => void
  onSlotAdd: (day: number, hour: number) => void
  isBlockedTeacher: (teacherId: string) => boolean
  subjectColors: SubjectColorMap
  onClusterOpen: (cluster: SlotCluster) => void
}

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(":")
  return (Number(hours) || 0) * 60 + (Number(minutes) || 0)
}

const formatDate = (date: Date) =>
  new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
  }).format(date)

export default function DayColumn({
  day,
  isToday,
  slots,
  gridStartHour,
  gridEndHour,
  hourHeight,
  onSlotClick,
  onSlotAdd,
  isBlockedTeacher,
  subjectColors,
  onClusterOpen,
}: DayColumnProps) {
  const hours = Array.from(
    { length: gridEndHour - gridStartHour },
    (_, index) => gridStartHour + index
  )
  const gridHeight = (gridEndHour - gridStartHour) * hourHeight
  const gridStartMinutes = gridStartHour * 60

  // Au-delà de CLUSTER_THRESHOLD cours simultanés, une carte unique remplace les sous-colonnes.
  const { layouts, singles, clusters } = useMemo(() => splitDayByDensity(slots), [slots])
  const slotsById = useMemo(() => new Map(slots.map((slot) => [slot.id, slot])), [slots])

  return (
    <div className="min-w-[170px] flex-1">
      <div
        className={cn(
          "sticky top-0 z-20 border-b bg-background/95 px-2 py-2 text-center backdrop-blur",
          isToday ? "border-primary bg-primary/5" : ""
        )}
      >
        <p className="text-xs font-semibold">{day.label}</p>
        <p className="text-[11px] text-muted-foreground">
          {formatDate(day.date)}
          {isToday ? " • Aujourd'hui" : ""}
        </p>
      </div>

      <div className="relative border-l bg-background" style={{ height: gridHeight }}>
        {hours.map((hour) => (
          <Button
            key={hour}
            type="button"
            variant="ghost"
            className="block h-16 w-full rounded-none border-b p-0 transition-colors duration-150 ease-out-quint hover:bg-muted/40 hover:translate-y-0 active:translate-y-0 active:scale-100 focus-visible:ring-inset focus-visible:ring-offset-0"
            onClick={() => onSlotAdd(day.value, hour)}
            aria-label={`Ajouter un créneau le ${day.label} à ${String(hour).padStart(2, "0")}h`}
          />
        ))}

        {clusters.map((cluster) => {
          const top = ((cluster.startMinutes - gridStartMinutes) / 60) * hourHeight
          const height = ((cluster.endMinutes - cluster.startMinutes) / 60) * hourHeight
          const members = cluster.slotIds.flatMap((id) => slotsById.get(id) ?? [])
          const colors = [...new Set(members.map((slot) => getSubjectColor(subjectColors, slot)))]

          return (
            <SlotClusterCard
              key={cluster.id}
              count={members.length}
              timeLabel={`${formatMinutes(cluster.startMinutes)} – ${formatMinutes(cluster.endMinutes)}`}
              subjectColors={colors}
              height={height}
              onClick={() => onClusterOpen(cluster)}
              // Position et hauteur calculées depuis l'horaire réel : le seul usage de style inline autorisé.
              style={{ top, height, left: 2, right: 2 }}
            />
          )
        })}

        {singles.map((slot) => {
          const box = computeSlotBox(slot, layouts.get(slot.id), gridStartMinutes, hourHeight)

          return (
            <SlotCard
              key={slot.id}
              slot={slot}
              height={box.height}
              columnCount={layouts.get(slot.id)?.columnCount ?? 1}
              onClick={() => onSlotClick(slot)}
              isBlockedTeacher={isBlockedTeacher(slot.teacher.id)}
              className={cn("z-10", getSubjectColor(subjectColors, slot).card)}
              style={box}
            />
          )
        })}
      </div>
    </div>
  )
}
