import { Link, useInRouterContext, useLocation } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { BellRing } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { fetchConductDecisionWorkspace } from "@/modules/academic/academic.api"
import { getConductReminderCount } from "@/modules/academic/conduct-navigation"
import { ACTION_BADGE_TARGETS, STRUCTURE_HREF, useActionBadges } from "@/modules/dashboard/action-badges"
import { useOnboardingContext } from "@/modules/onboarding/OnboardingReturn"
import { getPendingValidationCount } from "@/modules/validations/validations.api"
import { NAV_ITEMS, navItemHrefs } from "@/shared/components/layout/nav-items"
import { isStaffRole } from "@/shared/store/auth.store"
import { useAuthStore } from "@/shared/store/auth.store"

const VALIDATIONS_HREF = "/validations"
const CONDUCT_HREF = "/academic/conduct"

const STRUCTURE_PAGES: ReadonlySet<string> = new Set(["/academic/school-years", "/academic/levels", "/academic/subjects", "/academic/classes"])

/** Pages de menu qui portent une pastille : seules elles chargent des données pour le bandeau. */
const BANNER_PATHS: ReadonlySet<string> = new Set([
  VALIDATIONS_HREF,
  CONDUCT_HREF,
  ...Object.values(ACTION_BADGE_TARGETS).flatMap((target) => [target.href, ...(target.pageTab ? [target.pageTab] : [])]),
  ...STRUCTURE_PAGES,
])

/** Les onglets de « Structure scolaire » partagent la pastille, donc le bandeau, de leur menu. */
const menuHrefOf = (pathname: string): string => STRUCTURE_PAGES.has(pathname) ? STRUCTURE_HREF : pathname

const SETTINGS_HREF = "/settings"
/** Libellés des onglets des paramètres (même texte qu'à l'écran), dans leur ordre d'affichage. */
const SETTINGS_TAB_LABELS: ReadonlyArray<readonly [string, string]> = [
  ["general", "Général"], ["personnel", "Personnel"], ["scolarite", "Académique"],
  ["finance", "Scolarité & finances"], ["relances", "Relances"], ["risques", "Risques"],
]

const plural = (count: number, singular: string, pluralForm = `${singular}s`) => `${count} ${count > 1 ? pluralForm : singular}`

/** Libellé du menu qui porte la pastille (même texte que dans la barre latérale). */
const menuLabelFor = (href: string): string =>
  NAV_ITEMS.find((item) => navItemHrefs(item).includes(href) && item.roles.includes("director"))?.label ?? "ce menu"

/**
 * Bandeau d'explication de la pastille du menu : à quoi sert-elle et quoi faire.
 * Mêmes sources que la pastille (une seule vérité) ; il disparaît avec elle dès que l'action est faite.
 */
export function useMenuActionLines(pathname: string): string[] {
  const role = useAuthStore((state) => state.user?.role)
  const canSeeStaffAlerts = role === "director" || isStaffRole(role)
  const actionBadges = useActionBadges()
  const validationsQuery = useQuery({
    queryKey: ["validations", "pending", "count", "sidebar"],
    queryFn: getPendingValidationCount,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    enabled: canSeeStaffAlerts && pathname === VALIDATIONS_HREF,
  })
  const conductQuery = useQuery({
    queryKey: ["conduct", "decision-workspace"],
    queryFn: () => fetchConductDecisionWorkspace(),
    refetchInterval: 60_000,
    enabled: canSeeStaffAlerts && pathname === CONDUCT_HREF,
  })
  if (pathname === VALIDATIONS_HREF) {
    const total = validationsQuery.data?.total ?? 0
    return total > 0 ? [`${plural(total, "pointage")} de professeurs attend${total > 1 ? "ent" : ""} votre décision (valider ou rejeter).`] : []
  }
  if (pathname === CONDUCT_HREF) {
    const count = getConductReminderCount(conductQuery.data)
    return count > 0 ? [`${plural(count, "décision")} de conduite à finaliser avant la génération des bulletins.`] : []
  }
  return actionBadges.detailsByHref[menuHrefOf(pathname)] ?? []
}

/** Paramètres : chaque action nomme son onglet et y mène directement. */
function SettingsActionList() {
  const { detailsBySettingsTab } = useActionBadges()
  const { search } = useLocation()
  const tabUrl = (tab: string) => {
    const params = new URLSearchParams(search)
    params.set("tab", tab)
    return `${SETTINGS_HREF}?${params.toString()}`
  }
  return (
    <ul className="mt-2 space-y-1">
      {SETTINGS_TAB_LABELS.flatMap(([tab, label]) => (detailsBySettingsTab[tab] ?? []).map((line) => (
        <li key={`${tab}:${line}`}>
          <Link to={tabUrl(tab)} className="flex min-h-12 flex-col justify-center rounded-md underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="font-semibold">Onglet « {label} »</span>
            <span>{line}</span>
          </Link>
        </li>
      )))}
    </ul>
  )
}

function MenuActionBannerContent({ pathname }: { pathname: string }) {
  const lines = useMenuActionLines(pathname)
  if (lines.length === 0) return null
  const label = menuLabelFor(menuHrefOf(pathname))
  return (
    <Alert variant="warning" role="status" data-testid="menu-action-banner">
      <BellRing className="h-4 w-4" aria-hidden="true" />
      <div>
        {/* Titre de niveau 2 sous le titre de la page (audit UI du 06/12, 2.6) : AlertTitle rend un h5. */}
        <AlertTitle aria-level={2}>{plural(lines.length, "action attendue", "actions attendues")} dans « {label} »</AlertTitle>
        <AlertDescription>
          <p>La pastille orange du menu indique ce qui attend votre intervention. Elle disparaît dès que c’est fait.</p>
          {pathname === SETTINGS_HREF
            ? <SettingsActionList />
            : <ul className="mt-2 list-disc space-y-1 pl-5">{lines.map((line) => <li key={line}>{line}</li>)}</ul>}
        </AlertDescription>
      </div>
    </Alert>
  )
}

function RoutedMenuActionBanner() {
  const { pathname } = useLocation()
  return BANNER_PATHS.has(pathname) ? <MenuActionBannerContent pathname={pathname} /> : null
}

/** À placer en tête d'une page de menu : n'affiche rien hors routeur, hors rôle direction / personnel ou sans action en attente. */
export function MenuActionBanner() {
  const inRouter = useInRouterContext()
  const role = useAuthStore((state) => state.user?.role)
  // Écran ouvert depuis l'assistant de configuration : ni menu ni pastille, l'assistant guide lui-même (audit UI du 06/12, 6.3).
  const { focusStep } = useOnboardingContext()
  if (!inRouter || focusStep || !(role === "director" || isStaffRole(role))) return null
  return <RoutedMenuActionBanner />
}
