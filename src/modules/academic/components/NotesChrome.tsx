import { ChevronRight, Zap } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { ClassProgressRow } from "@/modules/dashboard/components/TeacherTodayParts"
import { EmptyState } from "@/shared/components/EmptyState"
import { periodStateLabel } from "../period-state"
import { businessToday } from "@/shared/lib/academic-calendar"
import { countOtherPendingClasses, describePriorityContext, pickPriorityAction } from "../teacher-class-progress.logic"
import type { TeacherClassProgressRow } from "../useTeacherClassProgress"

type PeriodOption = { id: string; label: string; notesEntryOpen: boolean; conductReviewOpen: boolean; isClosed: boolean; isCompleted: boolean; closedClassIds?: string[]; correctionClassIds?: string[] }

/** Choix de la période, partagé par Évaluations et Moyennes. */
export function PeriodPicker({ periods, periodId, classId, onChange }: { periods: PeriodOption[]; periodId: string; classId: string; onChange: (periodId: string) => void }) {
  const active = periods.find((period) => period.id === periodId)
  return (
    <Select value={periodId || "none"} onValueChange={(value) => onChange(value === "none" ? "" : value)}>
      <SelectTrigger className="min-h-10 w-full rounded-button border-input bg-card px-4 text-item font-semibold shadow-none sm:w-auto sm:min-w-[16rem]" aria-label="Période">
        <SelectValue placeholder="Choisir une période">
          {active ? `${active.label}${periodStateLabel(active, classId)}` : "Choisir une période"}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {periods.map((period) => (
          <SelectItem key={period.id} value={period.id} disabled={!period.notesEntryOpen && !period.conductReviewOpen && !period.isClosed}>
            {period.label}{periodStateLabel(period, classId)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Changer de classe d'un geste, sans repasser par une liste. */
export function ClassChips({ classes, classId, onChange }: { classes: Array<{ id: string; name: string }>; classId: string; onChange: (classId: string) => void }) {
  if (classes.length < 2) return null
  return (
    <div role="group" aria-label="Classes" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {classes.map((item) => {
        const active = item.id === classId
        return (
          <Button
            key={item.id}
            type="button"
            variant="outline"
            aria-pressed={active}
            className={cn(
              "min-h-11 shrink-0 rounded-full bg-card px-4 text-sm font-bold shadow-none hover:translate-y-0",
              active && "border-ink bg-ink text-ink-foreground hover:bg-ink hover:text-ink-foreground",
            )}
            onClick={() => onChange(item.id)}
          >
            {item.name}
          </Button>
        )
      })}
    </div>
  )
}

/** Accueil d'un onglet de Notes quand plusieurs classes existent : la priorité, puis chaque classe. */
export function ClassesHome({ rows, isLoading, onOpen }: {
  rows: TeacherClassProgressRow[]
  isLoading: boolean
  onOpen: (row: TeacherClassProgressRow, tab: "evaluations" | "moyennes") => void
}) {
  const priority = pickPriorityAction(rows)
  const context = priority
    ? describePriorityContext(priority.row, countOtherPendingClasses(rows, rows.indexOf(priority.row)), businessToday())
    : null
  return (
    <div className="space-y-4" data-tour="notes-context">
      {priority ? (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-14 w-full justify-start gap-3 whitespace-normal rounded-card border-amber-200 bg-amber-50 px-3 py-2 text-left font-normal text-amber-900 hover:bg-amber-100 hover:text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100"
          onClick={() => onOpen(priority.row, priority.tab)}
        >
          <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">À traiter en priorité</span>
            <span className="block text-xs">{priority.row.className}{priority.row.progress?.subjectNames.length ? ` · ${priority.row.progress.subjectNames.join(", ")}` : ""} : {priority.label}</span>
            {context && context.details.length > 0 ? <span className={cn("mt-0.5 block text-xs", context.urgent ? "font-semibold text-red-700 dark:text-red-300" : "text-amber-800 dark:text-amber-200")}>{context.details.join(" · ")}</span> : null}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Button>
      ) : null}
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-section font-bold mt-4">Mes classes</h2>
        <p className="text-xs text-muted-foreground">{rows.length} classe{rows.length > 1 ? "s" : ""}</p>
      </div>
      {isLoading && rows.every((row) => !row.progress) ? <div className="space-y-3"><Skeleton className="h-28 w-full rounded-card" /><Skeleton className="h-28 w-full rounded-card" /></div> : null}
      {rows.length === 0 && !isLoading ? <EmptyState title="Aucune classe attribuée" description="Demandez à la direction de vérifier vos affectations." classNameRendu="py-6" /> : null}
      <div className="space-y-3">
        {rows.map((row) => (
          <ClassProgressRow
            key={row.classId}
            row={row}
            onOpen={() => onOpen(row, row.progress?.state === "to-validate" ? "moyennes" : "evaluations")}
          />
        ))}
      </div>
    </div>
  )
}
