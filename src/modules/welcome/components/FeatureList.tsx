import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export type Feature = { icon: LucideIcon; title: string; text: string }

/** Fonctions présentées sur un écran d'accueil. */
export function FeatureList({ features, columns = 1 }: { features: Feature[]; columns?: 1 | 2 }) {
  // Liste longue : resserrée sur ordinateur pour tenir sur un portable sans défiler.
  const isLong = features.length > 4
  return (
    <ul className={cn("grid gap-2 text-left", !isLong && "lg:gap-3", columns === 2 && "lg:grid-cols-2")}>
      {features.map(({ icon: Icon, title, text }) => (
        <li key={title} className={cn("flex items-center gap-3 rounded-lg border border-border bg-card p-2.5", isLong ? "lg:px-3 lg:py-2" : "lg:p-3")}>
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
