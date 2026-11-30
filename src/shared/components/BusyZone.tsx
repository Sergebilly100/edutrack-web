import type { HTMLAttributes } from "react"

import { cn } from "@/lib/utils"

/**
 * Zone « occupée » : pendant qu'une requête recharge pour un nouveau paramètre (mois, page, filtre,
 * recherche) et que TanStack Query garde l'ancien résultat (`placeholderData: keepPreviousData`),
 * on atténue la zone et on bloque les clics. Jamais de squelette qui remplace du contenu déjà affiché.
 *
 * `pointer-events-none` ne protège pas le clavier : les handlers qui écrivent ou ouvrent un dialogue
 * doivent aussi refuser d'agir tant que `busy` est vrai (voir SalariesPage.openMarkPaidDialog).
 */
export function busyZoneClass(busy: boolean): string {
  return cn("transition-opacity duration-150", busy && "pointer-events-none opacity-60")
}

type BusyZoneProps = HTMLAttributes<HTMLDivElement> & {
  /** Vrai tant que les données affichées sont celles de l'ancien paramètre (`isPlaceholderData`). */
  busy: boolean
}

export function BusyZone({ busy, className, children, ...props }: BusyZoneProps) {
  return (
    <div {...props} className={cn(busyZoneClass(busy), className)} aria-busy={busy}>
      {children}
    </div>
  )
}
