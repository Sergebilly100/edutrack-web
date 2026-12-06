import { useLocation, useNavigate } from "react-router-dom"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useActionBadges } from "@/modules/dashboard/action-badges"
import { ActionBadge, actionBadgeId } from "@/shared/components/ActionBadge"
import { activeNavView, getNavItemsByRole, type NavView } from "@/shared/components/layout/nav-items"
import { useAuthStore } from "@/shared/store/auth.store"

type NavViewTabsProps = {
  /** Paramètres à garder en changeant d'onglet (ex. l'année scolaire choisie), selon la vue visée. */
  searchFor?: (href: string) => string
}

/**
 * Onglets des pages regroupées sous une même entrée de menu (ex. « Caisse et reçus » : Journal de caisse,
 * Historique & reçus). Seules les vues permises apparaissent ; rien n'est affiché s'il n'en reste qu'une,
 * ni sur une sous-page (ex. le relevé d'un élève). Chaque onglet est une adresse : le retour arrière fonctionne.
 */
export function NavViewTabs({ searchFor }: NavViewTabsProps) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const role = useAuthStore((state) => state.user?.role)
  const permissions = useAuthStore((state) => state.permissions)
  const item = getNavItemsByRole(role, permissions).find((entry) => entry.views?.some((view) => view.href === pathname))
  const current = item ? activeNavView(item, pathname) : undefined
  if (!item?.views || item.views.length < 2 || !current) return null
  return <ViewTabs label={item.label} views={item.views} current={current.href} onSelect={(href) => navigate(`${href}${searchFor?.(href) ?? ""}`)} />
}

/** Rendu des onglets, séparé : les pastilles ne sont chargées que sur une page qui a réellement des onglets. */
function ViewTabs({ label, views, current, onSelect }: { label: string; views: NavView[]; current: string; onSelect: (href: string) => void }) {
  const { detailsByHref } = useActionBadges()
  return (
    // Activation manuelle : au toucher, Radix activait l'onglet au mousedown PUIS au focus, soit deux entrées
    // d'historique et un retour arrière sans effet. Au clavier : flèches puis Entrée.
    <Tabs value={current} onValueChange={onSelect} activationMode="manual">
      <TabsList aria-label={label} className="grid h-auto w-full rounded-xl border border-border bg-muted/50 p-1 sm:w-full grid-cols-2 md:w-[420px]">
        {views.map((view) => { 
          const details = detailsByHref[view.href]
          const badgeId = actionBadgeId("view-tab", view.href)
          return (
            <TabsTrigger key={view.href} value={view.href} className="min-h-12 rounded-lg text-sm font-medium shrink-0 gap-2 px-4" aria-describedby={details ? badgeId : undefined}>
              {view.label}
              <ActionBadge count={details?.length} details={details} describedById={badgeId} />
            </TabsTrigger>
          )
        })}
      </TabsList>
    </Tabs>
  )
}
