import type { CSSProperties } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ChevronRightIcon } from "@/shared/components/icons"

import type { SubjectColor } from "../schedule.colors"

const MAX_DOTS = 6

type SlotClusterCardProps = {
  count: number
  timeLabel: string
  /** Couleurs des matières présentes dans le regroupement (doublons déjà retirés). */
  subjectColors: SubjectColor[]
  onClick: () => void
  /** "grid" : carte posée sur la grille. "cell" : bloc dans une cellule de la vue liste. */
  variant?: "grid" | "cell"
  /** Hauteur de la carte en grille (px) : sous 56, seul le nombre de cours reste affiché. */
  height?: number
  className?: string
  style?: CSSProperties
}

export default function SlotClusterCard({
  count,
  timeLabel,
  subjectColors,
  onClick,
  variant = "grid",
  height = 64,
  className,
  style,
}: SlotClusterCardProps) {
  const showDetails = variant === "cell" || height >= 56

  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      style={style}
      aria-label={`${count} cours simultanés, ${timeLabel}. Voir le détail`}
      className={cn(
        "flex-col items-start justify-center gap-0.5 whitespace-normal rounded-md border-slate-400 bg-slate-100 p-1.5 text-left text-slate-900 shadow-sm hover:bg-slate-200 hover:text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-100",
        variant === "grid" ? "absolute z-10 min-h-0 overflow-hidden" : "min-h-12 w-full",
        className
      )}
    >
      <span className="flex w-full items-center justify-between gap-1 text-xs font-semibold leading-tight">
        <span className="truncate">{count} cours</span>
        <ChevronRightIcon className="!size-3.5 shrink-0" aria-hidden="true" />
      </span>
      {showDetails ? (
        <>
          <span className="text-[11px] leading-tight text-slate-600 dark:text-slate-300">{timeLabel}</span>
          <span className="flex flex-wrap gap-1" aria-hidden="true">
            {subjectColors.slice(0, MAX_DOTS).map((color) => (
              <span key={color.dot} className={cn("h-2 w-2 rounded-full", color.dot)} />
            ))}
          </span>
        </>
      ) : null}
    </Button>
  )
}
