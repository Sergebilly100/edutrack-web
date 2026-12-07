import { Check } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatScoreFr } from "@/shared/lib/grade-points"

export type SavedNote = { studentName: string; matricule: string | null; reason: string } & (
  | { kind: "grade"; score: number; coefficient: number }
  /** `targetLabel` nul : les points attendent (à rattacher par le professeur si `later`, sinon au prochain devoir). */
  | { kind: "bonus"; points: number; targetLabel: string | null; later: boolean }
)

const pillClass = "inline-block max-w-full break-words rounded-full px-3 py-1 text-[0.8125rem] font-bold"

export function SavedConfirmation({ saved }: { saved: SavedNote }) {
  const pending = saved.kind === "bonus" && saved.targetLabel === null
  return (
    <div role="status" className="flex flex-col items-center gap-2 rounded-card border bg-card px-4 py-7 text-center">
      <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground">
        <Check className="h-8 w-8" strokeWidth={3} />
      </span>
      <p className="mt-2 text-lg font-extrabold">{saved.kind === "grade" ? "Note enregistrée" : "Points enregistrés"}</p>
      {saved.kind === "grade" ? (
        <p className="text-[2.75rem] font-extrabold leading-tight tabular-nums">
          {formatScoreFr(saved.score)} <span className="text-lg font-bold text-muted-foreground">/ 20</span>
        </p>
      ) : (
        <p className={cn("text-[2.75rem] font-extrabold leading-tight tabular-nums", saved.points > 0 ? "text-success-soft-foreground" : "text-danger-strong")}>
          {saved.points > 0 ? "+" : "−"}{formatScoreFr(Math.abs(saved.points))}
          <span className="ml-1 text-lg font-bold text-muted-foreground">{Math.abs(saved.points) >= 2 ? "points" : "point"}</span>
        </p>
      )}
      <div>
        <p className="text-base font-extrabold">{saved.studentName}</p>
        {saved.matricule ? <p className="text-[0.8125rem] text-muted-foreground">{saved.matricule}</p> : null}
      </div>
      {saved.kind === "grade" ? (
        <p className={cn(pillClass, "bg-neutral-soft text-neutral-strong")}>Coefficient {formatScoreFr(saved.coefficient)} · {saved.reason}</p>
      ) : !pending ? (
        <p className={cn(pillClass, "bg-neutral-soft text-neutral-strong")}>{saved.targetLabel} · {saved.reason}</p>
      ) : (
        <>
          <p className={cn(pillClass, "bg-warning-soft text-warning-strong")}>{saved.later ? "À rattacher" : "En attente"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {saved.later
              ? "Ils ne comptent dans aucune note tant qu’ils ne sont pas rattachés."
              : "Ils compteront sur la note du prochain devoir, et dans aucune note d’ici là."}
          </p>
        </>
      )}
    </div>
  )
}
