/**
 * Coque d'ouverture écrite dans index.html : elle s'affiche avant le chargement du JavaScript et
 * reste en place, sans rejouer l'animation du logo, jusqu'au premier écran de l'application.
 */
const SHELL_ID = "boot"
const STATUS_ID = "boot-status"
const HINT_ID = "boot-hint"

export const getBootShell = (): HTMLElement | null => document.getElementById(SHELL_ID)

export const getBootStatusSlot = (): HTMLElement | null => document.getElementById(STATUS_ID)

/** Le texte écrit en dur dans index.html laisse la place à l'état géré par React. */
export const removeBootHint = (): void => document.getElementById(HINT_ID)?.remove()

export const removeBootShell = (): void => getBootShell()?.remove()

/** Durée pendant laquelle le logo reste au moins visible, comptée depuis la demande de la page. */
export const BOOT_MIN_VISIBLE_MS = 2_000
/** Garde-fou : un onglet en arrière-plan peut ne jamais terminer ses animations. */
export const BOOT_ANIMATION_TIMEOUT_MS = 3_000

const delay = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms))

/**
 * Résolue quand le logo a été vu : animations terminées et durée minimale écoulée (rien n'est ajouté
 * si le chargement a déjà pris plus longtemps). Immédiate si les animations sont désactivées
 * (« réduire les animations ») ou absentes.
 */
export const whenBootLogoSeen = async (): Promise<void> => {
  const animations = getBootShell()?.getAnimations?.({ subtree: true }) ?? []
  if (animations.length === 0) return
  await Promise.all([
    Promise.race([Promise.allSettled(animations.map((animation) => animation.finished)), delay(BOOT_ANIMATION_TIMEOUT_MS)]),
    delay(Math.max(0, BOOT_MIN_VISIBLE_MS - performance.now())),
  ])
}
