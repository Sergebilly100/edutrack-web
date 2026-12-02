import { Link } from "react-router-dom"
import { ChevronRight, NotebookText } from "lucide-react"

import { cn } from "@/lib/utils"

/** Accueil professeur : une seule ligne compacte « Cahier de textes · n à rédiger », entièrement cliquable. */
export function LessonLogTodayRow({ toWrite, late, className }: { toWrite: number; late: number; className?: string }) {
  const pending = toWrite > 0
  return (
    <Link
      to="/cahier-de-textes"
      data-tour="teacher-dashboard-lesson-log"
      className={cn(
        "flex min-h-16 items-center gap-3 rounded-card border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        pending ? "border-warning-border bg-warning-tint" : "border-transparent bg-card shadow-soft",
        className,
      )}
    >
      <span aria-hidden="true" className={cn("flex h-10 w-12 shrink-0 items-center justify-center rounded-field", pending ? "bg-warning-soft text-warning-strong" : "bg-brand-soft text-brand-strong")}>
        <NotebookText className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-section font-semibold">Cahier de textes</span>
      <span className={cn(
        "shrink-0 rounded-full px-3 py-1 text-sm font-semibold",
        late > 0 ? "bg-danger-soft text-danger-strong" : pending ? "bg-warning-soft text-warning-strong" : "bg-success-soft text-success-soft-foreground",
      )}>
        {pending ? `${toWrite} à rédiger` : "À jour"}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  )
}
