import { useQuery } from "@tanstack/react-query"
import { ChevronRight, ClipboardList } from "lucide-react"
import { Link } from "react-router-dom"

import { addDays, formatLongDate, relativeDueLabel } from "@/modules/lesson-log/lesson-log.logic"
import { getParentUpcomingEvaluations } from "@/modules/parent-portal/parent.api"
import { PARENT_ERROR_CLASS, ParentCard, ParentCardsSkeleton, ParentPill } from "@/modules/parent-portal/ParentUi"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { todayInBusinessTimezone } from "@/shared/lib/business-date"

export function useUpcomingEvaluations(studentId: string) {
  return useQuery({
    queryKey: ["parent", "upcoming-evaluations", studentId],
    queryFn: () => getParentUpcomingEvaluations(studentId),
    enabled: studentId.length > 0,
  })
}

/** Celles qui tombent dans les 7 prochains jours : ce que l'accueil met en avant. */
export const evaluationsThisWeek = <T extends { date: string }>(items: readonly T[], today = todayInBusinessTimezone()): T[] =>
  items.filter((item) => item.date >= today && item.date <= addDays(today, 7))

/** Alerte de l'accueil parent : une évaluation approche, le détail est dans le cahier de textes. */
export function ParentEvaluationNotice({ studentId }: { studentId: string }) {
  const evaluations = evaluationsThisWeek(useUpcomingEvaluations(studentId).data ?? [])
  const [next] = evaluations
  if (!next) return null
  return (
    <Link
      to={`/parent/cahier-de-textes?student=${encodeURIComponent(studentId)}`}
      className="flex items-center gap-3 rounded-card border border-warning-border bg-warning-tint p-3 text-warning-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-field bg-warning-soft" aria-hidden="true">
        <ClipboardList className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold">
          {evaluations.length > 1 ? `${evaluations.length} évaluations à préparer` : "Évaluation à préparer"}
        </span>
        <span className="block break-words text-sm">
          {next.subject} · {relativeDueLabel(next.date)}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
    </Link>
  )
}

/** Devoirs programmés de l'enfant, pour réviser à temps. Rien n'est affiché quand il n'y en a aucun. */
export function ParentUpcomingEvaluations({ studentId }: { studentId: string }) {
  const query = useUpcomingEvaluations(studentId)

  if (query.isPending) return <ParentCardsSkeleton label="Chargement des évaluations prévues" count={1} cardClassName="h-20" />
  if (query.isError && !query.data) {
    return <QueryErrorState className={PARENT_ERROR_CLASS} title="Évaluations prévues indisponibles" message="Vérifiez votre connexion puis réessayez." onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
  }
  const evaluations = query.data ?? []
  if (evaluations.length === 0) return null

  return (
    <section className="space-y-3" aria-labelledby="parent-upcoming-evaluations">
      <h2 id="parent-upcoming-evaluations" className="text-section font-semibold">Évaluations à préparer</h2>
      <ul className="space-y-3">
        {evaluations.map((evaluation) => (
          <li key={evaluation.id}>
            <ParentCard className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ParentPill tone="warning" icon={ClipboardList}>Évaluation</ParentPill>
                <span className="text-sm font-semibold text-warning-strong">{relativeDueLabel(evaluation.date)}</span>
              </div>
              <p className="break-words text-lg font-semibold">{evaluation.subject}</p>
              <p className="break-words">{evaluation.label}</p>
              <p className="text-sm text-muted-foreground">
                {formatLongDate(evaluation.date)}{evaluation.startTime ? ` · ${evaluation.startTime} - ${evaluation.endTime}` : ""}
              </p>
            </ParentCard>
          </li>
        ))}
      </ul>
    </section>
  )
}
