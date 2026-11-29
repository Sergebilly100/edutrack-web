import { useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/shared/components/EmptyState"
import { SearchIcon } from "@/shared/components/icons"
import { withMatricule } from "@/shared/utils/person-name"

import type { ScheduleRow } from "../schedule.api"
import { getSubjectColor, type SubjectColorMap } from "../schedule.colors"

const ALL_LEVELS = "all"
const NO_LEVEL = "none"

export type SlotClusterSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Ex. « Lundi · 07:30 – 08:30 ». */
  title: string
  slots: ScheduleRow[]
  subjectColors: SubjectColorMap
  onSlotClick: (slot: ScheduleRow) => void
}

const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()

const levelKey = (slot: ScheduleRow) => slot.class.levelId ?? NO_LEVEL

const matchesQuery = (slot: ScheduleRow, query: string) => {
  if (!query) return true
  const haystack = normalize(
    [slot.class.name, slot.teacher.name, slot.teacher.matricule ?? "", slot.subject, slot.subjectDisplay].join(" ")
  )
  return haystack.includes(query)
}

/**
 * Panneau superposé à droite : liste tous les cours d'un regroupement, sans toucher à la
 * mise en page du calendrier derrière lui.
 */
export default function SlotClusterSheet({
  open,
  onOpenChange,
  title,
  slots,
  subjectColors,
  onSlotClick,
}: SlotClusterSheetProps) {
  const [query, setQuery] = useState("")
  const [level, setLevel] = useState(ALL_LEVELS)

  const levels = useMemo(() => {
    const byKey = new Map<string, string>()
    for (const slot of slots) {
      const key = levelKey(slot)
      if (!byKey.has(key)) byKey.set(key, slot.class.levelName ?? "Sans niveau")
    }
    return [...byKey.entries()].map(([key, name]) => ({ key, name }))
  }, [slots])

  const visible = useMemo(() => {
    const normalizedQuery = normalize(query.trim())
    return slots
      .filter((slot) => level === ALL_LEVELS || levelKey(slot) === level)
      .filter((slot) => matchesQuery(slot, normalizedQuery))
      .sort((a, b) => a.class.name.localeCompare(b.class.name, "fr", { numeric: true }))
  }, [level, query, slots])

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setQuery("")
      setLevel(ALL_LEVELS)
    }
    onOpenChange(next)
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-3 p-4 sm:max-w-md sm:p-6">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{slots.length} cours en parallèle</SheetDescription>
        </SheetHeader>

        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Classe, professeur ou matière"
            aria-label="Rechercher dans ces cours"
            className="min-h-[48px] pl-9"
          />
        </div>

        {levels.length > 1 ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer par niveau">
            {[{ key: ALL_LEVELS, name: "Tous" }, ...levels].map((item) => (
              <Button
                key={item.key}
                type="button"
                size="sm"
                variant={level === item.key ? "default" : "outline"}
                aria-pressed={level === item.key}
                onClick={() => setLevel(item.key)}
                className="min-h-[48px] sm:min-h-9"
              >
                {item.name}
              </Button>
            ))}
          </div>
        ) : null}

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">
          {visible.length === 0 ? (
            <EmptyState
              icon={SearchIcon}
              title="Aucun cours trouvé"
              message="Essayez un autre nom de classe, de professeur ou de matière."
            />
          ) : (
            <ul className="space-y-2">
              {visible.map((slot) => (
                <li key={slot.id}>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onSlotClick(slot)}
                    className="h-auto min-h-[48px] w-full justify-start gap-3 whitespace-normal p-3 text-left"
                  >
                    <span
                      className={cn("h-3 w-3 shrink-0 rounded-full", getSubjectColor(subjectColors, slot).dot)}
                      aria-hidden="true"
                    />
                    <span className="flex min-w-0 flex-col items-start">
                      <span className="text-sm font-semibold leading-tight">
                        {slot.class.name} · {slot.subjectDisplay || slot.subject}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {withMatricule(slot.teacher.name, slot.teacher.matricule)}
                        {" · "}
                        {slot.timeSlot.startTime}–{slot.timeSlot.endTime}
                      </span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
