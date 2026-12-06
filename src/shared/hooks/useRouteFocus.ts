import { useEffect, type RefObject } from "react"
import { useLocation } from "react-router-dom"

/** Repère du contenu principal de chaque espace : cible du lien « Aller au contenu ». */
export const MAIN_CONTENT_ID = "contenu"

/** Tentatives (une par image affichée) pour trouver le titre d'un écran encore en chargement. */
const MAX_FRAMES = 30

const FIELD_SELECTOR = "input, textarea, select, [contenteditable='true']"

/**
 * Dernier chemin traité, commun à toutes les coquilles : chaque écran de la direction monte sa propre
 * coquille, une mémoire par instance prendrait chaque navigation pour un premier affichage.
 * Marqué seulement une fois le focus placé, pour que le second passage des effets du mode strict
 * (développement) reprenne la tentative annulée.
 */
let handledPath: string | null = null

const hasOpenOverlay = () => Boolean(document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'))

/**
 * Au changement d'écran, place le focus sur le titre (h1) du nouvel écran, à défaut sur le contenu
 * principal : un lecteur d'écran annonce ainsi la page atteinte et le clavier repart de son début.
 * Rien au premier affichage, ni quand l'écran a déjà placé le focus dans un champ ou ouvert une fenêtre.
 * Seul le chemin compte : changer d'onglet ou de filtre (paramètres d'URL) ne déplace pas le focus.
 */
export function useRouteFocus(mainRef: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation()

  useEffect(() => {
    // Premier affichage de l'application : rien à annoncer.
    if (handledPath === null) {
      handledPath = pathname
      return
    }
    if (handledPath === pathname) return
    let frame = 0
    let tries = 0
    const focusTarget = () => {
      const main = mainRef.current
      if (!main) return
      const heading = main.querySelector<HTMLElement>("h1")
      if (!heading && tries++ < MAX_FRAMES) {
        frame = window.requestAnimationFrame(focusTarget)
        return
      }
      handledPath = pathname
      const active = document.activeElement
      if (hasOpenOverlay() || (active instanceof HTMLElement && active.matches(FIELD_SELECTOR))) return
      const target = heading ?? main
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1")
      target.focus({ preventScroll: true })
    }
    frame = window.requestAnimationFrame(focusTarget)
    return () => window.cancelAnimationFrame(frame)
  }, [pathname, mainRef])
}

/** Va au contenu principal sans passer par le menu (premier élément atteint au clavier). */
export function focusMainContent() {
  const main = document.getElementById(MAIN_CONTENT_ID)
  if (!main) return
  main.focus()
  main.scrollIntoView({ block: "start" })
}
