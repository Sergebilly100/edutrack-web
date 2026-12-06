import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Banknote, Building2, Percent, ArrowRightLeft } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { getSubscriptionsRevenueStats } from "../subscriptions.api"
import { formatFcfa, formatRate } from "@/shared/utils/formatting"
import { cn } from "@/lib/utils"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { Kpi } from "./subscription-ui"

const QUERY_STALE_TIME = 5 * 60 * 1000 // 5 minutes

type SubscriptionsStatsCardsProps = {
  month?: string
}

function StatCardSkeleton() {
  return <Skeleton className="h-36 rounded-lg" />
}

export function SubscriptionsStatsCards({ month }: SubscriptionsStatsCardsProps) {
  const { data: stats, isLoading, isPlaceholderData, error } = useQuery({
    queryKey: ["subscriptions", "revenue", "stats", month ?? "current"],
    queryFn: () => getSubscriptionsRevenueStats(month),
    staleTime: QUERY_STALE_TIME,
    refetchOnWindowFocus: true,
    // Changement de mois : les cartes restent affichées (atténuées) le temps du chargement.
    placeholderData: keepPreviousData,
  })

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
    )
  }

  if (error || !stats) {
    return (
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Kpi key={i} label="Données non disponibles" value="-" />
        ))}
      </div>
    )
  }

  const isOverdue = stats.isReverseOverdue
  const reverseTone = isOverdue ? "danger" : stats.remainingToReverse === 0 ? "success" : "warning"

  return (
    <div className={cn("grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4", busyZoneClass(isPlaceholderData))} aria-busy={isPlaceholderData}>
      <Kpi
        label="Montant encaissé ce mois"
        value={formatFcfa(stats.collectedAmount)}
        icon={<Banknote className="h-5 w-5" />}
        hint={`${stats.activeSubscribers} abonnements actifs • ${stats.newSubscribers} nouveau(x)`}
      />
      <Kpi
        label="Gain de l'école ce mois"
        value={formatFcfa(stats.schoolGain)}
        icon={<Building2 className="h-5 w-5 text-brand-strong" />}
        hint={`Net après commission IvoirEdu (${formatRate(stats.commissionRate)})`}
      />
      <Kpi
        label="Commission IvoirEdu"
        value={formatFcfa(stats.edutrackCommission)}
        icon={<Percent className="h-5 w-5 text-brand-strong" />}
        hint={`${formatRate(stats.commissionRate)} × ${formatFcfa(stats.collectedAmount)}`}
      />
      <Kpi
        tone={reverseTone}
        label="Reste à reverser à IvoirEdu"
        value={formatFcfa(stats.remainingToReverse)}
        icon={<ArrowRightLeft className="h-5 w-5" />}
        hint={
          stats.nextReverseDate
            ? `Prochain reversement : ${new Date(stats.nextReverseDate).toLocaleDateString("fr-FR")}`
            : stats.remainingToReverse === 0
              ? `Commission réglée (${formatFcfa(stats.commissionPaid)} payé)`
              : `${formatFcfa(stats.commissionPaid)} déjà reversé`
        }
      />
    </div>
  )
}
