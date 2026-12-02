import type { LucideIcon } from "lucide-react"

export type Feature = { icon: LucideIcon; title: string; text: string }

/** Fonctions présentées sur un écran d'accueil. */
export function FeatureList({ features }: { features: Feature[] }) {
  return (
    <ul className="space-y-2 text-left lg:space-y-3">
      {features.map(({ icon: Icon, title, text }) => (
        <li key={title} className="flex items-center gap-3 rounded-lg border border-border bg-card p-2.5 lg:p-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">{title}</span>
            <span className="block text-xs text-muted-foreground lg:text-sm">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
