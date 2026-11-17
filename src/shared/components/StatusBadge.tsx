import type { ReactNode } from "react"
import { CheckCircle2, CircleAlert, CircleDot, Minus, XCircle, type LucideIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { statusToneBadge, type StatusTone } from "@/shared/utils/status-tone"

/**
 * Badge de statut de l'espace professeur. Une couleur = un sens, partout :
 *
 *  - success (vert)   : c'est fait, rien à faire        → Terminé, Notée, Validée, Présent, Avis donné
 *  - warning (ambre)  : une action est attendue de vous  → Sans note, À donner, À décider, Appel à faire
 *  - danger  (rouge)  : un problème ou un manquement      → Absent, Non pointé, Refusé
 *  - info    (bleu)   : en cours, pas d'action immédiate  → En cours, En calcul, Modifiée (non enregistrée)
 *  - neutral (gris)   : simple information ou verrouillé  → À venir, Clôturée, Lecture seule, compteurs
 *
 * L'icône double la couleur : le sens reste lisible sans la distinguer (daltonisme, plein soleil).
 * Un libellé court et explicite est toujours requis : jamais un badge qui ne contient qu'un nombre.
 */
const TONE_ICON: Record<StatusTone, LucideIcon> = {
  success: CheckCircle2,
  warning: CircleAlert,
  danger: XCircle,
  info: CircleDot,
  neutral: Minus,
}

type StatusBadgeProps = {
  tone: StatusTone
  children: ReactNode
  /** Remplace l'icône du ton, ou `null` pour n'en afficher aucune. */
  icon?: LucideIcon | null
  className?: string
  "data-testid"?: string
}

export function StatusBadge({ tone, children, icon, className, ...rest }: StatusBadgeProps) {
  const Icon = icon === undefined ? TONE_ICON[tone] : icon
  return (
    <Badge variant="outline" className={cn("gap-1 whitespace-nowrap font-medium", statusToneBadge[tone], className)} {...rest}>
      {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
      {children}
    </Badge>
  )
}
