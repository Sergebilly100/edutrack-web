import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type ShowAllButtonProps = {
  showAll: boolean
  hiddenCount: number
  onToggle: () => void
  className?: string
}

/** Bouton « Afficher tout (N autres) » / « Afficher moins » ; absent quand il n'y a rien à replier. */
export function ShowAllButton({ showAll, hiddenCount, onToggle, className }: ShowAllButtonProps) {
  if (!showAll && hiddenCount === 0) return null
  return (
    <div className={cn("flex justify-center", className)}>
      <Button type="button" variant="ghost" size="sm" className="min-h-12 text-brand-strong" aria-expanded={showAll} onClick={onToggle}>
        {showAll ? "Afficher moins" : `Afficher tout (${hiddenCount} autres)`}
      </Button>
    </div>
  )
}
