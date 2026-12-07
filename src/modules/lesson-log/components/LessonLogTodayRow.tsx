import { Link } from "react-router-dom"
import { ChevronRight, NotebookText } from "lucide-react"

import { cn } from "@/lib/utils"
import { teacherLessonLogAlert } from "../lesson-log.logic"

/**
 * Espace professeur : une seule ligne compacte « Cahier de textes », entièrement cliquable. Elle annonce les séances
 * à rédiger et les corrections demandées par la direction ; « À jour » sinon (l'accueil la masque alors).
 */
export function LessonLogTodayRow({ toWrite, late, corrections = 0, className }: { toWrite: number; late: number; corrections?: number; className?: string }) {
  const alert = teacherLessonLogAlert({ toWrite, late, corrections })
  return (
    <Link
      to="/cahier-de-textes"
      data-tour="teacher-dashboard-lesson-log"
      className={cn(
        "flex min-h-16 items-center gap-3 rounded-card border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        alert ? "border-warning-border bg-warning-tint" : "border-transparent bg-card shadow-soft",
        className,
      )}
    >
      <span aria-hidden="true" className={cn("flex h-10 w-12 shrink-0 items-center justify-center rounded-field", alert ? "bg-warning-soft text-warning-strong" : "bg-brand-soft text-brand-strong")}>
        <NotebookText className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-section font-semibold">Cahier de textes</span>
      <span className={cn(
        "min-w-0 shrink rounded-full px-3 py-1 text-right text-sm font-semibold",
        alert?.tone === "danger" ? "bg-danger-soft text-danger-strong" : alert ? "bg-warning-soft text-warning-strong" : "bg-success-soft text-success-soft-foreground",
      )}>
        {alert ? alert.label : "À jour"}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}
