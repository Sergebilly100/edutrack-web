import { Send } from "lucide-react"

import { Card } from "@/components/ui/card"
import { StateDot, type DotState } from "@/shared/components/form-screen/StateDot"

export type HandoverStep = { label: string; detail?: string; state: DotState | "current"; stateLabel: string }

export function HandoverTimeline({ steps }: { steps: HandoverStep[] }) {
  return (
    <Card className="rounded-md p-5 shadow-card">
      <h2 id="handover-timeline-title" className="text-base font-bold">Suivi de l’inscription</h2>
      <ol aria-labelledby="handover-timeline-title" className="mt-4 space-y-4">
        {steps.map((step) => (
          <li key={step.label} className="flex gap-3">
            {step.state === "current"
              ? <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Send className="h-3.5 w-3.5" /></span>
              : <StateDot state={step.state} className="h-6 w-6 font-bold" />}
            <div className="min-w-0">
              <p className="text-sm font-semibold">{step.label}<span className="sr-only"> : {step.stateLabel}</span></p>
              {step.detail ? <p className="break-words text-xs text-muted-foreground">{step.detail}</p> : null}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}
