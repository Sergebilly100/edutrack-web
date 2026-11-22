import { useEffect } from "react"
import { useLocation } from "react-router-dom"

import { useSidebarStore } from "@/shared/store/sidebar.store"

/**
 * Barre latérale non épinglée : l'ouverture (clic sur un groupe d'icônes, bouton « Ouvrir ») ne sert
 * qu'à choisir une page. Au changement de page — et au chargement, l'état ouvert étant persisté —
 * elle se referme. Épinglée, elle reste ouverte : l'épingle est le verrou.
 */
export function useAutoCollapseSidebar(): void {
  const { pathname } = useLocation()
  const collapseIfUnpinned = useSidebarStore((state) => state.collapseIfUnpinned)

  useEffect(() => {
    collapseIfUnpinned()
  }, [pathname, collapseIfUnpinned])
}
