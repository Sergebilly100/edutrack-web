import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"

type ActionBadgeProps = {
  count: number | undefined
  /** Une ligne par action à effectuer : affichée en infobulle et lue par les lecteurs d'écran. */
  details?: string[]
  label?: string
  className?: string
  /**
   * Audit F-T12-15 : dans un bouton ou un titre, la pastille ne doit pas polluer le nom accessible.
   * Avec cet identifiant, elle est masquée aux lecteurs d'écran et son texte est rendu dans un
   * élément `sr-only` à relier par `aria-describedby` sur le bouton parent. Cet élément est lui aussi
   * `aria-hidden` : exclu du nom du bouton, mais lu comme description car référencé directement.
   */
  describedById?: string
}

const pillClass = "inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-semibold text-white"

/** Pastille « action à effectuer » (menu, groupes, onglets). N'affiche rien à 0. */
export function ActionBadge({ count, details, label, className, describedById }: ActionBadgeProps) {
  if (!count || count <= 0) return null
  const summary = details?.length ? details.join(" ; ") : undefined
  const ariaLabel = label ?? `${count} action${count > 1 ? "s" : ""} à effectuer${summary ? ` : ${summary}` : ""}`
  const a11y = describedById ? { "aria-hidden": true as const } : { "aria-label": ariaLabel }
  const description = describedById ? <span id={describedById} aria-hidden="true" className="sr-only">{ariaLabel}</span> : null
  if (!details?.length) {
    return <>{description}<span {...a11y} className={cn(pillClass, className)}>{count}</span></>
  }
  return (
    <>
    {description}
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* title : repli au toucher (appui long) ; l'infobulle s'ouvre au survol. */}
          <span {...a11y} title={summary} className={cn(pillClass, className)}>{count}</span>
        </TooltipTrigger>
        <TooltipContent side="right" className="max-w-xs">
          <p className="mb-1 font-medium">{count} action{count > 1 ? "s" : ""} à effectuer</p>
          <ul className="list-disc space-y-0.5 pl-4">{details.map((line) => <li key={line}>{line}</li>)}</ul>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
    </>
  )
}

/** Identifiant stable pour relier une pastille à son bouton (`aria-describedby`). */
export const actionBadgeId = (scope: string, label: string): string =>
  `action-badge-${scope}-${label.normalize("NFD").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}`
