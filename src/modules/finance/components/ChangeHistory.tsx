import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { History } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { formatDateTimeFr } from "@/shared/utils/formatting"
import { changeHistoryQueryKey, fetchChangeHistory, type ChangeHistorySubject } from "../finance.api"
import { actorLabel, summarizeChange } from "../change-history"

type ChangeHistoryProps = {
  subject: ChangeHistorySubject
  /** Ce qui est historisé, pour le titre du panneau (ex. « Frais de 6ème »). */
  label: string
  className?: string
}

/**
 * « Dernière modification : X, le … » + « Voir l'historique » (décision de Serge du 16/11 :
 * le « qui » et le « quand » restent sur chaque écran, sans menu dédié).
 */
export function ChangeHistory({ subject, label, className }: ChangeHistoryProps) {
  const [open, setOpen] = useState(false)
  const query = useQuery({
    queryKey: changeHistoryQueryKey(subject),
    queryFn: () => fetchChangeHistory(subject),
    staleTime: 30_000,
  })
  const events = query.data ?? []
  const latest = events[0]

  if (query.isLoading) return <Skeleton className={cn("h-5 w-64", className)} />
  if (query.isError) {
    return <p className={cn("text-xs text-muted-foreground", className)}>Historique des modifications indisponible.</p>
  }
  if (!latest) {
    return <p className={cn("text-xs text-muted-foreground", className)}>Aucune modification enregistrée.</p>
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground", className)}>
      <History aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      <span>Dernière modification : {actorLabel(latest)}, le {formatDateTimeFr(latest.createdAt)}</span>
      <Button type="button" variant="link" className="h-auto min-h-0 p-0 text-xs hover:translate-y-0" onClick={() => setOpen(true)}>
        Voir l’historique{events.length > 1 ? ` (${events.length})` : ""}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader className="text-left">
            <SheetTitle>Historique des modifications</SheetTitle>
            <SheetDescription>{label} · du plus récent au plus ancien</SheetDescription>
          </SheetHeader>
          <ol className="mt-4 space-y-3" aria-label={`Historique : ${label}`}>
            {events.map((event) => {
              const summary = summarizeChange(event)
              return (
                <li key={event.id} className="rounded-lg border bg-card p-3 text-sm">
                  <p className="font-medium">{summary.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatDateTimeFr(event.createdAt)} · {actorLabel(event)}
                  </p>
                  {summary.lines.length ? (
                    <ul className="mt-2 space-y-1 text-xs">
                      {summary.lines.map((line) => <li key={line} className="tabular-nums">{line}</li>)}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ol>
          {events.length >= 50 ? <p className="mt-3 text-xs text-muted-foreground">Seules les 50 dernières modifications sont affichées.</p> : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}
