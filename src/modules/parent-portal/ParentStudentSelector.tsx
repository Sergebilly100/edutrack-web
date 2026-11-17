import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { formatPersonName } from "@/shared/utils/person-name"
import type { ParentStudent } from "./parent.api"

type ParentStudentSelectorProps = {
  students: ParentStudent[]
  selectedStudentId: string
  onSelect: (studentId: string) => void
  className?: string
}

const initials = (student: ParentStudent) => [student.last_name[0], student.first_name[0]].filter(Boolean).join(" ")

/**
 * Sélecteur d'enfant unique du portail parent, identique sur toutes les pages.
 * Plusieurs enfants : une carte par enfant (défilement horizontal sur petit écran).
 * Un seul enfant : une carte d'identité, pour toujours savoir de qui l'on consulte les informations.
 */
export function ParentStudentSelector({ students, selectedStudentId, onSelect, className }: ParentStudentSelectorProps) {
  const selectedStudent = students.find((student) => student.id === selectedStudentId) ?? null

  return (
    <section data-tour="parent-student-selector" className={className}>
      {students.length > 1 ? (
        <div className="rounded-xl border bg-card p-2 shadow-card">
          <p className="mb-2 text-sm font-semibold">Enfant sélectionné</p>
          {/* justify-start (et non center) : avec overflow-x, center rend le 1er/dernier enfant
              inaccessibles au scroll. snap-x + scroll-px ajoutent l'affordance tactile. */}
          <div
            className="flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-px-2 [-webkit-overflow-scrolling:touch] sm:flex-wrap sm:justify-center"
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
                    "h-auto min-h-12 min-w-[10rem] flex-shrink-0 snap-start justify-start gap-2.5 rounded-lg border px-3 py-2.5 text-left",
                    active ? "border-primary bg-primary text-primary-foreground shadow-sm hover:bg-primary" : "border-transparent bg-muted/50"
                  )}
                  onClick={() => onSelect(student.id)}
                >
                  <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold", active ? "bg-primary-foreground/15" : "bg-primary/10 text-primary")}>
                    {initials(student)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold leading-tight">{formatPersonName({ lastName: student.last_name, firstName: student.first_name })}</span>
                    <span className={cn("block text-xs", active ? "text-primary-foreground/80" : "text-muted-foreground")}>{student.class_name}</span>
                  </span>
                </Button>
              )
            })}
          </div>
        </div>
      ) : selectedStudent ? (
        <div className="flex items-center gap-3 rounded-xl border bg-card p-2 shadow-card">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
            {initials(selectedStudent)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-muted-foreground">Votre enfant</p>
            <p className="truncate text-base font-semibold">{formatPersonName({ lastName: selectedStudent.last_name, firstName: selectedStudent.first_name })}</p>
            <p className="text-xs text-muted-foreground">{selectedStudent.class_name}</p>
          </div>
        </div>
      ) : null}
    </section>
  )
}
