import { getDashboardStats } from "@/modules/dashboard/dashboard.api"
import { fetchFinancialSummary } from "@/modules/finance/finance.api"

/** Données des blocs du tableau de bord : 5 min de fraîcheur. */
export const DASHBOARD_QUERY_STALE_TIME = 5 * 60_000

/**
 * Requêtes partagées entre la page (préchargement) et l'onglet chargé à la demande.
 * Audit F-T11-04 : elles partaient seulement après le code de l'onglet (4e vague de requêtes) ;
 * la page les lance dès que leurs paramètres sont connus, l'onglet relit le même cache.
 */
export const dashboardStatsQuery = {
  queryKey: ["dashboard-stats"] as const,
  queryFn: () => getDashboardStats(),
  staleTime: DASHBOARD_QUERY_STALE_TIME,
}

export const financialSummaryQuery = (schoolYearId?: string) => ({
  queryKey: ["finance", "financial-summary", schoolYearId] as const,
  queryFn: () => fetchFinancialSummary(schoolYearId),
  staleTime: DASHBOARD_QUERY_STALE_TIME,
})
