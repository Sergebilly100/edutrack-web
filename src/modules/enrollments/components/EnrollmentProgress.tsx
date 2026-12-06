import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { adaptStudentWording } from "@/shared/utils/student-label"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

const STEPS = ["Élève et classe", "Documents"]

export function EnrollmentProgress({ currentStep }: { currentStep: number }) {
  const studentLabels = useStudentLabels()
  return (
    <ol className="grid grid-cols-2 gap-4 sm:gap-6" aria-label="Progression de l’inscription">
      {STEPS.map((step) => adaptStudentWording(step, studentLabels)).map((label, index) => {
        const step = index + 1
        const complete = step < currentStep
        const active = step === currentStep
        return (
          <li key={label} className="min-w-0" aria-current={active ? "step" : undefined}>
            <div className={cn("mb-3 h-1.5 rounded-full bg-neutral-soft", step <= currentStep && "bg-primary")} />
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-input bg-card text-sm font-bold text-muted-foreground",
                active && "border-primary bg-primary text-primary-foreground",
                complete && "border-status-present bg-status-present text-white",
              )}>
                {complete ? <Check className="h-4 w-4" strokeWidth={3} /> : step}
              </span>
              <span className={cn("truncate text-sm font-medium text-muted-foreground", (active || complete) && "text-foreground", active && "font-extrabold")}>{label}</span>
              {complete ? <span className="sr-only">(terminée)</span> : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
