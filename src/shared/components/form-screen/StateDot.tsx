import { Check } from "lucide-react"

import { cn } from "@/lib/utils"

export type DotState = "done" | "warning" | "idle"

/** Pastille ronde d'un récapitulatif : verte cochée, ambre « ! », ou grise. Purement visuelle. */
export const StateDot = ({ state, className }: { state: DotState; className?: string }) => (
  <span
    aria-hidden="true"
    data-state={state}
    className={cn(
      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-extrabold",
      state === "done" ? "bg-status-present text-white" : state === "warning" ? "bg-late text-white" : "bg-neutral-soft",
      className,
    )}
  >
    {state === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : state === "warning" ? "!" : null}
  </span>
)
