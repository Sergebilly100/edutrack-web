import { useEffect } from "react"
import { HelpCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { AidePanel } from "./AidePanel"
import { useAideStore } from "./aide.store"
import { useAide, useHasRouter } from "./useAide"
import { NUDGE_PAGES, useAideNudge } from "./useAideNudge"

const isTypingTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
}

const hasOtherDialogOpen = () =>
  Boolean(document.querySelector('[role="dialog"][data-state="open"]:not([data-aide-panel]), [role="alertdialog"][data-state="open"]'))

/** La bulle s'ouvre vers la gauche ; près du bord gauche (mobile), elle s'ouvre vers la droite. */
const keepOnScreen = (bubble: HTMLSpanElement | null) => {
  if (!bubble || bubble.getBoundingClientRect().left >= 0 || !bubble.classList.contains("right-0")) return
  bubble.classList.replace("right-0", "left-0")
}

function AideButtonInner({ className, badgeClassName, compact = false, hideTrigger = false }: { className?: string; badgeClassName?: string; compact?: boolean; hideTrigger?: boolean }) {
  const { entry, pageId, tourId, available, viewer, showBadge, hideBadges, markOpened, setHideBadges, wasNudged, markNudged } = useAide()
  const panelOpen = useAideStore((state) => state.panelOpen)
  const setPanelOpen = useAideStore((state) => state.setPanelOpen)
  const requestTour = useAideStore((state) => state.requestTour)

  const nudge = useAideNudge({
    pageId,
    eligible: showBadge && !panelOpen && !hideTrigger && (viewer.role === "director" || viewer.role === "staff") && NUDGE_PAGES.has(pageId ?? ""),
    wasShown: wasNudged,
    markShown: markNudged,
  })
  const openPanel = () => {
    setPanelOpen(true)
    markOpened()
  }

  // Raccourci « ? » : ouvre l'aide de la page courante.
  useEffect(() => {
    if (!available) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.ctrlKey || event.metaKey || event.altKey) return
      if (isTypingTarget(event.target) || hasOtherDialogOpen()) return
      event.preventDefault()
      setPanelOpen(true)
      markOpened()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [available, markOpened, setPanelOpen])

  // La page change : le panneau de la page précédente se ferme.
  useEffect(() => () => setPanelOpen(false), [setPanelOpen])

  if (!available) return null

  return (
    <>
      {hideTrigger ? null : (
        <Button
          type="button"
          variant="outline"
          size={compact ? "icon" : "default"}
          className={cn("relative min-h-10", compact && "h-10 w-10 shrink-0", className)}
          title={compact ? "Aide de la page" : undefined}
          onClick={openPanel}
          aria-label="Ouvrir l'aide de la page"
          aria-keyshortcuts="?"
          data-aide-button
          data-aide-nudging={nudge || undefined}
        >
          <HelpCircle aria-hidden="true" />
          {compact ? null : "Aide"}
          {showBadge ? (
            <>
              <span aria-hidden="true" className={cn("absolute -right-1 -top-1 h-3 w-3 rounded-full bg-primary", badgeClassName)} />
              <span className="sr-only">nouveau</span>
            </>
          ) : null}
          {nudge ? (
            <>
              <span aria-hidden="true" data-testid="aide-nudge-ring" className="pointer-events-none absolute -inset-1 rounded-lg ring-2 ring-primary motion-safe:animate-[pulse_1.5s_ease-in-out_3]" />
              <span ref={keepOnScreen} aria-hidden="true" data-testid="aide-nudge" className="absolute right-0 top-full z-50 mt-3 w-56 whitespace-normal rounded-lg border border-primary bg-card p-3 text-left text-xs font-normal leading-5 text-card-foreground shadow-lg">
                <span className="block font-semibold">Besoin d’un coup de main ?</span>
                Touchez « Aide » pour voir comment utiliser cette page.
              </span>
            </>
          ) : null}
        </Button>
      )}
      {nudge ? <span role="status" className="sr-only">Besoin d’un coup de main ? Le bouton Aide explique cette page.</span> : null}
      <AidePanel
        open={panelOpen}
        onOpenChange={setPanelOpen}
        entry={entry}
        viewer={viewer}
        tourId={tourId}
        hideBadges={hideBadges}
        onHideBadgesChange={setHideBadges}
        onStartTour={(id) => {
          setPanelOpen(false)
          requestTour(id)
        }}
      />
    </>
  )
}

/** Bouton « Aide » unique de la page (`badgeClassName` : couleur de la pastille « nouveau » sur un fond coloré). Affiché seulement si la page a une aide ou une visite. Sans Router : rien. */
export function AideButton({ className, badgeClassName, compact = false, hideTrigger = false }: { className?: string; badgeClassName?: string; compact?: boolean; hideTrigger?: boolean }) {
  const hasRouter = useHasRouter()
  if (!hasRouter) return null
  return <AideButtonInner className={className} badgeClassName={badgeClassName} compact={compact} hideTrigger={hideTrigger} />
}
