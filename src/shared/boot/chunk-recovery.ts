/**
 * Après une mise à jour, une page restée ouverte (ou relancée depuis un Service Worker périmé) peut demander
 * un fichier de code qui n'existe plus : Vite émet alors « vite:preloadError ». Sans réaction, l'écran restait
 * sur le logo. On recharge la page une fois pour récupérer la version courante ; si cela échoue encore dans le
 * délai, l'erreur remonte à l'écran de secours (« Réessayer ») au lieu de recharger en boucle.
 */
const RELOAD_AT_KEY = "ivoiredu-chunk-reload-at"
export const CHUNK_RELOAD_COOLDOWN_MS = 60_000

/** Sans sessionStorage, impossible de garantir l'absence de boucle : on ne recharge pas. */
const claimReload = (): boolean => {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_AT_KEY) ?? 0)
    if (Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) return false
    window.sessionStorage.setItem(RELOAD_AT_KEY, String(Date.now()))
    return true
  } catch {
    return false
  }
}

export function installChunkErrorRecovery(): void {
  window.addEventListener("vite:preloadError", (event) => {
    if (!claimReload()) return
    event.preventDefault()
    window.location.reload()
  })
}
