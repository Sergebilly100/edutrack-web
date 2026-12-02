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

/**
 * Résolue quand les animations du logo sont terminées. Immédiate si les animations sont
 * désactivées (« réduire les animations ») ou absentes.
 */
export const whenBootAnimationDone = async (): Promise<void> => {
  const animations = getBootShell()?.getAnimations?.({ subtree: true }) ?? []
  await Promise.allSettled(animations.map((animation) => animation.finished))
}
