import { cn } from "@/lib/utils"

export type TimelineStep = { title: string; text: string; optional?: boolean }

/** Étapes numérotées et reliées : frise verticale sur téléphone, horizontale sur ordinateur. */
export function StepTimeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="flex flex-col text-left lg:flex-row lg:items-start lg:text-center">
      {steps.map((step, position) => (
        <li key={step.title} className="relative flex items-center gap-4 py-2 lg:flex-1 lg:flex-col lg:px-2 lg:py-0">
          {position < steps.length - 1 ? (
            <span aria-hidden="true" className="absolute left-[21px] top-[calc(50%+27px)] h-[calc(100%-54px)] w-0.5 bg-primary/30 lg:left-[calc(50%+36px)] lg:top-[25px] lg:h-0.5 lg:w-[calc(100%-72px)]" />
          ) : null}
          <span
            aria-hidden="true"
            className={cn(
              "flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-base font-bold ring-4 ring-primary/10 lg:h-[52px] lg:w-[52px] lg:text-lg",
              step.optional ? "border-2 border-dashed border-primary bg-background text-primary" : "bg-primary text-primary-foreground shadow-md",
            )}
          >
            {position + 1}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground lg:text-base">{step.title}</span>
            <span className="block text-xs text-muted-foreground lg:text-sm">{step.text}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
