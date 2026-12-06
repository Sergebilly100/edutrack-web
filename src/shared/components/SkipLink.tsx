import type { MouseEvent } from "react"

import { MAIN_CONTENT_ID, focusMainContent } from "@/shared/hooks/useRouteFocus"

/**
 * Premier élément atteint au clavier : il saute le menu et va au contenu principal.
 * Invisible tant qu'il n'a pas le focus.
 */
export function SkipLink() {
  const goToContent = (event: MouseEvent<HTMLAnchorElement>) => {
    // Pas de changement d'adresse (#contenu) : le routeur n'est pas sollicité.
    event.preventDefault()
    focusMainContent()
  }

  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      onClick={goToContent}
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-button focus:bg-card focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-soft focus:outline-none focus:ring-2 focus:ring-ring"
    >
      Aller au contenu
    </a>
  )
}
