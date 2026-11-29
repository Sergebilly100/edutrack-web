import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export type FigureTone = "default" | "danger" | "success" | "muted" | "warning"

const toneClass: Record<FigureTone, string> = {
  default: "text-foreground",
  danger: "text-red-700 dark:text-red-300",
  success: "text-green-700 dark:text-green-300",
  muted: "text-muted-foreground",
  warning: "text-warning-strong",
}

type KeyFigureProps = {
  label: string
  value: ReactNode
  tone?: FigureTone
  /**
   * `boxed` : carte à bordure fine ; `plain` : texte nu (séparé par des filets côté appelant) ;
   * `tile` : tuile d'indicateur des listes direction (un ton `warning` teinte toute la tuile).
   */
  variant?: "boxed" | "plain" | "tile"
  hint?: ReactNode
  /** `lg` : grand chiffre des cartes de synthèse ; `xl` : chiffre des tuiles d'indicateur. */
  size?: "md" | "lg" | "xl"
  /** Contenu à droite du chiffre (ex. jauge d'occupation). */
  aside?: ReactNode
  className?: string
}

const sizeClass = { md: "text-xl", lg: "text-2xl sm:text-3xl", xl: "text-3xl font-bold tracking-tight sm:text-4xl" } as const

/** Bloc de chiffre clé : libellé secondaire au-dessus, valeur en gras. Seule la valeur peut être colorée. */
export function KeyFigure({ label, value, tone = "default", variant = "boxed", hint, size = "md", aside, className }: KeyFigureProps) {
  return (
    <div className={cn(
      "min-w-0",
      variant === "boxed" && "rounded-lg border bg-card p-4",
      variant === "tile" && "rounded-lg border bg-card p-5 shadow-soft",
      variant === "tile" && tone === "warning" && "border-warning-border bg-warning-tint",
      className
    )}>
      <p className={cn("text-xs font-medium text-muted-foreground", variant === "tile" && "text-sm")}>{label}</p>
      <div className="mt-1 flex items-end justify-between gap-4">
        <p className={cn("font-semibold tabular-nums", sizeClass[size], toneClass[tone])}>{value}</p>
        {aside ? <div className="min-w-0 flex-1 pb-1">{aside}</div> : null}
      </div>
      {hint ? <p className={cn("mt-1 text-xs text-muted-foreground", variant === "tile" && "text-sm")}>{hint}</p> : null}
    </div>
  )
}
