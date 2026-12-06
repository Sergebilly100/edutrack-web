import type { ReactNode } from "react"
import { Check } from "lucide-react"

import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"

/** Briques visuelles communes aux écrans Abonnements (maquettes validées : cartes arrondies, pastilles, étapes). */

export const formatFcfa = (value: number) =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} FCFA`

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")

export function ParentAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-info-tint text-sm text-brand-strong", className)}
    >
      {initialsOf(name) || "?"}
    </span>
  )
}

type KpiTone = "warning" | "danger" | "success" | "emphasis"

/** Indicateur : fiche arrondie, grand chiffre, aide dessous ; teinte sémantique pour ce qui demande une action. */
export function Kpi({ label, value, hint, tone, icon, children, className }: { label: string; value: ReactNode; hint?: ReactNode; tone?: KpiTone; icon?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border bg-card p-4 ",
        tone === "warning" && "border-warning-border bg-warning-tint text-warning-strong",
        tone === "danger" && "border-danger-border bg-danger-tint text-danger-strong",
        tone === "success" && "border-success-border bg-success-tint text-success-soft-foreground",
        // Une seule carte d'emphase par écran (DESIGN.md §10) : fond plein, jamais en dégradé.
        tone === "emphasis" && "border-blue-700 bg-blue-700 text-white",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={cn("text-sm font-semibold", !tone && "text-muted-foreground")}>{label}</p>
        {icon ? <span aria-hidden="true" className="shrink-0">{icon}</span> : null}
      </div>
      <p className="mt-1 break-words text-2xl font-semibold tabular-nums sm:text-3xl">{value}</p>
      {children}
      {hint ? <p className={cn("mt-1 text-sm", !tone && "text-muted-foreground")}>{hint}</p> : null}
    </div>
  )
}

/** Jours restants : pastille ambre sous 8 jours, neutre sinon. */
export function DaysRemaining({ days }: { days: number | null | undefined }) {
  if (days === null || days === undefined) return <span className="text-muted-foreground">-</span>
  const soon = days <= 7
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-1 text-xs tabular-nums",
        soon ? "bg-warning-tint text-warning-strong" : "bg-neutral-soft text-neutral-strong",
      )}
    >
      {`${days} jour${days > 1 ? "s" : ""}`}
    </span>
  )
}

/** Fiche de contenu à en-tête facultatif. Jamais imbriquée dans une autre fiche. */
export function Panel({ title, description, className, children, ...rest }: { title?: string; description?: string; className?: string; children: ReactNode } & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  return (
    <section className={cn("min-w-0 rounded-lg border bg-card p-3 sm:p-3", className)} {...rest}>
      {title ? <h3 className="text-base font-semibold">{title}</h3> : null}
      {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      <div className={cn(title && "mt-3")}>{children}</div>
    </section>
  )
}

/** Ligne libellé / valeur d'un récapitulatif. */
export function RecapRow({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 break-words text-right font-medium", strong && "text-base")}>{children}</dd>
    </div>
  )
}

/** Étapes de l'assistant : avancement chiffré, barre, puis pastilles numérotées (faites = cochées). */
export function WizardSteps({ current, labels }: { current: number; labels: readonly string[] }) {
  const progress = (current / labels.length) * 100
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>Étape {current} / {labels.length}</span>
        <span>{Math.round(progress)}%</span>
      </div>
      <Progress value={progress} className="h-2" />
      <ol className="flex flex-wrap gap-x-5 gap-y-2">
        {labels.map((label, index) => {
          const position = index + 1
          const done = position < current
          const active = position === current
          return (
            <li key={label} aria-current={active ? "step" : undefined} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full border text-xs",
                  active && "border-primary bg-primary text-primary-foreground",
                  done && "border-status-present bg-status-present text-white",
                  !active && !done && "border-input bg-card text-muted-foreground",
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : position}
              </span>
              <span className={cn("text-sm", active ? "font-bold" : "text-muted-foreground")}>{label}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export const PAYMENT_METHOD_OPTIONS = [
  { value: "cash", label: "Espèces" },
  { value: "momo_mtn", label: "MTN MoMo" },
  { value: "momo_orange", label: "Orange Money" },
] as const
