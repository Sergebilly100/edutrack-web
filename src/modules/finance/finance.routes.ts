export const FINANCE_PATHS = {
  dashboard: "/finance/dashboard",
  recovery: "/finance/recovery",
  entry: "/finance/encaissements",
  history: "/finance/history",
  historyDetail: (studentId: string) => `/finance/history/${studentId}`,
  journal: "/finance/journal",
  agreements: "/finance/agreements",
} as const

/**
 * Onglets Finance : l'année scolaire choisie suit le changement d'onglet.
 * Le recouvrement la lit dans `annee`, les autres pages dans `schoolYearId`.
 */
export const financeYearSearch = (schoolYearId: string) => (href: string): string => {
  if (!schoolYearId) return ""
  const key = href === FINANCE_PATHS.recovery ? "annee" : "schoolYearId"
  return `?${new URLSearchParams({ [key]: schoolYearId }).toString()}`
}

export type FinanceView = "dashboard" | "entry" | "history" | "journal" | "agreements"

export function getFinancePathFromLegacyTab(tab: string | null): string {
  switch (tab) {
    case "entry":
      return FINANCE_PATHS.entry
    case "import":
      return FINANCE_PATHS.journal
    case "history":
      return FINANCE_PATHS.history
    case "journal":
      return FINANCE_PATHS.journal
    case "dashboard":
    default:
      return FINANCE_PATHS.dashboard
  }
}
