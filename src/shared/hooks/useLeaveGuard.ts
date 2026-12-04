import { useCallback, useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"

/**
 * Demande confirmation avant de quitter une saisie en cours : fermeture ou rechargement de l'onglet,
 * clic sur un lien de l'application (menu compris), boutons Précédent / Suivant du navigateur.
 * Les navigations déclenchées par du code (après un enregistrement réussi, par exemple) passent.
 * L'application utilise `BrowserRouter`, qui n'offre pas `useBlocker`.
 */
export function useLeaveGuard(active: boolean) {
  const navigate = useNavigate()
  const [pending, setPending] = useState<{ proceed: () => void } | null>(null)
  const released = useRef(false)

  useEffect(() => {
    if (!active) return undefined
    released.current = false
    const startIndex: unknown = window.history.state?.idx
    let restoring = false

    const onBeforeUnload = (event: BeforeUnloadEvent) => { if (!released.current) event.preventDefault() }

    const onClick = (event: MouseEvent) => {
      if (released.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null
      if (!anchor || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return
      const url = new URL(anchor.href, window.location.href)
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return
      event.preventDefault()
      event.stopPropagation()
      setPending({ proceed: () => navigate(`${url.pathname}${url.search}${url.hash}`) })
    }

    // En capture sur window : passe avant l'écouteur du routeur, qui changerait déjà d'écran.
    const onPopState = (event: PopStateEvent) => {
      if (released.current || typeof startIndex !== "number") return
      if (restoring) {
        restoring = false
        event.stopImmediatePropagation()
        return
      }
      const delta = Number(event.state?.idx ?? startIndex) - startIndex
      if (delta === 0) return
      event.stopImmediatePropagation()
      restoring = true
      window.history.go(-delta)
      setPending({ proceed: () => window.history.go(delta) })
    }

    window.addEventListener("beforeunload", onBeforeUnload)
    document.addEventListener("click", onClick, true)
    window.addEventListener("popstate", onPopState, true)
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload)
      document.removeEventListener("click", onClick, true)
      window.removeEventListener("popstate", onPopState, true)
    }
  }, [active, navigate])

  const stay = useCallback(() => setPending(null), [])
  const leave = useCallback(() => {
    released.current = true
    const next = pending
    setPending(null)
    next?.proceed()
  }, [pending])

  return { isAsking: pending !== null, stay, leave }
}
