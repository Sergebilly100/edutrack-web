import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ChevronLeftIcon, ChevronRightIcon } from "@/shared/components/icons"

/** Numéros de page à afficher : toutes si peu nombreuses, sinon la première, la dernière et les voisines (« … » entre). */
export const visiblePages = (page: number, pageCount: number): Array<number | "gap"> => {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1)
  const pages = new Set([1, pageCount, page - 1, page, page + 1].filter((value) => value >= 1 && value <= pageCount))
  const sorted = [...pages].sort((left, right) => left - right)
  return sorted.flatMap((value, index) => (index > 0 && value - sorted[index - 1] > 1 ? ["gap" as const, value] : [value]))
}

type ListPaginationProps = {
  /** Page courante, à partir de 1. */
  page: number
  pageSize: number
  total: number
  /** Nom des éléments au pluriel, pour « 1 - 20 sur 73 élèves ». */
  noun: string
  onPageChange: (page: number) => void
  className?: string
}

/** Pied de liste : plage affichée à gauche, pages numérotées à droite. Rien quand tout tient sur une page. */
export function ListPagination({ page, pageSize, total, noun, onPageChange, className }: ListPaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null
  const start = (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, total)
  return (
    <nav aria-label="Pagination" className={cn("flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", className)}>
      <p className="text-sm text-muted-foreground tabular-nums">{start} - {end} sur {total} {noun}</p>
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon" className="h-10 w-10" aria-label="Page précédente" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeftIcon className="h-4 w-4" />
        </Button>
        {visiblePages(page, pageCount).map((value, index) => value === "gap"
          ? <span key={`gap-${index}`} className="px-2 text-sm text-muted-foreground" aria-hidden="true">…</span>
          : (
            <Button key={value} type="button" variant={value === page ? "default" : "ghost"} size="icon"
              className="h-10 w-10 rounded-full tabular-nums" aria-label={`Page ${value}`} aria-current={value === page ? "page" : undefined}
              onClick={() => onPageChange(value)}>
              {value}
            </Button>
          ))}
        <Button type="button" variant="outline" size="icon" className="h-10 w-10" aria-label="Page suivante" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          <ChevronRightIcon className="h-4 w-4" />
        </Button>
      </div>
    </nav>
  )
}
