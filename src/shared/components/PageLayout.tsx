import type { ReactNode } from "react"

import { cn } from "@/lib/utils"
import { MenuActionBanner } from "@/modules/dashboard/MenuActionBanner"
import { OfflineIndicator } from "@/shared/components/OfflineIndicator"
import { PageHeader } from "@/shared/components/PageHeader"
import { NavViewTabs } from "@/shared/components/layout/NavViewTabs"
import { useDocumentTitle } from "@/shared/hooks/useDocumentTitle"
import { useAuthStore } from "@/shared/store/auth.store"

type PageLayoutProps = {
  title: string
  subtitle?: string
  /** Fil d'Ariane : remplace le titre visible (le titre reste présent pour les lecteurs d'écran). */
  breadcrumb?: ReactNode
  actions?: ReactNode
  contentClassName?: string
  // Passer true si toutes les actions critiques de la page passent par
  // useOfflineMutation (queue + sync auto). Sinon le bandeau reste rouge
  // pour prévenir l'utilisateur que ses actions échoueront.
  offlineCapable?: boolean
  /** Repère de visite guidée de l'en-tête (data-tour). */
  tourId?: string
  /** Faux quand la page présente elle-même ses actions en attente (ex. Bulletins : classes bloquées). */
  menuActionBanner?: boolean
  /** Pages regroupées sous une entrée de menu : paramètres d'adresse à garder en changeant d'onglet. */
  viewSearch?: (href: string) => string
  children: ReactNode
}

export function PageLayout({ title, subtitle, breadcrumb, actions, contentClassName, offlineCapable = false, tourId, menuActionBanner = true, viewSearch, children }: PageLayoutProps) {
  const role = useAuthStore((state) => state.user?.role)
  useDocumentTitle(title)
  // Espace professeur (et sessions hors personnel) : en-tête historique, hors périmètre de l'en-tête standard directeur / staff.
  if (role && role !== "teacher") {
    return (
      <div className="min-h-full bg-background">
        <OfflineIndicator offlineCapable={offlineCapable} />
        <PageHeader title={title} subtitle={subtitle} breadcrumb={breadcrumb} actions={actions} tourId={tourId} />
        {/* Un seul <main> par page (audit UI du 06/12, 2.5) : la coquille de l'application porte déjà le repère. */}
        <div className={cn("mx-auto space-y-5 py-5 sm:space-y-6 sm:py-6", contentClassName)}><NavViewTabs searchFor={viewSearch} />{menuActionBanner ? <MenuActionBanner /> : null}{children}</div>
      </div>
    )
  }
  return (
    <div className="min-h-full bg-background">
      <OfflineIndicator offlineCapable={offlineCapable} />
      <header className="-mx-4 border-b bg-[var(--surface-chrome)] px-4 backdrop-blur md:-mx-6 md:top-0 md:z-40 md:px-6">
        <div className="flex min-h-16 flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:py-3">
          <div className="min-w-0">
            {breadcrumb ? (
              <>
                <h1 className="sr-only">{title}</h1>
                {breadcrumb}
              </>
            ) : (
              <>
                <h1 className="text-balance text-2xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
                {subtitle ? <p className="mt-1 max-w-2xl text-sm leading-5 text-muted-foreground">{subtitle}</p> : null}
              </>
            )}
          </div>
          {actions ? (
            <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto [&>button]:w-full sm:[&>button]:w-auto [&>a]:w-full sm:[&>a]:w-auto">
              {actions}
            </div>
          ) : null}
        </div>
      </header>
      <div className={cn("mx-auto space-y-5 py-5 sm:space-y-6 sm:py-6", contentClassName)}>{children}</div>
    </div>
  )
}
