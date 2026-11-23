import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { formatPersonName } from "@/shared/utils/person-name"
import { ParentCard } from "./ParentUi"
import type { ParentStudent } from "./parent.api"

type ParentStudentSelectorProps = {
  students: ParentStudent[]
  selectedStudentId: string
  onSelect: (studentId: string) => void
  className?: string
}

const initials = (student: ParentStudent) => [student.last_name[0], student.first_name[0]].filter(Boolean).join("").toUpperCase()

/**
 * Carte « Votre enfant » unique du portail parent, identique sur toutes les pages.
 * Plusieurs enfants : une carte par enfant dans la même carte (défilement horizontal sur petit écran).
 * Un seul enfant : une carte d'identité, pour toujours savoir de qui l'on consulte les informations.
 */
export function ParentStudentSelector({ students, selectedStudentId, onSelect, className }: ParentStudentSelectorProps) {
  const selectedStudent = students.find((student) => student.id === selectedStudentId) ?? null

  return (
    <section data-tour="parent-student-selector" className={className}>
      {students.length > 1 ? (
        <ParentCard className="p-2">
          <p className="mb-2 px-2 pt-1 text-sm font-bold">Enfant sélectionné</p>
          {/* justify-start (et non center) : avec overflow-x, center rend le 1er/dernier enfant
              inaccessibles au scroll. snap-x + scroll-px ajoutent l'affordance tactile. */}
          <div
            className="flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-px-2 [-webkit-overflow-scrolling:touch] sm:flex-wrap"
            role="radiogroup"
            aria-label="Sélectionner un enfant"
          >
            {students.map((student) => {
              const active = selectedStudentId === student.id
              return (
                <Button
                  key={student.id}
                  type="button"
                  variant="ghost"
                  role="radio"
                  aria-checked={active}
                  className={cn(
                    "h-auto min-h-10 min-w-[10rem] max-w-full flex-shrink-0 snap-start justify-start gap-2.5 rounded-field border px-3 py-2.5 text-left shadow-none hover:translate-y-0",
                    active ? "border-primary bg-primary text-primary-foreground hover:bg-primary" : "border-transparent bg-info-tint hover:bg-info-tint"
                  )}
                  onClick={() => onSelect(student.id)}
                >
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold", active ? "bg-primary-foreground/15" : "bg-card text-primary dark:text-brand-strong")}>
                    {initials(student)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold leading-tight">{formatPersonName({ lastName: student.last_name, firstName: student.first_name })}</span>
                    <span className={cn("block truncate text-xs", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{student.class_name}</span>
                  </span>
                </Button>
              )
            })}
          </div>
        </ParentCard>
      ) : selectedStudent ? (
        <ParentCard className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-info-tint text-base font-extrabold text-primary dark:text-brand-strong" aria-hidden="true">
            {initials(selectedStudent)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground">Votre enfant</p>
            <p className="truncate text-section font-extrabold leading-tight">{formatPersonName({ lastName: selectedStudent.last_name, firstName: selectedStudent.first_name })}</p>
            <p className="truncate text-sm text-muted-foreground">{selectedStudent.class_name}</p>
          </div>
        </ParentCard>
      ) : null}
    </section>
  )
}
