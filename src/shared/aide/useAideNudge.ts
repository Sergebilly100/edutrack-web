import { useEffect, useState } from "react"

/** Inactivité avant le rappel, puis durée maximale d'affichage. */
export const NUDGE_IDLE_MS = 30_000
export const NUDGE_VISIBLE_MS = 12_000

/** Pages de mise en route : les seules où le rappel « Besoin d'aide ? » peut apparaître. */
export const NUDGE_PAGES: ReadonlySet<string> = new Set([
  "dashboard", "settings", "school-years", "levels", "subjects", "classes", "rooms", "teachers", "schedule", "import",
])

const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const
const DISMISS_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const
const LISTEN = { capture: true, passive: true } as const

/** Une fenêtre ou une visite guidée est ouverte, ou l'onglet n'est pas regardé : on ne dérange pas. */
const isBusy = () =>
  document.visibilityState === "hidden" ||
  Boolean(document.querySelector('[role="dialog"], [role="alertdialog"], .react-joyride__overlay'))

type NudgeOptions = {
  /** Page dont l'aide n'a jamais été ouverte et qui accepte le rappel. */
  pageId: string | undefined
  eligible: boolean
  wasShown: (pageId: string) => boolean
  markShown: (pageId: string) => void
}

/**
 * Rappel discret du bouton « Aide » après un temps sans activité : une seule fois par page et par utilisateur,
 * retiré au premier geste. Retourne vrai tant que le rappel doit être visible.
 */
export function useAideNudge({ pageId, eligible, wasShown, markShown }: NudgeOptions): boolean {
  const [shownFor, setShownFor] = useState<string | null>(null)
  const visible = eligible && Boolean(pageId) && shownFor === pageId

  useEffect(() => {
    if (!eligible || !pageId || visible || wasShown(pageId)) return
    let timer = 0
    const arm = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (isBusy()) return arm()
        markShown(pageId)
        setShownFor(pageId)
      }, NUDGE_IDLE_MS)
    }
    arm()
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, arm, LISTEN))
    return () => {
      window.clearTimeout(timer)
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, arm, LISTEN))
    }
  }, [eligible, pageId, visible, wasShown, markShown])

  useEffect(() => {
    if (!visible) return
    const hide = () => setShownFor(null)
    const timer = window.setTimeout(hide, NUDGE_VISIBLE_MS)
    DISMISS_EVENTS.forEach((name) => window.addEventListener(name, hide, LISTEN))
    return () => {
      window.clearTimeout(timer)
      DISMISS_EVENTS.forEach((name) => window.removeEventListener(name, hide, LISTEN))
    }
  }, [visible])

  return visible
}
