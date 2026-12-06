import { useQuery } from "@tanstack/react-query"

import { Skeleton } from "@/components/ui/skeleton"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { formatFcfa } from "@/shared/utils/formatting"
import { getOverridesSummary } from "../finance.api"
import { StatCard } from "./StatCard"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const plural = (count: number, singular: string, pluralForm = `${singular}s`) => `${count} ${count > 1 ? pluralForm : singular}`

/** Synthèse des remises et ajustements actifs de l'année scolaire (indépendante des filtres du registre). */
export function OverridesSummary({ schoolYearId }: { schoolYearId: string }) {
  const studentLabels = useStudentLabels()
  const query = useQuery({
    queryKey: ["finance", "agreements", "overrides-summary", schoolYearId],
    queryFn: () => getOverridesSummary(schoolYearId),
    enabled: Boolean(schoolYearId),
  })

  if (query.isLoading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Chargement de la synthèse des remises">
        {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-28 rounded-lg" />)}
      </div>
    )
  }
  if (query.isError || !query.data) {
    return <QueryErrorState message="Impossible de charger la synthèse des remises." onRetry={() => void query.refetch()} />
  }

  const summary = query.data
  const hasLate = summary.lateCount > 0

  return (
    <section aria-label="Synthèse des remises et ajustements actifs" className="space-y-2">
      <p className="text-sm text-muted-foreground">Synthèse des accords actifs de l’année scolaire</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Remises accordées">
          <p className="text-2xl font-semibold tabular-nums">{formatFcfa(summary.totalDiscounts)}</p>
          <p className="text-xs text-muted-foreground">{plural(summary.discountCount, "remise")} sur frais</p>
        </StatCard>
        <StatCard title={`${studentLabels.plural} bénéficiaires`}>
          <p className="text-2xl font-semibold tabular-nums">{summary.beneficiaries}</p>
          <p className="text-xs text-muted-foreground">
            {summary.customTotalCount > 0
              ? `dont ${plural(summary.customTotalCount, "montant personnalisé", "montants personnalisés")}`
              : "Aucun montant personnalisé à l'inscription"}
          </p>
        </StatCard>
        <StatCard title="Bénéficiaires en retard">
          <p className={hasLate ? "text-2xl font-semibold tabular-nums text-amber-700" : "text-2xl font-semibold tabular-nums"}>
            {plural(summary.lateCount, studentLabels.singularLower)}
          </p>
          <p className="text-xs text-muted-foreground">
            {hasLate ? `${formatFcfa(summary.lateAmount)} échus et non réglés` : "Aucun retard de paiement"}
          </p>
        </StatCard>
        <StatCard title={`Encaissé par ces ${studentLabels.pluralLower}`}>
          <p className="text-2xl font-semibold tabular-nums">{formatFcfa(summary.totalPaid)}</p>
          <p className="text-xs text-muted-foreground">Reste à encaisser : {formatFcfa(summary.remainingDue)}</p>
        </StatCard>
      </div>
    </section>
  )
}
