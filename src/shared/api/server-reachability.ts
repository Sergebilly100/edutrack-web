import { useSyncExternalStore } from "react"

/**
 * Joignabilité du serveur, déduite des réponses de l'API.
 * `navigator.onLine` ne voit que la carte réseau : serveur éteint, Wi-Fi sans internet ou coupure côté
 * fournisseur laissent le navigateur « en ligne ». Une requête qui échoue sans réponse (ERR_NETWORK) marque
 * le serveur injoignable ; la première réponse suivante (même une erreur HTTP) le rétablit.
 */
let unreachable = false
const listeners = new Set<() => void>()

export function reportServerReachable(reachable: boolean): void {
  if (unreachable === !reachable) return
  unreachable = !reachable
  listeners.forEach((listener) => listener())
}

export function isServerUnreachable(): boolean {
  return unreachable
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useServerUnreachable(): boolean {
  return useSyncExternalStore(subscribe, isServerUnreachable, () => false)
}
