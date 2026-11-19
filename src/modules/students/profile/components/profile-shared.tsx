import type { ReactNode } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { formatScore, isFailingScore, scoreAriaLabel } from "@/modules/students/profile/profile.helpers"

export type Tone = "success" | "danger" | "warning" | "info" | "neutral"

/** Couples fond/texte à contraste ≥ 4,5:1, partagés par tous les onglets de la fiche. */
const TONE_CLASSES: Record<Tone, string> = {
  success: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  danger: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  warning: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  info: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  neutral: "bg-muted text-foreground",
}

export const YEAR_END_DECISION_TONE: Record<"promoted" | "repeat" | "expelled", Tone> = { promoted: "success", repeat: "warning", expelled: "danger" }

export function ToneBadge({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", TONE_CLASSES[tone], className)}>
      {children}
    </span>
  )
}

/** Pastille de compteur d'onglet : orange = à traiter, gris = information. */
export function CountPill({ count, tone, label }: { count: number; tone: "warning" | "neutral"; label: string }) {
  return (
    <span
      aria-label={label}
      className={cn(
        "ml-2 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums",
        tone === "warning" ? "bg-amber-600 text-white" : "bg-slate-600 text-white",
      )}
    >
      {count}
    </span>
  )
}

type GradeChipProps = { score: number; maxScore: number; label: string; date: string | null }

/** Pastille d'une note : couleur ET texte alternatif complet (la couleur ne porte jamais seule le sens). */
export function GradeChip({ score, maxScore, label, date }: GradeChipProps) {
  const failing = isFailingScore(score, maxScore)
  return (
    <span
      role="img"
      aria-label={`${scoreAriaLabel({ score, maxScore, label, date })}${failing ? ", sous la moyenne" : ""}`}
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-medium tabular-nums",
        failing ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200" : "border-border bg-muted text-foreground",
      )}
    >
      {formatScore(score)}<span className="text-muted-foreground">/{formatScore(maxScore)}</span>
    </span>
  )
}

/** Squelette à la forme du contenu, avec libellé visible pour les lecteurs d'écran. */
export function TabSkeleton({ rows = 4, label = "Chargement…" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3 rounded-lg border bg-card p-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      {Array.from({ length: rows }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}
    </div>
  )
}

export type SparkPoint = { value: number; provisional?: boolean }

/** Petite courbe (≈ 150 × 44 px) ; le dernier point provisoire est creux. Décorative : le détail est dans le texte voisin. */
export function Sparkline({ points, label }: { points: SparkPoint[]; label: string }) {
  if (points.length < 2) return null
  const width = 150
  const height = 44
  const pad = 6
  const values = points.map((point) => point.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const coords = points.map((point, index) => ({
    x: pad + (index * (width - 2 * pad)) / (points.length - 1),
    y: height - pad - ((point.value - min) / span) * (height - 2 * pad),
    provisional: point.provisional === true,
  }))
  return (
    <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="text-primary">
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={coords.map((point) => `${point.x},${point.y}`).join(" ")} />
      {coords.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r="3.5" stroke="currentColor" strokeWidth="2" className={point.provisional ? "fill-card" : "fill-current"} />
      ))}
    </svg>
  )
}

/** Carte de section : titre + contenu, structure commune à tous les onglets. */
export function SectionCard({ title, subtitle, actions, children, className }: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn("rounded-lg border bg-card", className)}>
      <header className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <h3 className="text-base font-semibold">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5">{children}</div>
    </section>
  )
}

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  )
}
