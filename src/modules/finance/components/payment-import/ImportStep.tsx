import type { ReactNode } from "react"
import { Check } from "lucide-react"

import { cn } from "@/lib/utils"

export type ImportStepState = "done" | "active" | "pending"

type ImportStepProps = {
  index: number
  title: string
  /** Sous-titre de l'étape ; pour une étape à venir, dit ce qui la débloque. */
  description?: ReactNode
  state: ImportStepState
  /** Résumé court affiché à droite d'une étape terminée (ex. « 5 colonnes reconnues »). */
  summary?: ReactNode
  children?: ReactNode
  tour?: string
}

/**
 * Étape numérotée de l'import : le parcours entier reste visible (étapes à venir grisées),
 * l'étape en cours est mise en avant et les étapes faites restent consultables.
 */
export function ImportStep({ index, title, description, state, summary, children, tour }: ImportStepProps) {
  return (
    <section
      aria-labelledby={`payment-import-step-${index}`}
      aria-current={state === "active" ? "step" : undefined}
      data-tour={tour}
      className={cn(
        "rounded-lg border bg-card shadow-sm transition-colors",
        state === "active" && "border-primary/40 ring-1 ring-primary/20",
        state === "pending" && "bg-muted/30 shadow-none",
      )}
    >
      <header className="flex items-start gap-3 p-4 sm:p-5">
        <span
          aria-hidden="true"
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
            state === "done" && "bg-success-soft text-success-soft-foreground",
            state === "active" && "bg-primary text-primary-foreground",
            state === "pending" && "bg-muted text-muted-foreground",
          )}
        >
          {state === "done" ? <Check className="h-4 w-4" /> : index}
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <h3 id={`payment-import-step-${index}`} className={cn("font-semibold leading-8", state === "pending" && "text-muted-foreground")}>
            <span className="sr-only">Étape {index} : </span>{title}
          </h3>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {summary && state === "done" ? <div className="hidden shrink-0 pt-1.5 text-sm text-muted-foreground sm:block">{summary}</div> : null}
      </header>
      {children && state !== "pending" ? <div className="space-y-5 border-t px-4 pb-5 pt-4 sm:px-5">{children}</div> : null}
    </section>
  )
}
