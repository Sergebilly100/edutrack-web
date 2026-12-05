import { CalendarPlus, Lock, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { periodNoun } from "../period-state"

const STEPS = [
  { title: "Programmer une évaluation", hint: "À faire maintenant" },
  { title: "Saisir les notes", hint: "Disponible après l’évaluation" },
  { title: "Calculer et valider les moyennes", hint: "Quand toutes les notes sont saisies" },
]

/** Début de période, aucune évaluation : une seule action, puis ce qui viendra ensuite. */
export function PeriodStartState({ className, periodLabel, onCreate }: { className?: string; periodLabel?: string; onCreate: () => void }) {
  const noun = periodNoun(periodLabel)
  const stepsTitle = noun === "période" ? "Les étapes de la période" : `Les étapes du ${noun}`
  return (
    <div className="space-y-3">
      <div className="flex flex-col items-center gap-3 rounded-card bg-card px-5 py-6 text-center shadow-soft">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
          <CalendarPlus className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 className="text-section font-extrabold">Aucune évaluation programmée</h2>
        <p className="text-sm text-muted-foreground">
          Programmez la première évaluation {className ? `de la ${className}` : "de la classe"} pour pouvoir saisir les notes.
        </p>
        <Button type="button" data-tour="notes-add-evaluation" className="min-h-12 w-full gap-2 rounded-button text-item font-bold shadow-none" onClick={onCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />Programmer une évaluation
        </Button>
      </div>
      <section data-tour="notes-evaluations" aria-labelledby="period-steps" className="rounded-card bg-card px-4 py-4 shadow-soft">
        <h2 id="period-steps" className="text-item font-extrabold">{stepsTitle}</h2>
        <ol className="mt-2 divide-y">
          {STEPS.map((step, index) => {
            const isNext = index === 0
            return (
              <li key={step.title} aria-current={isNext ? "step" : undefined} className="flex items-center gap-3 py-3 last:pb-0">
                <span className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                  isNext ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                )}>
                  {isNext ? "1" : <Lock className="h-4 w-4" aria-hidden="true" />}
                </span>
                <span className="min-w-0">
                  <span className={cn("block text-sm font-semibold", !isNext && "text-muted-foreground")}>{step.title}</span>
                  <span className="block text-xs text-muted-foreground">{step.hint}</span>
                </span>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
