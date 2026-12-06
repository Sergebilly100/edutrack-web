import type { HTMLAttributes, ReactNode } from "react"
import { ChevronLeft, type LucideIcon } from "lucide-react"
import { Link } from "react-router-dom"

import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/shared/components/EmptyState"
import type { ParentSlotStatus } from "./parent.api"
import { parentSlotStatusMeta } from "./parent-slot-status"
import { useDocumentTitle } from "@/shared/hooks/useDocumentTitle"

/**
 * Briques visuelles communes aux écrans du portail parent (refonte mobile).
 * Couleurs, rayons et typographie viennent uniquement des tokens du thème (index.css / tailwind.config.js).
 */

/** Bouton secondaire : blanc, bordure de champ, 48 px. */
export const PARENT_OUTLINE_BUTTON = "min-h-12 w-full rounded-button border-input bg-card text-base font-bold shadow-none"
/** Bouton principal d'un écran : bleu plein, 52 px. */
export const PARENT_PRIMARY_BUTTON = "min-h-[3.25rem] w-full rounded-button text-base font-bold shadow-none"
/** Sélecteur (année, période, mois) : 48 px, rayon de champ. */
export const PARENT_SELECT_TRIGGER = "min-h-12 rounded-field border-input bg-card text-base font-semibold shadow-none"
/** Encart d'erreur d'un bloc, dans le style des cartes. */
export const PARENT_ERROR_CLASS = "rounded-card border-solid bg-card"

export type ParentTone = "success" | "danger" | "warning" | "neutral" | "info"

/** Pastille de statut : fond doux + texte foncé (ratio ≥ 4,5:1 en clair et en sombre). */
const PILL_TONE: Record<ParentTone, string> = {
  success: "bg-success-soft text-success-soft-foreground",
  danger: "bg-danger-soft text-danger-strong",
  warning: "bg-warning-soft text-warning-strong",
  neutral: "bg-neutral-soft text-neutral-strong",
  info: "bg-brand-soft text-brand-strong",
}

/** Couleur de texte d'un grand chiffre selon le ton. */
export const parentToneText: Record<ParentTone | "default", string> = {
  success: "text-success-soft-foreground",
  danger: "text-danger-strong",
  warning: "text-warning-strong",
  neutral: "text-foreground",
  info: "text-brand-strong",
  default: "text-foreground",
}

export function ParentCard({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <Card className={cn("rounded-card p-3 shadow-none", className)} {...props} />
}

type ParentPillProps = {
  tone: ParentTone
  icon?: LucideIcon
  children: ReactNode
  className?: string
}

export function ParentPill({ tone, icon: Icon, children, className }: ParentPillProps) {
  return (
    <span className={cn("inline-flex min-h-7 max-w-full items-center justify-center gap-1.5 rounded-full px-3 py-1 text-center text-xs font-bold leading-tight", PILL_TONE[tone], className)}>
      {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
      {children}
    </span>
  )
}

type ParentPageHeaderProps = {
  title: ReactNode
  subtitle?: ReactNode
  /** Lien de retour au-dessus du titre (ex. « Accueil » depuis la scolarité). */
  back?: { to: string; label: string }
}

/** Titre d'écran (28 px / 800), sous-titre et lien de retour éventuel. */
export function ParentPageHeader({ title, subtitle, back }: ParentPageHeaderProps) {
  useDocumentTitle(typeof title === "string" ? title : null)
  return (
    <header className="space-y-1">
      {back ? (
        <Link
          to={back.to}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-field px-1 pr-3 text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          {back.label}
        </Link>
      ) : null}
      <h1 className="break-words text-screen-title font-extrabold text-foreground">{title}</h1>
      {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
    </header>
  )
}

type ParentHeroFigureProps = {
  label: ReactNode
  value: ReactNode
  /** Unité en 20 px, grise, collée au chiffre (« FCFA », « /20 »). */
  unit?: ReactNode
  /** Écart avant l'unité (« FCFA » est séparé du montant, « /20 » lui est collé). */
  unitClassName?: string
  tone?: ParentTone | "default"
  /** Pastille ou ligne sous le chiffre. */
  footer?: ReactNode
}

/** Bloc centré : légende, grand chiffre (40 px / 800), pastille. Sans carte, directement sur le fond de page. */
export function ParentHeroFigure({ label, value, unit, unitClassName = "ml-1", tone = "default", footer }: ParentHeroFigureProps) {
  return (
    <div className="flex flex-col items-center gap-2 px-2 text-center">
      {label ? <div className="text-sm text-muted-foreground">{label}</div> : null}
      <p className={cn("max-w-full break-words text-figure font-extrabold tabular-nums", parentToneText[tone])}>
        {value}
        {unit ? <span className={cn("text-figure-unit font-bold text-muted-foreground", unitClassName)}>{unit}</span> : null}
      </p>
      {footer}
    </div>
  )
}

type ParentCardsSkeletonProps = {
  /** Nom accessible de la zone de chargement, lu par les lecteurs d'écran. */
  label: string
  count?: number
  cardClassName?: string
}

/** État de chargement : squelettes de cartes au rayon du thème. */
export function ParentCardsSkeleton({ label, count = 3, cardClassName = "h-24" }: ParentCardsSkeletonProps) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className={cn("w-full rounded-card", cardClassName)} />
      ))}
      <span className="sr-only">{label}…</span>
    </div>
  )
}

/** État vide : carte avec le message de l'application. */
/** headingLevel 2 : état vide posé directement sous le titre de l'écran (voir EmptyState). */
export function ParentEmpty({ title, message, headingLevel }: { title: string; message?: string; headingLevel?: 2 | 3 }) {
  return (
    <ParentCard>
      <EmptyState title={title} message={message} classNameRendu="py-4" headingLevel={headingLevel} />
    </ParentCard>
  )
}

/** Pastille du statut d'un cours (Présent, Absent, À venir, Non assuré…), avec son icône sur demande. */
export function ParentSlotPill({ status, withIcon = false, className }: { status: ParentSlotStatus; withIcon?: boolean; className?: string }) {
  const meta = parentSlotStatusMeta[status]
  const Icon = meta.icon
  return (
    <span
      title={meta.description}
      className={cn("inline-flex min-h-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold leading-tight", meta.pillClassName, className)}
    >
      {withIcon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}
      {meta.label}
    </span>
  )
}
